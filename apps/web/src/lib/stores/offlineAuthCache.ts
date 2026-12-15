import type { ActiveUser } from "./authStore.svelte.js";

const OFFLINE_PROFILES_PREFIX = "apoteku_offline_auth_profiles::";

export interface CachedOfflineAuthEntry {
  user: ActiveUser;
  verifierHash: string;
  updatedAt: string;
}

/**
 * Mendeteksi sesi dummy warisan (non-UUID / usr-* / Darajat Rahmatulloh / tenant-hafidz-farma)
 * agar dibersihkan otomatis saat aplikasi dimuat maupun saat transisi offline -> online.
 */
export function isLegacyDummyUser(user: Partial<ActiveUser> | null | undefined): boolean {
  if (!user || typeof user !== "object") return false;
  const id = String(user.id || "").trim();
  const tenantId = String(user.tenantId || "").trim();
  if (!id) return false;
  if (id.startsWith("usr-") || id === "3432e172-c93c-4bbf-b920-83235c2cad79") {
    return true;
  }
  if (tenantId === "tenant-hafidz-farma") {
    return true;
  }
  return false;
}

export async function computeCredentialVerifier(host: string, secret: string): Promise<string> {
  const normalized = `${String(host || "localhost").trim().toLowerCase()}::${String(secret || "").trim()}`;
  const subtle = typeof globalThis !== "undefined" ? globalThis.crypto?.subtle : undefined;
  if (subtle) {
    const bytes = new TextEncoder().encode(normalized);
    const digest = await subtle.digest("SHA-256", bytes);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");
  }
  // Fallback deterministik hanya bila WebCrypto tidak tersedia di runtime test lama
  let h = 2166136261;
  for (let i = 0; i < normalized.length; i++) {
    h ^= normalized.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return `fnv1a_${(h >>> 0).toString(16)}`;
}

function getStorageKey(host: string): string {
  return `${OFFLINE_PROFILES_PREFIX}${String(host || "localhost").trim().toLowerCase()}`;
}

export function readOfflineAuthProfiles(
  host: string,
  storage: Storage | null | undefined = typeof localStorage !== "undefined" ? localStorage : null
): CachedOfflineAuthEntry[] {
  if (!storage) return [];
  try {
    const raw = storage.getItem(getStorageKey(host));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (entry: any) =>
        entry &&
        entry.user &&
        !isLegacyDummyUser(entry.user) &&
        typeof entry.verifierHash === "string" &&
        entry.verifierHash.length > 0
    );
  } catch {
    return [];
  }
}

export async function saveRealOfflineAuthProfile(
  host: string,
  user: ActiveUser,
  secret: string,
  storage: Storage | null | undefined = typeof localStorage !== "undefined" ? localStorage : null
): Promise<void> {
  if (!storage || !user?.id || isLegacyDummyUser(user)) return;
  const trimmedSecret = String(secret || "").trim();
  if (!trimmedSecret) return;

  try {
    const verifierHash = await computeCredentialVerifier(host, trimmedSecret);
    const sanitizedUser: ActiveUser = {
      ...user,
      pin: undefined
    };
    const existing = readOfflineAuthProfiles(host, storage).filter(
      (e) => e.user.id !== sanitizedUser.id
    );
    existing.unshift({
      user: sanitizedUser,
      verifierHash,
      updatedAt: new Date().toISOString()
    });
    // Simpan maks 10 akun asli terakhir per subdomain/host
    storage.setItem(getStorageKey(host), JSON.stringify(existing.slice(0, 10)));
  } catch {
    // Abaikan error penyimpanan lokal
  }
}

export async function verifyOfflineCredential(
  host: string,
  identifier: string,
  secret: string,
  storage: Storage | null | undefined = typeof localStorage !== "undefined" ? localStorage : null
): Promise<ActiveUser | null> {
  const idLower = String(identifier || "").trim().toLowerCase();
  const trimmedSecret = String(secret || "").trim();
  if (!idLower || !trimmedSecret) return null;

  const profiles = readOfflineAuthProfiles(host, storage);
  const candidate = profiles.find(
    (entry) =>
      entry.user.username?.toLowerCase() === idLower ||
      entry.user.email?.toLowerCase() === idLower
  );
  if (!candidate) return null;

  const computed = await computeCredentialVerifier(host, trimmedSecret);
  if (computed !== candidate.verifierHash) return null;

  return candidate.user;
}

export async function verifyOfflineSecretForUserId(
  host: string,
  userId: string,
  secret: string,
  storage: Storage | null | undefined = typeof localStorage !== "undefined" ? localStorage : null
): Promise<boolean> {
  const cleanId = String(userId || "").trim();
  const trimmedSecret = String(secret || "").trim();
  if (!cleanId || !trimmedSecret) return false;

  const candidate = readOfflineAuthProfiles(host, storage).find(
    (entry) => entry.user.id === cleanId
  );
  if (!candidate) return false;

  const computed = await computeCredentialVerifier(host, trimmedSecret);
  return computed === candidate.verifierHash;
}
