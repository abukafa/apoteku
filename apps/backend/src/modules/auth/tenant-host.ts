import { db, schema } from "@apoteku/db";
import { eq, sql } from "drizzle-orm";
import {
  extractSubdomainFromUrlOrHost,
  normalizeSubdomainSlug,
  parseHostContext,
  type HostContext
} from "@apoteku/core";

export type ResolvedTenantStatus = "root_domain" | "tenant_subdomain" | "blocked_unknown_subdomain";

export type TenantRow = typeof schema.tenants.$inferSelect;

export interface RequestTenantContext {
  status: ResolvedTenantStatus;
  hostCtx: HostContext;
  subdomain: string | null;
  tenant: TenantRow | null;
}

const VALID_SUBDOMAIN_LABEL_RE = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;

export function getConfiguredRootDomains(): string[] {
  const fromEnv = (process.env.ALLOWED_TLS_BASE_DOMAINS || "apoteku.id")
    .split(",")
    .map((d) => d.trim().toLowerCase().replace(/^\.+/, ""))
    .filter(Boolean);

  const extra = (process.env.PUBLIC_ROOT_DOMAIN || "")
    .split(",")
    .map((d) => d.trim().toLowerCase().replace(/^\.+/, ""))
    .filter(Boolean);

  return Array.from(new Set(["apoteku.id", "localhost", ...fromEnv, ...extra]));
}

export function extractRawHostFromRequest(
  headers: Record<string, string | undefined>,
  queryHost?: string
): string {
  const candidate =
    headers["x-tenant-host"] ||
    headers["x-forwarded-host"] ||
    headers["origin"] ||
    headers["host"] ||
    queryHost ||
    "";
  return candidate.split(",")[0].trim();
}

export async function resolveTenantBySubdomain(
  rawSubdomain: string,
  rootDomains = getConfiguredRootDomains()
): Promise<TenantRow | null> {
  const cleanSub = normalizeSubdomainSlug(rawSubdomain);
  if (!cleanSub || !VALID_SUBDOMAIN_LABEL_RE.test(cleanSub)) {
    return null;
  }

  // Pastikan subdomain multi-level (mis. a.b.apoteku.id) tetap ditolak karena bukan single label
  if (rawSubdomain.trim().toLowerCase() !== cleanSub) {
    return null;
  }

  const [exactMatch] = await db
    .select()
    .from(schema.tenants)
    .where(sql`LOWER(${schema.tenants.subdomain}) = ${cleanSub} AND ${schema.tenants.isActive} = true`)
    .limit(1);

  if (exactMatch) {
    return exactMatch;
  }

  // Fallback pencocokan dari kolom website bila kolom subdomain belum terisi
  const activeTenants = await db
    .select()
    .from(schema.tenants)
    .where(eq(schema.tenants.isActive, true));

  for (const t of activeTenants) {
    const siteSub = extractSubdomainFromUrlOrHost(t.website, rootDomains);
    if (siteSub && siteSub.toLowerCase() === cleanSub) {
      return t;
    }
  }

  return null;
}

export async function resolveRequestTenantContext(
  headers: Record<string, string | undefined>,
  queryHost?: string
): Promise<RequestTenantContext> {
  const rootDomains = getConfiguredRootDomains();
  const rawHost = extractRawHostFromRequest(headers, queryHost);
  const protoHint = headers["x-forwarded-proto"];
  const hostCtx = parseHostContext(rawHost, rootDomains, protoHint);

  if (!hostCtx.isSubdomain || !hostCtx.subdomain) {
    return {
      status: "root_domain",
      hostCtx,
      subdomain: null,
      tenant: null
    };
  }

  const matchedTenant = await resolveTenantBySubdomain(hostCtx.subdomain, rootDomains);
  if (!matchedTenant) {
    return {
      status: "blocked_unknown_subdomain",
      hostCtx,
      subdomain: hostCtx.subdomain,
      tenant: null
    };
  }

  return {
    status: "tenant_subdomain",
    hostCtx,
    subdomain: hostCtx.subdomain,
    tenant: matchedTenant
  };
}

import { randomBytes } from "node:crypto";

export function resolveTenantSubdomainSlug(
  tenant: { subdomain?: string | null; website?: string | null; code?: string | null } | null | undefined,
  userEmail?: string | null,
  rootDomains = getConfiguredRootDomains()
): string | null {
  const explicitSub = normalizeSubdomainSlug(tenant?.subdomain);
  if (explicitSub && VALID_SUBDOMAIN_LABEL_RE.test(explicitSub)) {
    return explicitSub;
  }

  const fromWebsite = extractSubdomainFromUrlOrHost(tenant?.website, rootDomains);
  if (fromWebsite && VALID_SUBDOMAIN_LABEL_RE.test(fromWebsite)) {
    return fromWebsite;
  }

  const emailDomain = userEmail && userEmail.includes("@") ? userEmail.split("@")[1]?.trim() : "";
  if (emailDomain) {
    const fromEmail = extractSubdomainFromUrlOrHost(emailDomain, rootDomains);
    if (fromEmail && VALID_SUBDOMAIN_LABEL_RE.test(fromEmail)) {
      return fromEmail;
    }
  }

  return null;
}

export interface AuthHandoffPayload {
  userId: string;
  tenantId: string;
  targetSubdomain: string;
  activeBranchId: string | null;
  supportMode?: {
    actorUserId: string;
    actorName: string;
    tenantName: string;
    returnUrl?: string;
  };
  expiresAt: number;
}

const HANDOFF_TTL_MS = 60_000;
const authHandoffStore = new Map<string, AuthHandoffPayload>();

function pruneExpiredHandoffs(now = Date.now()) {
  for (const [k, v] of authHandoffStore.entries()) {
    if (v.expiresAt <= now) {
      authHandoffStore.delete(k);
    }
  }
}

/**
 * Membuat kode handoff sekali pakai (TTL 60 detik) untuk meneruskan sesi login
 * dari root domain ke subdomain tenant tujuan tanpa membocorkan sesi di localStorage root.
 */
export function createAuthHandoffToken(
  payload: Omit<AuthHandoffPayload, "expiresAt">
): string {
  const now = Date.now();
  pruneExpiredHandoffs(now);
  const code = randomBytes(24).toString("hex");
  authHandoffStore.set(code, {
    ...payload,
    expiresAt: now + HANDOFF_TTL_MS
  });
  return code;
}

/**
 * Mengambil sekaligus menghapus kode handoff (single-use). Mengembalikan null bila kedaluwarsa/tidak valid.
 */
export function consumeAuthHandoffToken(code?: string | null): AuthHandoffPayload | null {
  const cleanCode = String(code || "").trim();
  if (!cleanCode) return null;
  const entry = authHandoffStore.get(cleanCode);
  authHandoffStore.delete(cleanCode);
  if (!entry || entry.expiresAt <= Date.now()) {
    return null;
  }
  return entry;
}
