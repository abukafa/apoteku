import { Elysia } from "elysia";
import {
  canAccessApi,
  isValidRole,
  setRolePermissionOverrides,
  type UserRole
} from "@apoteku/core";
import { db, schema } from "@apoteku/db";
import { eq } from "drizzle-orm";

interface CachedUserAuth {
  role: UserRole;
  perms: string[];
  tenantId: string | null;
  branchId: string | null;
  isActive: boolean;
  ts: number;
}

const userPermsCache = new Map<string, CachedUserAuth>();
const CACHE_TTL_MS = 15000; // 15 detik
const OVERRIDES_TTL_MS = 30000; // 30 detik
let lastOverridesLoadedAt = 0;
let overridesLoadPromise: Promise<void> | null = null;
const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function invalidateRbacOverridesCache() {
  lastOverridesLoadedAt = 0;
}

export async function ensureRbacOverridesLoaded(force = false): Promise<void> {
  const now = Date.now();
  if (!force && now - lastOverridesLoadedAt < OVERRIDES_TTL_MS) return;
  if (overridesLoadPromise) return overridesLoadPromise;

  overridesLoadPromise = (async () => {
    try {
      const [row] = await db
        .select({ rbacRoleOverrides: schema.platformSettings.rbacRoleOverrides })
        .from(schema.platformSettings)
        .where(eq(schema.platformSettings.id, "global"))
        .limit(1);
      setRolePermissionOverrides((row?.rbacRoleOverrides as Record<string, string[]>) || null);
      lastOverridesLoadedAt = Date.now();
    } catch {
      // Abaikan jika tabel belum tersedia saat unit test tanpa DB
    } finally {
      overridesLoadPromise = null;
    }
  })();

  return overridesLoadPromise;
}

export function invalidateUserPermsCache(userId?: string) {
  if (userId) {
    userPermsCache.delete(userId);
  } else {
    userPermsCache.clear();
  }
}

/**
 * Middleware RBAC Guard Global untuk API Server Elysia.js
 * Memeriksa kesesuaian peran pengguna (x-user-role) & izin kustom terhadap aturan API di @apoteku/core.
 */
export const rbacGuard = new Elysia({ name: "rbac-guard" })
  .derive({ as: "global" }, ({ headers }) => {
    const rawRole = (headers["x-user-role"] || "").toUpperCase();
    const role: UserRole = isValidRole(rawRole) ? (rawRole as UserRole) : "GUEST";
    const userId = headers["x-user-id"] as string | undefined;

    let customPermissions: string[] = [];
    const rawCustom = headers["x-custom-permissions"];
    if (rawCustom && typeof rawCustom === "string") {
      try {
        const parsed = JSON.parse(rawCustom);
        if (Array.isArray(parsed) && parsed.length > 0) {
          customPermissions = parsed;
        }
      } catch (_) {}
    }

    return {
      currentUserRole: role,
      currentUserId: userId,
      currentUserPermissions: customPermissions
    };
  })
  .onBeforeHandle({ as: "global" }, async ({ currentUserRole, currentUserId, currentUserPermissions, request, set }) => {
    const url = new URL(request.url);
    const pathname = url.pathname;
    const method = request.method;

    let effectiveRole: UserRole = currentUserRole;
    let perms: string[] = [];
    let dbLoaded = false;

    const normPath = pathname.startsWith("/api") ? pathname.slice(4) || "/" : pathname;
    const isPublic =
      pathname === "/health" ||
      pathname.startsWith("/health/") ||
      pathname === "/internal" ||
      pathname.startsWith("/internal/") ||
      normPath === "/health" ||
      normPath.startsWith("/health/") ||
      normPath.startsWith("/swagger") ||
      normPath.startsWith("/uploads") ||
      normPath.startsWith("/media/stream") ||
      normPath.startsWith("/console/billing/webhook") ||
      normPath === "/auth/login" ||
      normPath === "/auth/register" ||
      normPath === "/auth/domain" ||
      normPath === "/auth/status" ||
      normPath === "/auth/handoff";

    let userDbTenantId: string | null = null;
    let userDbBranchId: string | null = null;
    let userIsActive = false;

    if (!isPublic && currentUserId && UUID_REGEX.test(currentUserId)) {
      const cached = userPermsCache.get(currentUserId);
      const now = Date.now();
      if (cached && now - cached.ts < CACHE_TTL_MS) {
        effectiveRole = cached.role;
        perms = cached.perms;
        userDbTenantId = cached.tenantId;
        userDbBranchId = cached.branchId;
        userIsActive = cached.isActive;
        dbLoaded = true;
      } else {
        try {
          const [u] = await db
            .select({
              role: schema.users.role,
              customPermissions: schema.users.customPermissions,
              tenantId: schema.users.tenantId,
              branchId: schema.users.branchId,
              isActive: schema.users.isActive
            })
            .from(schema.users)
            .where(eq(schema.users.id, currentUserId))
            .limit(1);
          if (u) {
            const dbRoleRaw = String(u.role || "").toUpperCase();
            const dbRole = isValidRole(dbRoleRaw) ? (dbRoleRaw as UserRole) : currentUserRole;
            effectiveRole = dbRole;
            perms = Array.isArray(u.customPermissions) ? (u.customPermissions as string[]) : [];
            userDbTenantId = u.tenantId || null;
            userDbBranchId = u.branchId || null;
            userIsActive = Boolean(u.isActive);
            userPermsCache.set(currentUserId, {
              role: dbRole,
              perms,
              tenantId: userDbTenantId,
              branchId: userDbBranchId,
              isActive: userIsActive,
              ts: now
            });
            dbLoaded = true;
          }
        } catch (_) {}
      }

      if (dbLoaded && !userIsActive) {
        set.status = 401;
        return {
          success: false,
          error: "ACCOUNT_INACTIVE",
          message: "Akun Anda tidak aktif atau telah dihapus. Silakan hubungi administrator."
        };
      }
    }

    // Hanya fallback ke header permissions bila mode public; pada rute terproteksi gunakan DB sebagai Source of Truth
    if (!dbLoaded && isPublic && currentUserPermissions.length > 0) {
      perms = currentUserPermissions;
    }

    // Pastikan matriks RBAC override dari DB sudah dimuat sebelum evaluasi izin API
    await ensureRbacOverridesLoaded();

    const access = canAccessApi(effectiveRole, pathname, method, perms);
    if (!access.allowed) {
      set.status = 403;
      return {
        success: false,
        error: "FORBIDDEN",
        message:
          access.reason ||
          (access.requiredPermission
            ? `Dibutuhkan akses "${access.requiredPermission}" untuk bisa melakukan aksi ini`
            : "Dibutuhkan hak akses yang sesuai untuk bisa melakukan aksi ini"),
        requiredPermission: access.requiredPermission
      };
    }
  });
