import { extractSubdomainFromUrlOrHost, parseHostContext, type HostContext } from "@apoteku/core";
import { api } from "$lib/services/api";

export interface ResolvedDomainInfo {
  isRootDomain: boolean;
  isSubdomain: boolean;
  isValidTenant: boolean;
  isBlocked: boolean;
  subdomain: string | null;
  rootDomain: string;
  rootOrigin: string;
  tenantId: string | null;
  domain: string;
  website: string;
  pharmacyName: string;
  logoUrl?: string;
  branches?: Array<{ id: string; code: string; name: string }>;
}

export type DomainResolutionOutcome =
  | { status: "online"; data: ResolvedDomainInfo }
  | { status: "offline_cached"; data: ResolvedDomainInfo; errorMessage?: string }
  | { status: "offline_root"; data: ResolvedDomainInfo }
  | { status: "blocked"; data: ResolvedDomainInfo }
  | { status: "unreachable"; data: ResolvedDomainInfo; errorMessage: string };

const DOMAIN_CACHE_PREFIX = "apoteku_domain_info_cache::";
const TENANT_CACHE_KEY = "apoteku_cached_tenant";

export function buildDomainFallbackFromHost(hostCtx: HostContext): ResolvedDomainInfo {
  return {
    isRootDomain: hostCtx.isRootDomain,
    isSubdomain: hostCtx.isSubdomain,
    isValidTenant: !hostCtx.isSubdomain,
    isBlocked: false,
    subdomain: hostCtx.subdomain,
    rootDomain: hostCtx.rootDomain,
    rootOrigin: hostCtx.rootOrigin,
    tenantId: null,
    domain: hostCtx.isSubdomain ? hostCtx.hostname : hostCtx.rootDomain,
    website: hostCtx.origin,
    pharmacyName: hostCtx.isSubdomain ? hostCtx.subdomain || "Apotek" : "apoteku.id",
    logoUrl: hostCtx.isSubdomain ? "" : "/img/apoteku-logo.png",
    branches: []
  };
}

export function readCachedDomainInfo(
  hostCtx: HostContext,
  storage: Storage | null | undefined = typeof localStorage !== "undefined" ? localStorage : null
): ResolvedDomainInfo | null {
  if (!storage || !hostCtx.isSubdomain || !hostCtx.subdomain) return null;

  try {
    const raw = storage.getItem(`${DOMAIN_CACHE_PREFIX}${hostCtx.hostname}`);
    if (raw) {
      const parsed = JSON.parse(raw) as ResolvedDomainInfo;
      if (parsed && parsed.isValidTenant && !parsed.isBlocked && parsed.subdomain === hostCtx.subdomain) {
        return parsed;
      }
    }
  } catch {}

  // Fallback kedua: cocokkan dari cache tenantStore bila user pernah masuk di origin ini
  try {
    const rawTenant = storage.getItem(TENANT_CACHE_KEY);
    if (rawTenant) {
      const t = JSON.parse(rawTenant);
      const tSub =
        (typeof t.subdomain === "string" && t.subdomain.trim().toLowerCase()) ||
        extractSubdomainFromUrlOrHost(t.website) ||
        null;
      if (tSub && tSub === hostCtx.subdomain.toLowerCase() && t.isActive !== false) {
        return {
          isRootDomain: false,
          isSubdomain: true,
          isValidTenant: true,
          isBlocked: false,
          subdomain: hostCtx.subdomain,
          rootDomain: hostCtx.rootDomain,
          rootOrigin: hostCtx.rootOrigin,
          tenantId: t.id || null,
          domain: `${hostCtx.subdomain}.${hostCtx.rootDomain}`,
          website: t.website || hostCtx.origin,
          pharmacyName: t.name || hostCtx.subdomain,
          logoUrl: t.logoUrl || "",
          branches: []
        };
      }
    }
  } catch {}

  return null;
}

export function writeCachedDomainInfo(
  hostname: string,
  info: ResolvedDomainInfo,
  storage: Storage | null | undefined = typeof localStorage !== "undefined" ? localStorage : null
): void {
  if (!storage || !hostname) return;
  try {
    if (info.isBlocked) {
      storage.removeItem(`${DOMAIN_CACHE_PREFIX}${hostname}`);
    } else if (info.isValidTenant) {
      storage.setItem(`${DOMAIN_CACHE_PREFIX}${hostname}`, JSON.stringify(info));
      warmTenantBrandingAsset(info.logoUrl);
    }
  } catch {}
}

const TENANT_MEDIA_CACHE = "apoteku-media-v1";

function warmTenantBrandingAsset(logoUrl?: string): void {
  if (!logoUrl || typeof window === "undefined" || typeof caches === "undefined") return;
  if (!logoUrl.startsWith("/uploads/")) return;

  caches
    .open(TENANT_MEDIA_CACHE)
    .then(async (cache) => {
      const res = await fetch(logoUrl, { credentials: "same-origin" });
      if (res.ok) {
        const headers = new Headers(res.headers);
        if (headers.get("vary")?.includes("*")) {
          headers.delete("vary");
        }
        const cleanRes = new Response(await res.arrayBuffer(), {
          status: res.status,
          statusText: res.statusText,
          headers
        });
        await cache.put(logoUrl, cleanRes);
      }
    })
    .catch(() => {});
}

/**
 * Mengambil metadata domain/subdomain dari server dengan fallback aman:
 * - Hanya mengembalikan status "blocked" bila server secara eksplisit menyatakan subdomain tidak terdaftar.
 * - Saat offline / server :3001 mati / 502, memakai cache lokal bila tersedia atau mengembalikan status "unreachable"
 *   (tidak pernah memalsukan error jaringan sebagai "subdomain tidak terdaftar").
 */
export async function resolveDomainContextWithFallback(
  hostInput?: string,
  fetcher: () => Promise<any> = () => api.auth.getDomainInfo(),
  storage: Storage | null | undefined = typeof localStorage !== "undefined" ? localStorage : null
): Promise<DomainResolutionOutcome> {
  const rawHost = hostInput ?? (typeof window !== "undefined" ? window.location.host : "localhost");
  const hostCtx = parseHostContext(rawHost);

  try {
    const res = await fetcher();
    if (res?.success && res.data) {
      const rawData = res.data;
      const isExplicitBlocked = Boolean(rawData.isBlocked === true || rawData.isValidTenant === false);
      const normalized: ResolvedDomainInfo = {
        isRootDomain: rawData.isRootDomain ?? !hostCtx.isSubdomain,
        isSubdomain: rawData.isSubdomain ?? hostCtx.isSubdomain,
        isValidTenant: isExplicitBlocked ? false : rawData.isValidTenant ?? true,
        isBlocked: isExplicitBlocked,
        subdomain: rawData.subdomain ?? hostCtx.subdomain,
        rootDomain: rawData.rootDomain || hostCtx.rootDomain,
        rootOrigin: rawData.rootOrigin || hostCtx.rootOrigin,
        tenantId: rawData.tenantId || null,
        domain: rawData.domain || hostCtx.hostname,
        website: rawData.website || hostCtx.origin,
        pharmacyName: rawData.pharmacyName || (hostCtx.isSubdomain ? hostCtx.subdomain || "ApotekKu" : "apoteku.id"),
        logoUrl: rawData.logoUrl,
        branches: Array.isArray(rawData.branches) ? rawData.branches : []
      };

      writeCachedDomainInfo(hostCtx.hostname, normalized, storage);

      if (normalized.isBlocked) {
        return { status: "blocked", data: normalized };
      }
      return { status: "online", data: normalized };
    }
  } catch (err: any) {
    const errMsg = err?.message || "Server backend tidak dapat dihubungi.";
    if (!hostCtx.isSubdomain) {
      return { status: "offline_root", data: buildDomainFallbackFromHost(hostCtx) };
    }
    const cached = readCachedDomainInfo(hostCtx, storage);
    if (cached) {
      return { status: "offline_cached", data: cached, errorMessage: errMsg };
    }
    return {
      status: "unreachable",
      data: buildDomainFallbackFromHost(hostCtx),
      errorMessage: errMsg
    };
  }

  // Fallback jika response tidak memiliki payload valid (bukan konfirmasi blocked)
  if (!hostCtx.isSubdomain) {
    return { status: "offline_root", data: buildDomainFallbackFromHost(hostCtx) };
  }
  const cached = readCachedDomainInfo(hostCtx, storage);
  if (cached) {
    return { status: "offline_cached", data: cached };
  }
  return {
    status: "unreachable",
    data: buildDomainFallbackFromHost(hostCtx),
    errorMessage: "Respons metadata domain tidak valid dari server."
  };
}
