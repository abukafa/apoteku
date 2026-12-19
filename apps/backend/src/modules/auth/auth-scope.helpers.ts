import { db, schema } from "@apoteku/db";
import { eq } from "drizzle-orm";
import { PERMISSION_DEFINITIONS } from "@apoteku/core";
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

  if (callerId && UUID_REGEX.test(callerId)) {
    const [u] = await db
      .select({
        role: schema.users.role,
        branchId: schema.users.branchId,
        customPermissions: schema.users.customPermissions
      })
      .from(schema.users)
      .where(eq(schema.users.id, callerId))
      .limit(1);
    if (u) {
      role = String(u.role || "").toUpperCase();
      assignedBranchId = u.branchId || null;
      customPerms = Array.isArray(u.customPermissions) ? (u.customPermissions as string[]) : [];
    }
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

  const isAllBranches = !assignedBranchId || assignedBranchId.toUpperCase() === "ALL";
  if (requireAllBranches && !isAllBranches) {
    return {
      allowed: false,
      status: 403,
      error: "Akses ditolak: Hanya pengguna dengan penugasan Semua Cabang yang dapat menambah cabang baru."
    };
  }

  if (targetBranchId && !isAllBranches && assignedBranchId !== targetBranchId) {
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
  if (!tenant) {
    const headerTenantId = (headers["x-tenant-id"] || "").trim();
    if (headerTenantId && UUID_REGEX.test(headerTenantId)) {
      const [found] = await db
        .select()
        .from(schema.tenants)
        .where(eq(schema.tenants.id, headerTenantId))
        .limit(1);
      tenant = found ?? null;
    }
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
 */
export async function resolveCallerManageUsersAccess(
  headers: Record<string, string | undefined>
): Promise<{
  callerId: string;
  callerRole: string;
  isCallerOwnerOrSuper: boolean;
  callerHasManageUsers: boolean;
}> {
  const callerRole = (headers["x-user-role"] || "").toUpperCase();
  const callerId = (headers["x-user-id"] || "").trim();
  const isCallerOwnerOrSuper = callerRole === "SUPERADMIN" || callerRole === "OWNER";

  let callerHasManageUsers = isCallerOwnerOrSuper;
  if (!callerHasManageUsers && callerId && UUID_REGEX.test(callerId)) {
    const [callerUser] = await db
      .select({ customPermissions: schema.users.customPermissions })
      .from(schema.users)
      .where(eq(schema.users.id, callerId))
      .limit(1);
    const callerPerms = Array.isArray(callerUser?.customPermissions)
      ? (callerUser.customPermissions as string[])
      : [];
    callerHasManageUsers = callerPerms.includes("settings:users:manage");
  }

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
