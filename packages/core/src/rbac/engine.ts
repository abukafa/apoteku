import { isValidRole, type UserRole } from "./roles.js";
import { isExplicitGrantPermission, PERMISSION_KEYS, type PermissionKey } from "./permissions.js";
import { ROLE_PERMISSIONS } from "./matrix.js";
import { ROUTE_ACCESS_RULES, ROLE_DEFAULT_ROUTES } from "./route-rules.js";
import { API_ACCESS_RULES, PUBLIC_API_PREFIXES } from "./api-rules.js";

const VALID_PERMISSION_SET = new Set<string>(PERMISSION_KEYS);
let dynamicRoleOverrides: Partial<Record<UserRole, PermissionKey[]>> = {};

/**
 * Mengatur override matriks RBAC dinamis saat runtime (hasil sinkronisasi dari DB platform_settings).
 * Guardrails:
 * - SUPERADMIN selalu ["*"] dan tidak dapat di-override.
 * - Izin Explicit-Grant (seperti inventory:adjust) tidak pernah masuk ke role default.
 * - console:platform:manage tidak boleh diberikan ke role non-SUPERADMIN.
 */
export function setRolePermissionOverrides(
  overrides?: Record<string, readonly string[] | PermissionKey[]> | null
): void {
  const next: Partial<Record<UserRole, PermissionKey[]>> = {};
  if (!overrides || typeof overrides !== "object") {
    dynamicRoleOverrides = {};
    return;
  }

  for (const [rawRole, rawPerms] of Object.entries(overrides)) {
    const role = rawRole.toUpperCase();
    if (!isValidRole(role) || role === "SUPERADMIN" || !Array.isArray(rawPerms)) continue;

    const cleaned: PermissionKey[] = [];
    for (const p of rawPerms) {
      if (typeof p !== "string") continue;
      if (!VALID_PERMISSION_SET.has(p)) continue;
      const perm = p as PermissionKey;
      if (isExplicitGrantPermission(perm)) continue;
      if (perm === "console:platform:manage") continue;
      if (!cleaned.includes(perm)) cleaned.push(perm);
    }
    next[role] = cleaned;
  }

  dynamicRoleOverrides = next;
}

export function getRolePermissionOverrides(): Partial<Record<UserRole, PermissionKey[]>> {
  const copy: Partial<Record<UserRole, PermissionKey[]>> = {};
  for (const [role, perms] of Object.entries(dynamicRoleOverrides)) {
    if (Array.isArray(perms)) copy[role as UserRole] = [...perms];
  }
  return copy;
}

export function getEffectiveRolePermissions(role: UserRole): readonly PermissionKey[] {
  if (role === "SUPERADMIN") return ROLE_PERMISSIONS.SUPERADMIN;
  return dynamicRoleOverrides[role] ?? ROLE_PERMISSIONS[role] ?? [];
}

export interface RouteAccessResult {
  allowed: boolean;
  redirectTo?: string;
  requiredPermission?: PermissionKey;
  reason?: string;
}

export interface ApiAccessResult {
  allowed: boolean;
  requiredPermission?: PermissionKey;
  reason?: string;
}

/**
 * Mengecek apakah suatu peran (atau user dengan customPermissions) memiliki izin tertentu.
 */
export function hasPermission(
  role: UserRole,
  permission: PermissionKey,
  customPermissions?: string[] | null
): boolean {
  if (permission === "*") return true;

  // Izin Explicit-Grant (seperti inventory:adjust):
  // TIDAK pernah diberikan otomatis ke role manapun (termasuk OWNER & SUPERADMIN).
  // Wajib dicentang secara eksplisit di customPermissions pengguna pada Pengaturan Pengguna.
  if (isExplicitGrantPermission(permission)) {
    return Boolean(customPermissions && Array.isArray(customPermissions) && customPermissions.includes(permission));
  }

  if (role === "SUPERADMIN") return true;

  // Cek custom override permissions (jika ada di user profile)
  if (customPermissions && Array.isArray(customPermissions)) {
    if (customPermissions.includes("*")) return true;
    if (customPermissions.includes(permission)) return true;
  }

  // Cek matrix bawaan / override role
  const rolePerms = getEffectiveRolePermissions(role);
  if (!rolePerms) return false;
  if (rolePerms.includes("*")) return true;
  return rolePerms.includes(permission);
}

/**
 * Mengecek apakah suatu peran memiliki setidaknya salah satu dari daftar izin yang diberikan.
 */
export function hasAnyPermission(
  role: UserRole,
  permissions: PermissionKey[],
  customPermissions?: string[] | null
): boolean {
  return permissions.some((p) => hasPermission(role, p, customPermissions));
}

/**
 * Menggabungkan hak akses default bawaan peran dengan izin kustom pengguna (customPermissions).
 */
export function resolveEffectivePermissions(
  role: UserRole,
  customPermissions?: string[] | null
): string[] {
  const customUserPerms = (customPermissions || []) as string[];
  const explicitGranted = customUserPerms.filter((p) => isExplicitGrantPermission(p as PermissionKey));

  if (role === "SUPERADMIN") {
    return Array.from(new Set(["*", ...explicitGranted]));
  }
  const roleDefaultPerms = getEffectiveRolePermissions(role) as string[];
  if (roleDefaultPerms.includes("*") || customUserPerms.includes("*")) {
    return Array.from(new Set(["*", ...explicitGranted]));
  }
  return Array.from(new Set([...roleDefaultPerms, ...customUserPerms]));
}

/**
 * Mengecek hak akses ke rute URL halaman web.
 */
export function canAccessRoute(
  role: UserRole,
  pathname: string,
  customPermissions?: string[] | null
): RouteAccessResult {
  if (role === "SUPERADMIN") return { allowed: true };

  // Normalisasi trailing slash sebelum query string (contoh: /store/ -> /store, /login/ -> /login)
  const qIdx = pathname.indexOf("?");
  const rawPathPart = qIdx >= 0 ? pathname.slice(0, qIdx) : pathname;
  const queryPart = qIdx >= 0 ? pathname.slice(qIdx) : "";
  const cleanPathPart = rawPathPart.length > 1 ? rawPathPart.replace(/\/+$/, "") || "/" : rawPathPart;
  const normalizedPathname = `${cleanPathPart}${queryPart}`;

  // Halaman publik (Welcome / Manual & Login) dapat diakses oleh seluruh peran
  if (cleanPathPart === "/" || cleanPathPart === "/login") {
    return { allowed: true };
  }

  // Khusus Guest tanpa customPermissions: hanya diizinkan di /store/pengaturan
  const hasCustomGrants = Boolean(customPermissions && Array.isArray(customPermissions) && customPermissions.length > 0);
  if (role === "GUEST" && !hasCustomGrants) {
    if (normalizedPathname.startsWith("/store/pengaturan")) {
      return { allowed: true };
    }
    return {
      allowed: false,
      redirectTo: ROLE_DEFAULT_ROUTES.GUEST,
      reason: "Pengguna berstatus Tamu hanya dapat mengakses pengaturan profil dan ganti PIN."
    };
  }

  // Cari aturan rute yang cocok (prioritaskan rute spesifik terlebih dahulu)
  const sortedRules = [...ROUTE_ACCESS_RULES].sort((a, b) => b.pathPrefix.length - a.pathPrefix.length);

  for (const rule of sortedRules) {
    const isMatch = rule.exact
      ? cleanPathPart === rule.pathPrefix
      : normalizedPathname === rule.pathPrefix ||
        normalizedPathname.startsWith(rule.pathPrefix + "/") ||
        normalizedPathname.startsWith(rule.pathPrefix + "?");

    if (isMatch) {
      const allowed = Array.isArray(rule.requiredPermission)
        ? hasAnyPermission(role, rule.requiredPermission as unknown as PermissionKey[], customPermissions)
        : hasPermission(role, rule.requiredPermission as PermissionKey, customPermissions);

      const primaryPerm = Array.isArray(rule.requiredPermission)
        ? (rule.requiredPermission[0] as PermissionKey)
        : (rule.requiredPermission as PermissionKey);

      if (!allowed) {
        const permLabel = Array.isArray(rule.requiredPermission)
          ? rule.requiredPermission.join('" atau "')
          : rule.requiredPermission;
        return {
          allowed: false,
          redirectTo: ROLE_DEFAULT_ROUTES[role] || "/store",
          requiredPermission: primaryPerm,
          reason: `Dibutuhkan akses "${permLabel}" untuk bisa melakukan aksi ini`
        };
      }
      return { allowed: true, requiredPermission: primaryPerm };
    }
  }

  // Jika tidak ada aturan rute spesifik yang membatasi, izinkan akses
  return { allowed: true };
}

/**
 * Mengecek hak akses ke endpoint API backend.
 */
export function canAccessApi(
  role: UserRole,
  pathname: string,
  method: string = "GET",
  customPermissions?: string[] | null
): ApiAccessResult {
  const normPath = pathname.startsWith("/api") ? pathname.slice(4) || "/" : pathname;

  // 1. Cek endpoint publik yang di-whitelist
  const isPublic = PUBLIC_API_PREFIXES.some(
    (prefix) =>
      pathname === prefix ||
      pathname.startsWith(prefix + "/") ||
      normPath === prefix ||
      normPath.startsWith(prefix + "/")
  );
  if (isPublic) return { allowed: true };

  const normMethod = method.toUpperCase();

  // 2. Cari aturan API yang cocok (paling spesifik exact, method, & pathPrefix)
  const candidateRules = API_ACCESS_RULES.filter((rule) => {
    const pathMatch = rule.exact
      ? pathname === rule.pathPrefix || normPath === rule.pathPrefix
      : pathname === rule.pathPrefix ||
        pathname.startsWith(rule.pathPrefix + "/") ||
        normPath === rule.pathPrefix ||
        normPath.startsWith(rule.pathPrefix + "/");
    if (!pathMatch) return false;
    if (rule.method && rule.method.toUpperCase() !== normMethod) return false;
    return true;
  });

  if (candidateRules.length > 0) {
    // Urutkan berdasarkan spesifisitas (exact -> method spesifik -> pathPrefix terpanjang)
    candidateRules.sort((a, b) => {
      const aExactScore = a.exact ? 2 : 1;
      const bExactScore = b.exact ? 2 : 1;
      if (aExactScore !== bExactScore) return bExactScore - aExactScore;
      const aMethodScore = a.method ? 2 : 1;
      const bMethodScore = b.method ? 2 : 1;
      if (aMethodScore !== bMethodScore) return bMethodScore - aMethodScore;
      return b.pathPrefix.length - a.pathPrefix.length;
    });

    const rule = candidateRules[0];
    const allowed = Array.isArray(rule.requiredPermission)
      ? hasAnyPermission(role, rule.requiredPermission as unknown as PermissionKey[], customPermissions)
      : hasPermission(role, rule.requiredPermission as PermissionKey, customPermissions);

    const primaryPerm = Array.isArray(rule.requiredPermission)
      ? (rule.requiredPermission[0] as PermissionKey)
      : (rule.requiredPermission as PermissionKey);

    if (!allowed) {
      const permLabel = Array.isArray(rule.requiredPermission)
        ? rule.requiredPermission.join('" atau "')
        : rule.requiredPermission;
      return {
        allowed: false,
        requiredPermission: primaryPerm,
        reason: `Dibutuhkan akses "${permLabel}" untuk bisa melakukan aksi ini`
      };
    }
    return { allowed: true, requiredPermission: primaryPerm };
  }

  // Jika tidak ada aturan spesifik yang memblokir, izinkan secara default
  return { allowed: true };
}

/**
 * Filter grup menu navigasi Sidebar secara dinamis berdasarkan wewenang pengguna.
 */
export function filterNavigationGroups<
  TItem extends { href?: string; permission?: PermissionKey | readonly PermissionKey[] },
  TGroup extends { items: TItem[] }
>(
  role: UserRole,
  groups: TGroup[],
  customPermissions?: string[] | null
): TGroup[] {
  return groups
    .map((group) => {
      const filteredItems = group.items.filter((item) => {
        if (item.permission) {
          return Array.isArray(item.permission)
            ? hasAnyPermission(role, item.permission as unknown as PermissionKey[], customPermissions)
            : hasPermission(role, item.permission as PermissionKey, customPermissions);
        }
        if (item.href) {
          return canAccessRoute(role, item.href, customPermissions).allowed;
        }
        return true;
      });

      return {
        ...group,
        items: filteredItems
      };
    })
    .filter((group) => group.items.length > 0);
}
