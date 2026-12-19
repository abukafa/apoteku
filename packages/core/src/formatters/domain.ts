/**
 * Utilitas format & ekstraksi domain dan sintesis email self-domain apotek.
 */

/**
 * Ekstraksi domain bersih dari string URL atau website tenant.
 * Contoh:
 * - "https://hafidzfarma.com" -> "hafidzfarma.com"
 * - "http://www.hafidzfarma.com/about" -> "hafidzfarma.com"
 * - "hafidzfarma.com" -> "hafidzfarma.com"
 * - "http://localhost:5173" -> "hafidzfarma.com" (default fallback)
 */
export function extractDomainFromUrl(rawUrl?: string | null, fallbackDomain = "hafidzfarma.com"): string {
  if (!rawUrl || typeof rawUrl !== "string") {
    return fallbackDomain;
  }

  const trimmed = rawUrl.trim().toLowerCase();
  if (!trimmed) return fallbackDomain;

  try {
    const withProto = trimmed.startsWith("http://") || trimmed.startsWith("https://")
      ? trimmed
      : `https://${trimmed}`;
    const parsed = new URL(withProto);
    let host = parsed.hostname.replace(/^www\./, "");

    // Jangan gunakan localhost atau 127.0.0.1 sebagai domain email
    if (host === "localhost" || host === "127.0.0.1" || !host.includes(".")) {
      return fallbackDomain;
    }

    return host;
  } catch {
    const cleaned = trimmed
      .replace(/^https?:\/\//, "")
      .replace(/^www\./, "")
      .split("/")[0]
      .split(":")[0];

    if (cleaned && cleaned.includes(".")) {
      return cleaned;
    }
    return fallbackDomain;
  }
}

/**
 * Validasi format username pengguna:
 * - Minimal 3 karakter, maksimal 50 karakter
 * - Hanya boleh huruf, angka, titik (.), strip (-), dan underscore (_)
 * - Tidak boleh diawali atau diakhiri simbol
 */
export function validateUsername(username?: string | null): { valid: boolean; error?: string; cleanUsername: string } {
  if (!username || typeof username !== "string") {
    return { valid: false, error: "Username tidak boleh kosong", cleanUsername: "" };
  }

  const clean = username.trim().toLowerCase();

  if (clean.length < 3) {
    return { valid: false, error: "Username minimal harus 3 karakter", cleanUsername: clean };
  }

  if (clean.length > 50) {
    return { valid: false, error: "Username maksimal 50 karakter", cleanUsername: clean };
  }

  if (!/^[a-z0-9][a-z0-9._-]*[a-z0-9]$/.test(clean)) {
    return {
      valid: false,
      error: "Username hanya boleh huruf, angka, titik (.), strip (-), atau underscore (_)",
      cleanUsername: clean
    };
  }

  return { valid: true, cleanUsername: clean };
}

/**
 * Sintesis email resmi self-domain apotek berdasarkan username dan domain tenant:
 * Contoh: "abukafa" + "https://hafidzfarma.com" => "abukafa@hafidzfarma.com"
 */
export function synthesizeUserEmail(username: string, rawWebsiteOrDomain?: string | null, fallbackDomain = "hafidzfarma.com"): string {
  const cleanUser = (username || "").trim().toLowerCase().replace(/[^a-z0-9._-]/g, "");
  const domain = extractDomainFromUrl(rawWebsiteOrDomain, fallbackDomain);
  return `${cleanUser || "user"}@${domain}`;
}

export const DEFAULT_ROOT_DOMAINS = ["apoteku.id", "localhost"] as const;

const MULTI_PART_PUBLIC_SUFFIXES = new Set([
  "co.id",
  "ac.id",
  "go.id",
  "or.id",
  "web.id",
  "sch.id",
  "my.id",
  "biz.id",
  "net.id",
  "co.uk",
  "com.au"
]);

const TUNNEL_HOST_SUFFIXES = [
  "sslip.io",
  "ngrok-free.app",
  "ngrok-free.dev",
  "ngrok.io",
  "ngrok.app",
  "trycloudflare.com"
];

export interface HostContext {
  hostname: string;
  port: string;
  protocol: string;
  origin: string;
  isRootDomain: boolean;
  isSubdomain: boolean;
  isLocalIp: boolean;
  isTunnelHost: boolean;
  subdomain: string | null;
  rootDomain: string;
  rootOrigin: string;
}

export function normalizeSubdomainSlug(raw?: string | null): string {
  return String(raw || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]/g, "")
    .replace(/^-+|-+$/g, "");
}

function isIpHostname(hostname: string): boolean {
  if (!hostname) return false;
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(hostname)) return true;
  if (hostname.includes(":") || hostname === "[::1]") return true;
  return false;
}

function splitHostAndPort(rawInput?: string | null, protocolHint?: string): { hostname: string; port: string; protocol: string } {
  const raw = String(rawInput || "").trim();
  if (!raw) {
    return { hostname: "localhost", port: "", protocol: protocolHint || "http" };
  }

  let detectedProtocol = (protocolHint || "").replace(/:$/, "").toLowerCase();
  let hostPart = raw;

  const protoMatch = raw.match(/^(https?):\/\//i);
  if (protoMatch) {
    detectedProtocol = protoMatch[1].toLowerCase();
    hostPart = raw.slice(protoMatch[0].length);
  }

  // Strip path, query, hash, and auth prefix
  hostPart = hostPart.split(/[/?#]/)[0] || "";
  if (hostPart.includes("@")) {
    hostPart = hostPart.split("@").pop() || "";
  }

  let hostname = "";
  let port = "";

  if (hostPart.startsWith("[")) {
    const endBracket = hostPart.indexOf("]");
    if (endBracket !== -1) {
      hostname = hostPart.slice(0, endBracket + 1).toLowerCase();
      const rest = hostPart.slice(endBracket + 1);
      if (rest.startsWith(":")) port = rest.slice(1);
    } else {
      hostname = hostPart.toLowerCase();
    }
  } else {
    const colonIdx = hostPart.lastIndexOf(":");
    if (colonIdx !== -1) {
      const maybePort = hostPart.slice(colonIdx + 1);
      if (/^\d+$/.test(maybePort)) {
        hostname = hostPart.slice(0, colonIdx).toLowerCase();
        port = maybePort;
      } else {
        hostname = hostPart.toLowerCase();
      }
    } else {
      hostname = hostPart.toLowerCase();
    }
  }

  if (!hostname) hostname = "localhost";

  if (!detectedProtocol) {
    const isLocal = hostname === "localhost" || hostname.endsWith(".localhost") || isIpHostname(hostname) || Boolean(port);
    detectedProtocol = isLocal ? "http" : "https";
  }

  return { hostname, port, protocol: detectedProtocol };
}

/**
 * Mengurai host/URL aktif untuk membedakan root domain (misal: apoteku.id, domain.id, localhost)
 * dengan subdomain tenant (misal: hafidzfarma.apoteku.id, sub.domain.id, hafidzfarma.localhost).
 */
export function parseHostContext(
  rawHostOrUrl?: string | null,
  extraRootDomains: string[] = [],
  protocolHint?: string
): HostContext {
  const { hostname, port, protocol } = splitHostAndPort(rawHostOrUrl, protocolHint);
  const portSuffix = port ? `:${port}` : "";
  const origin = `${protocol}://${hostname}${portSuffix}`;

  if (isIpHostname(hostname)) {
    return {
      hostname,
      port,
      protocol,
      origin,
      isRootDomain: true,
      isSubdomain: false,
      isLocalIp: true,
      isTunnelHost: false,
      subdomain: null,
      rootDomain: hostname,
      rootOrigin: origin
    };
  }

  const isTunnelHost = TUNNEL_HOST_SUFFIXES.some(
    (suffix) => hostname === suffix || hostname.endsWith(`.${suffix}`)
  );
  if (isTunnelHost) {
    return {
      hostname,
      port,
      protocol,
      origin,
      isRootDomain: true,
      isSubdomain: false,
      isLocalIp: false,
      isTunnelHost: true,
      subdomain: null,
      rootDomain: hostname,
      rootOrigin: origin
    };
  }

  const normalizedExtraRoots = extraRootDomains
    .map((d) => String(d || "").trim().toLowerCase().replace(/^www\./, ""))
    .filter(Boolean);
  const knownRoots = Array.from(new Set([...DEFAULT_ROOT_DOMAINS, ...normalizedExtraRoots])).sort(
    (a, b) => b.length - a.length
  );

  for (const root of knownRoots) {
    if (hostname === root || hostname === `www.${root}`) {
      return {
        hostname,
        port,
        protocol,
        origin,
        isRootDomain: true,
        isSubdomain: false,
        isLocalIp: false,
        isTunnelHost: false,
        subdomain: null,
        rootDomain: root,
        rootOrigin: `${protocol}://${root}${portSuffix}`
      };
    }
    if (hostname.endsWith(`.${root}`)) {
      const prefix = hostname.slice(0, -(root.length + 1));
      if (prefix && prefix !== "www") {
        return {
          hostname,
          port,
          protocol,
          origin,
          isRootDomain: false,
          isSubdomain: true,
          isLocalIp: false,
          isTunnelHost: false,
          subdomain: prefix,
          rootDomain: root,
          rootOrigin: `${protocol}://${root}${portSuffix}`
        };
      }
    }
  }

  // Fallback untuk domain kustom (mis. domain.id vs sub.domain.id, atau domain.co.id vs sub.domain.co.id)
  const bare = hostname.startsWith("www.") ? hostname.slice(4) : hostname;
  const labels = bare.split(".").filter(Boolean);
  if (labels.length <= 2) {
    return {
      hostname,
      port,
      protocol,
      origin,
      isRootDomain: true,
      isSubdomain: false,
      isLocalIp: false,
      isTunnelHost: false,
      subdomain: null,
      rootDomain: bare,
      rootOrigin: `${protocol}://${bare}${portSuffix}`
    };
  }

  const lastTwo = `${labels[labels.length - 2]}.${labels[labels.length - 1]}`;
  const rootLabelCount = MULTI_PART_PUBLIC_SUFFIXES.has(lastTwo) ? 3 : 2;
  if (labels.length > rootLabelCount) {
    const rootDomain = labels.slice(labels.length - rootLabelCount).join(".");
    const subdomain = labels.slice(0, labels.length - rootLabelCount).join(".");
    return {
      hostname,
      port,
      protocol,
      origin,
      isRootDomain: false,
      isSubdomain: true,
      isLocalIp: false,
      isTunnelHost: false,
      subdomain,
      rootDomain,
      rootOrigin: `${protocol}://${rootDomain}${portSuffix}`
    };
  }

  return {
    hostname,
    port,
    protocol,
    origin,
    isRootDomain: true,
    isSubdomain: false,
    isLocalIp: false,
    isTunnelHost: false,
    subdomain: null,
    rootDomain: bare,
    rootOrigin: `${protocol}://${bare}${portSuffix}`
  };
}

/**
 * Mengekstrak label subdomain tenant dari URL website / hostname (mis: https://hafidzfarma.apoteku.id -> hafidzfarma).
 */
export function extractSubdomainFromUrlOrHost(
  rawWebsiteOrHost?: string | null,
  extraRootDomains: string[] = []
): string | null {
  if (!rawWebsiteOrHost || !rawWebsiteOrHost.trim()) return null;
  const ctx = parseHostContext(rawWebsiteOrHost, extraRootDomains);
  return ctx.isSubdomain ? ctx.subdomain : null;
}

/**
 * Membangun URL dinamis menuju root domain (mis: tombol "Kembali ke apoteku.id" dari subdomain).
 */
export function buildRootDomainUrl(
  path = "/",
  hostContextOrUrl?: HostContext | string | null,
  extraRootDomains: string[] = []
): string {
  const ctx =
    typeof hostContextOrUrl === "object" && hostContextOrUrl !== null
      ? hostContextOrUrl
      : parseHostContext(hostContextOrUrl, extraRootDomains);
  const cleanPath = path.startsWith("/") ? path : `/${path}`;
  return `${ctx.rootOrigin}${cleanPath}`;
}

/**
 * Membangun URL dinamis menuju subdomain tenant tertentu berdasarkan konteks host aktif (menjaga protokol & port dev/prod).
 */
export function buildTenantSubdomainUrl(
  subdomain: string,
  path = "/login",
  hostContextOrUrl?: HostContext | string | null,
  extraRootDomains: string[] = []
): string {
  const cleanSub = normalizeSubdomainSlug(subdomain);
  const cleanPath = path.startsWith("/") ? path : `/${path}`;
  if (!cleanSub) {
    return buildRootDomainUrl(cleanPath, hostContextOrUrl, extraRootDomains);
  }
  const ctx =
    typeof hostContextOrUrl === "object" && hostContextOrUrl !== null
      ? hostContextOrUrl
      : parseHostContext(hostContextOrUrl, extraRootDomains);
  const portSuffix = ctx.port ? `:${ctx.port}` : "";
  if (ctx.isLocalIp || ctx.isTunnelHost) {
    return `${ctx.origin}${cleanPath}`;
  }
  return `${ctx.protocol}://${cleanSub}.${ctx.rootDomain}${portSuffix}${cleanPath}`;
}

export interface TenantUserVisibilityContext {
  tenantId: string | null | undefined;
  subdomain?: string | null;
  rootDomains?: readonly string[];
}

export interface TenantUserCandidate {
  tenantId?: string | null;
  role?: string | null;
  email?: string | null;
}

/**
 * Menentukan apakah sebuah akun pengguna boleh ditampilkan pada tabel
 * "Manajemen Staf & Hak Akses" milik tenant aktif (subdomain tenant):
 * 1. Bukan akun platform SUPERADMIN.
 * 2. Memiliki tenantId yang sama persis dengan tenant aktif (tidak null & bukan tenant lain).
 * 3. Email tidak menggunakan root domain platform (mis. admin@apoteku.id) dan,
 *    bila menggunakan subdomain platform, subdomain-nya wajib cocok dengan tenant aktif.
 */
export function isUserVisibleInTenantManagement(
  user: TenantUserCandidate,
  context: TenantUserVisibilityContext
): boolean {
  const activeTenantId = String(context.tenantId || "").trim();
  if (!activeTenantId) return false;

  const role = String(user.role || "").trim().toUpperCase();
  if (role === "SUPERADMIN") return false;

  const userTenantId = String(user.tenantId || "").trim();
  if (!userTenantId || userTenantId !== activeTenantId) return false;

  const rawEmail = String(user.email || "").trim().toLowerCase();
  if (rawEmail.includes("@")) {
    const emailDomain = rawEmail.split("@").pop()?.trim() || "";
    if (emailDomain) {
      const extraRoots = [...(context.rootDomains || [])];
      const knownRoots = new Set(
        [...DEFAULT_ROOT_DOMAINS, ...extraRoots]
          .map((d) => String(d || "").trim().toLowerCase().replace(/^www\./, ""))
          .filter(Boolean)
      );
      const bareEmailDomain = emailDomain.replace(/^www\./, "");
      if (knownRoots.has(bareEmailDomain)) {
        return false;
      }

      const activeSub = normalizeSubdomainSlug(context.subdomain);
      if (activeSub) {
        const emailCtx = parseHostContext(emailDomain, extraRoots);
        if (emailCtx.isSubdomain && emailCtx.subdomain) {
          const emailSub = normalizeSubdomainSlug(emailCtx.subdomain);
          if (emailSub && emailSub !== activeSub) {
            return false;
          }
        }
      }
    }
  }

  return true;
}
