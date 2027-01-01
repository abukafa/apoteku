import { db, schema } from "@apoteku/db";
import { and, eq } from "drizzle-orm";
import { isBranchAllowedForUser, PERMISSION_DEFINITIONS, resolveUserBranchMode } from "@apoteku/core";
import { getUserAllowedBranchIds } from "./user-branches.helper.js";
import {
  getConfiguredRootDomains,
  resolveRequestTenantContext,
  resolveTenantSubdomainSlug
} from "./tenant-host.js";

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Verifikasi wewenang kelola cabang & lokasi inventori berdasarkan role & cabang penugasan.
 */
export async function verifyBranchScopeAccess(
  headers: Record<string, string | undefined>,
  targetBranchId?: string | null,
  requireAllBranches = false
): Promise<{ allowed: boolean; status?: number; error?: string; isAllBranches?: boolean }> {
  const callerId = (headers["x-user-id"] || "").trim();
  let role = (headers["x-user-role"] || "").trim().toUpperCase();
  let assignedBranchId: string | null = (headers["x-branch-id"] || "").trim() || null;
  let customPerms: string[] = [];
  let callerTenantId: string | null = null;
  let isPlatformSuperAdmin = false;

  if (callerId && UUID_REGEX.test(callerId)) {
    const [u] = await db
      .select({
        role: schema.users.role,
        tenantId: schema.users.tenantId,
        branchId: schema.users.branchId,
        customPermissions: schema.users.customPermissions,
        isActive: schema.users.isActive
      })
      .from(schema.users)
      .where(eq(schema.users.id, callerId))
      .limit(1);
    if (!u || !u.isActive) {
      return {
        allowed: false,
        status: 401,
        error: "Akun pengguna tidak ditemukan atau berstatus nonaktif."
      };
    }
    role = String(u.role || "").toUpperCase();
    callerTenantId = u.tenantId || null;
    isPlatformSuperAdmin = role === "SUPERADMIN" && !callerTenantId;
    assignedBranchId = u.branchId || null;
    customPerms = Array.isArray(u.customPermissions) ? (u.customPermissions as string[]) : [];
  } else {
    return {
      allowed: false,
      status: 401,
      error: "Identitas pengguna tidak valid atau sesi kedaluwarsa."
    };
  }

  const hasExplicitTenantEdit =
    customPerms.includes("settings:tenant:edit") || role === "SUPERADMIN" || role === "OWNER";
  if ((role === "CASHIER" || role === "GUEST") && !hasExplicitTenantEdit) {
    return {
      allowed: false,
      status: 403,
      error: "Akses ditolak: Peran Anda tidak memiliki wewenang mengelola data cabang dan lokasi penyimpanan."
    };
  }

  // Pastikan cabang target milik tenant pengguna (kecuali SUPERADMIN platform global)
  if (targetBranchId && UUID_REGEX.test(targetBranchId) && !isPlatformSuperAdmin) {
    if (!callerTenantId) {
      return { allowed: false, status: 403, error: "Akun tidak terikat ke tenant apotek aktif." };
    }
    const [branchRow] = await db
      .select({ id: schema.branches.id })
      .from(schema.branches)
      .where(and(eq(schema.branches.id, targetBranchId), eq(schema.branches.tenantId, callerTenantId)))
      .limit(1);
    if (!branchRow) {
      return {
        allowed: false,
        status: 403,
        error: "Akses ditolak: cabang target bukan milik tenant apotek Anda."
      };
    }
  }

  const allowedBranchIds = await getUserAllowedBranchIds(callerId);
  const branchMode = resolveUserBranchMode(assignedBranchId, allowedBranchIds);
  const isAllBranches = branchMode === "ALL";
  if (requireAllBranches && !isAllBranches) {
    return {
      allowed: false,
      status: 403,
      error: "Akses ditolak: Hanya pengguna dengan penugasan Semua Cabang yang dapat menambah cabang baru."
    };
  }

  if (
    targetBranchId &&
    !isAllBranches &&
    !isBranchAllowedForUser({
      userBranchId: assignedBranchId,
      allowedBranchIds,
      requestedBranchId: targetBranchId
    })
  ) {
    return {
      allowed: false,
      status: 403,
      error: "Akses ditolak: Anda hanya dapat mengubah data cabang dan lokasi pada cabang penugasan Anda."
    };
  }

  return { allowed: true, isAllBranches };
}

/**
 * Resolusi tenant aktif (prioritas subdomain host -> fallback x-tenant-id untuk dev root/IP).
 */
export async function resolveActiveManagementTenant(
  headers: Record<string, string | undefined>,
  queryHost?: string
) {
  const tenantCtx = await resolveRequestTenantContext(headers, queryHost);
  const rootDomains = Array.from(
    new Set([...getConfiguredRootDomains(), tenantCtx.hostCtx.rootDomain].filter(Boolean))
  );

  if (tenantCtx.status === "blocked_unknown_subdomain") {
    return {
      blocked: true as const,
      subdomain: tenantCtx.subdomain,
      tenant: null,
      rootDomains,
      hostCtx: tenantCtx.hostCtx
    };
  }

  let tenant = tenantCtx.tenant;
  const callerId = (headers["x-user-id"] || "").trim();
  let callerUser: { tenantId: string | null; role: string } | null = null;
  if (callerId && UUID_REGEX.test(callerId)) {
    const [u] = await db
      .select({ tenantId: schema.users.tenantId, role: schema.users.role })
      .from(schema.users)
      .where(eq(schema.users.id, callerId))
      .limit(1);
    if (u) {
      callerUser = { tenantId: u.tenantId || null, role: String(u.role || "").toUpperCase() };
    }
  }

  const isPlatformSuperAdmin = callerUser?.role === "SUPERADMIN" && !callerUser.tenantId;

  if (!tenant) {
    const targetTenantId = isPlatformSuperAdmin
      ? (headers["x-tenant-id"] || "").trim()
      : callerUser?.tenantId || "";
    if (targetTenantId && UUID_REGEX.test(targetTenantId)) {
      const [found] = await db
        .select()
        .from(schema.tenants)
        .where(eq(schema.tenants.id, targetTenantId))
        .limit(1);
      tenant = found ?? null;
    }
  } else if (callerUser && !isPlatformSuperAdmin && callerUser.tenantId !== tenant.id) {
    // Mencegah caller dari tenant lain menggunakan tenantCtx subdomain orang lain
    return {
      blocked: true as const,
      subdomain: tenantCtx.subdomain,
      tenant: null,
      rootDomains,
      hostCtx: tenantCtx.hostCtx
    };
  }

  const activeSubdomain =
    tenantCtx.subdomain ||
    (tenant ? resolveTenantSubdomainSlug(tenant, undefined, rootDomains) : null);

  return {
    blocked: false as const,
    subdomain: activeSubdomain,
    tenant,
    rootDomains,
    hostCtx: tenantCtx.hostCtx
  };
}

/**
 * Resolusi apakah pemanggil memiliki wewenang mengelola staf (Owner/Superadmin atau delegasi settings:users:manage).
 * Selalu membaca role & customPermissions dari DB berdasarkan callerId (anti-spoofing x-user-role).
 */
export async function resolveCallerManageUsersAccess(
  headers: Record<string, string | undefined>
): Promise<{
  callerId: string;
  callerRole: string;
  isCallerOwnerOrSuper: boolean;
  callerHasManageUsers: boolean;
}> {
  const callerId = (headers["x-user-id"] || "").trim();
  if (!callerId || !UUID_REGEX.test(callerId)) {
    return {
      callerId,
      callerRole: "GUEST",
      isCallerOwnerOrSuper: false,
      callerHasManageUsers: false
    };
  }

  const [callerUser] = await db
    .select({
      role: schema.users.role,
      customPermissions: schema.users.customPermissions,
      isActive: schema.users.isActive
    })
    .from(schema.users)
    .where(eq(schema.users.id, callerId))
    .limit(1);

  if (!callerUser || !callerUser.isActive) {
    return {
      callerId,
      callerRole: "GUEST",
      isCallerOwnerOrSuper: false,
      callerHasManageUsers: false
    };
  }

  const callerRole = String(callerUser.role || "GUEST").toUpperCase();
  const isCallerOwnerOrSuper = callerRole === "SUPERADMIN" || callerRole === "OWNER";
  const callerPerms = Array.isArray(callerUser.customPermissions)
    ? (callerUser.customPermissions as string[])
    : [];
  const callerHasManageUsers = isCallerOwnerOrSuper || callerPerms.includes("settings:users:manage");

  return { callerId, callerRole, isCallerOwnerOrSuper, callerHasManageUsers };
}

/**
 * Menggabungkan perubahan customPermissions dengan proteksi agar user delegasi non-Owner
 * tidak dapat menambah atau mencabut izin prerogatif Owner (nonDelegable).
 */
export function mergeDelegableCustomPermissions(
  incomingPermissions: string[],
  existingPermissions: unknown,
  isCallerOwnerOrSuper: boolean
): string[] {
  if (isCallerOwnerOrSuper) {
    return incomingPermissions;
  }
  const ownerPrerogativeKeys = new Set(
    PERMISSION_DEFINITIONS.filter((p) => p.nonDelegable).map((p) => p.key as string)
  );
  const prevPerms = Array.isArray(existingPermissions) ? (existingPermissions as string[]) : [];
  const preservedOwnerPerms = prevPerms.filter((p) => ownerPrerogativeKeys.has(p));
  const filteredIncoming = incomingPermissions.filter((p) => !ownerPrerogativeKeys.has(p));
  return Array.from(new Set([...filteredIncoming, ...preservedOwnerPerms]));
}
