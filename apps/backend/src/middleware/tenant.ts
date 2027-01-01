import { Elysia } from "elysia";
import { db, schema } from "@apoteku/db";
import { eq } from "drizzle-orm";
import { evaluateTenantOperationalAccess, isUuidString, resolveSessionBranchId } from "@apoteku/core";
import { resolveRequestTenantContext } from "../modules/auth/tenant-host.js";
import { getUserAllowedBranchIds } from "../modules/auth/user-branches.helper.js";

export interface TenantContext {
  tenantId: string;
  branchId: string;
  assignedBranchId: string | null;
  userId: string;
  role: string;
  isSuperAdmin: boolean;
}

const PUBLIC_UNAUTHENTICATED_PATHS = new Set([
  "/health",
  "/auth/login",
  "/auth/register",
  "/auth/register-tenant",
  "/auth/plans",
  "/auth/domain",
  "/auth/status",
  "/auth/handoff"
]);

function isPublicPath(normPath: string): boolean {
  if (PUBLIC_UNAUTHENTICATED_PATHS.has(normPath)) return true;
  if (
    normPath.startsWith("/health/") ||
    normPath.startsWith("/swagger") ||
    normPath.startsWith("/uploads") ||
    normPath.startsWith("/media/stream") ||
    normPath.startsWith("/console/billing/webhook") ||
    normPath.startsWith("/internal/")
  ) {
    return true;
  }
  return false;
}

interface TenantStatusCacheItem {
  isActive: boolean;
  subscriptionStatus: string | null;
  trialEndsAt: Date | null;
  currentPeriodEnd: Date | null;
  ts: number;
}

const tenantStatusCache = new Map<string, TenantStatusCacheItem>();
const TENANT_STATUS_TTL_MS = 5000;

export function invalidateTenantStatusCache(tenantId?: string) {
  if (tenantId) {
    tenantStatusCache.delete(tenantId);
  } else {
    tenantStatusCache.clear();
  }
}

async function getTenantAccessStatus(tenantId: string): Promise<{
  isActive: boolean;
  subscriptionStatus: string | null;
  trialEndsAt: Date | null;
  currentPeriodEnd: Date | null;
} | null> {
  const cached = tenantStatusCache.get(tenantId);
  const now = Date.now();
  if (cached && now - cached.ts < TENANT_STATUS_TTL_MS) {
    return {
      isActive: cached.isActive,
      subscriptionStatus: cached.subscriptionStatus,
      trialEndsAt: cached.trialEndsAt,
      currentPeriodEnd: cached.currentPeriodEnd
    };
  }

  const [row] = await db
    .select({
      isActive: schema.tenants.isActive,
      subscriptionStatus: schema.tenantSubscriptions.status,
      currentPeriodEnd: schema.tenantSubscriptions.currentPeriodEnd
    })
    .from(schema.tenants)
    .leftJoin(schema.tenantSubscriptions, eq(schema.tenants.id, schema.tenantSubscriptions.tenantId))
    .where(eq(schema.tenants.id, tenantId))
    .limit(1);

  if (!row) return null;
  const subStatus = row.subscriptionStatus || "ACTIVE";
  const result = {
    isActive: Boolean(row.isActive),
    subscriptionStatus: subStatus,
    trialEndsAt: subStatus === "TRIAL" ? (row.currentPeriodEnd || null) : null,
    currentPeriodEnd: row.currentPeriodEnd || null
  };
  tenantStatusCache.set(tenantId, { ...result, ts: now });
  return result;
}

/**
 * Middleware Anti-Spoofing & Isolasi Multi-Tenant Global:
 * - Memvalidasi kepemilikan tenant user (DB `users.tenant_id`) terhadap subdomain (`x-tenant-host`) dan header `x-tenant-id`.
 * - Menolak request operasional tanpa user valid (`401`) atau lintas tenant (`403`).
 * - Memblokir seluruh endpoint operasional ketika tenant nonaktif atau `SUSPENDED` (kecuali `/api/console/*` untuk pembayaran tagihan).
 */
export const tenantMiddleware = new Elysia({ name: "tenant-context" })
  .derive({ as: "global" }, ({ headers }) => {
    const rawBranchId = (headers["x-branch-id"] as string) || "";
    const userId = (headers["x-user-id"] as string) || "";
    const headerTenantId = (headers["x-tenant-id"] as string) || "";

    return {
      tenant: {
        tenantId: isUuidString(headerTenantId) ? headerTenantId.trim() : "",
        branchId: rawBranchId && rawBranchId !== "ALL" ? rawBranchId.trim() : "",
        assignedBranchId: null,
        userId: userId.trim(),
        role: "",
        isSuperAdmin: false
      } as TenantContext
    };
  })
  .onBeforeHandle({ as: "global" }, async ({ headers, request, tenant, set }) => {
    const url = new URL(request.url);
    const pathname = url.pathname;
    const normPath = pathname.startsWith("/api") ? pathname.slice(4) || "/" : pathname;
    const method = request.method.toUpperCase();

    if (isPublicPath(normPath)) {
      return;
    }

    const hostCtx = await resolveRequestTenantContext(
      headers as Record<string, string | undefined>,
      url.searchParams.get("host") || undefined
    );

    if (hostCtx.status === "blocked_unknown_subdomain") {
      set.status = 403;
      return {
        success: false,
        error: "BLOCKED_SUBDOMAIN",
        message: `Subdomain "${hostCtx.subdomain}" tidak terdaftar atau tidak aktif.`
      };
    }

    const rawUserId = (headers["x-user-id"] as string | undefined)?.trim() || "";
    const headerTenantId = (headers["x-tenant-id"] as string | undefined)?.trim() || "";

    // Khusus GET /api/branches oleh tamu sebelum login di halaman registrasi subdomain
    if (!rawUserId && normPath === "/branches" && method === "GET" && hostCtx.status === "tenant_subdomain" && hostCtx.tenant) {
      tenant.tenantId = hostCtx.tenant.id;
      return;
    }

    if (!isUuidString(rawUserId)) {
      set.status = 401;
      return {
        success: false,
        error: "UNAUTHORIZED",
        message: "Identitas pengguna tidak valid atau sesi kedaluwarsa. Silakan masuk kembali."
      };
    }

    const [dbUser] = await db
      .select({
        id: schema.users.id,
        tenantId: schema.users.tenantId,
        branchId: schema.users.branchId,
        role: schema.users.role,
        isActive: schema.users.isActive
      })
      .from(schema.users)
      .where(eq(schema.users.id, rawUserId))
      .limit(1);

    if (!dbUser || !dbUser.isActive) {
      set.status = 401;
      return {
        success: false,
        error: "ACCOUNT_INACTIVE",
        message: "Akun pengguna tidak ditemukan atau tidak aktif."
      };
    }

    const dbRole = String(dbUser.role || "GUEST").toUpperCase();
    const isPlatformSuperAdmin = dbRole === "SUPERADMIN";
    const allowedBranchIds = await getUserAllowedBranchIds(dbUser.id);
    const rawHeaderBranch = (headers["x-branch-id"] as string | undefined)?.trim() || "";
    const sessionBranch = resolveSessionBranchId({
      userBranchId: dbUser.branchId,
      allowedBranchIds,
      requestedBranchId: rawHeaderBranch
    });

    if (!isPlatformSuperAdmin && !sessionBranch.allowed) {
      set.status = 403;
      return {
        success: false,
        error: "FORBIDDEN_BRANCH_SCOPE",
        message: "Akses ditolak: Anda tidak berwenang mengakses cabang di luar penugasan Anda."
      };
    }

    tenant.userId = dbUser.id;
    tenant.role = dbRole;
    tenant.isSuperAdmin = isPlatformSuperAdmin;
    tenant.assignedBranchId = sessionBranch.mode === "ALL" ? null : sessionBranch.branchId;

    if (isPlatformSuperAdmin) {
      const targetTenant =
        hostCtx.tenant?.id || (isUuidString(headerTenantId) ? headerTenantId : "");
      tenant.tenantId = targetTenant;
      if (targetTenant && hostCtx.status === "tenant_subdomain" && hostCtx.tenant && isUuidString(headerTenantId) && headerTenantId !== hostCtx.tenant.id) {
        tenant.tenantId = hostCtx.tenant.id;
      }
      return;
    }

    // Pengguna toko biasa WAJIB terikat pada tenant DB miliknya
    if (!dbUser.tenantId) {
      set.status = 403;
      return {
        success: false,
        error: "TENANT_UNBOUND",
        message: "Akun ini belum tertaut dengan tenant apotek yang valid."
      };
    }

    // Anti-spoofing subdomain host
    if (hostCtx.status === "tenant_subdomain" && hostCtx.tenant && dbUser.tenantId !== hostCtx.tenant.id) {
      set.status = 403;
      return {
        success: false,
        error: "TENANT_MISMATCH",
        message: "Akses ditolak: akun Anda tidak terdaftar pada subdomain apotek ini."
      };
    }

    // Anti-spoofing header x-tenant-id
    if (isUuidString(headerTenantId) && headerTenantId !== dbUser.tenantId) {
      set.status = 403;
      return {
        success: false,
        error: "TENANT_SPOOF_BLOCKED",
        message: "Akses ditolak: identitas tenant tidak sesuai dengan kepemilikan akun."
      };
    }

    tenant.tenantId = dbUser.tenantId;
    if (sessionBranch.mode !== "ALL" && sessionBranch.branchId) {
      tenant.branchId = sessionBranch.branchId;
    }

    const tenantStatus = await getTenantAccessStatus(dbUser.tenantId);
    if (!tenantStatus) {
      set.status = 403;
      return {
        success: false,
        error: "TENANT_NOT_FOUND",
        message: "Data tenant apotek tidak ditemukan."
      };
    }

    const accessCheck = evaluateTenantOperationalAccess({
      isTenantActive: tenantStatus.isActive,
      subscriptionStatus: tenantStatus.subscriptionStatus,
      trialEndsAt: tenantStatus.trialEndsAt,
      currentPeriodEnd: tenantStatus.currentPeriodEnd,
      normPath
    });

    if (!accessCheck.allowed) {
      set.status = 403;
      return {
        success: false,
        error: accessCheck.code || "TENANT_SUSPENDED",
        message: accessCheck.message
      };
    }
  });
