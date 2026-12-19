const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isUuidString(value?: string | null): value is string {
  return typeof value === "string" && UUID_RE.test(value.trim());
}

/**
 * Menetapkan peran pendaftaran publik secara ketat (fail-closed):
 * pendaftar pertama tenant ditetapkan sebagai OWNER, pendaftar berikutnya selalu GUEST
 * terlepas dari nilai role yang dikirim client.
 */
export function sanitizeSelfRegisterRole(isFirstUser: boolean): "OWNER" | "GUEST" {
  return isFirstUser ? "OWNER" : "GUEST";
}

export interface TenantOperationalAccessResult {
  allowed: boolean;
  code?: "TENANT_INACTIVE" | "TENANT_SUSPENDED";
  message?: string;
}

/**
 * Evaluasi apakah tenant diperbolehkan mengakses endpoint API.
 * Saat status langganan SUSPENDED, akses portal /console/* tetap dibuka untuk OWNER agar
 * dapat melihat tagihan & menyelesaikan pembayaran QRIS, sedangkan seluruh API operasional diblokir.
 */
export function evaluateTenantOperationalAccess(input: {
  isTenantActive: boolean;
  subscriptionStatus?: string | null;
  normPath: string;
}): TenantOperationalAccessResult {
  const path = String(input.normPath || "");
  const isConsolePath = path === "/console" || path.startsWith("/console/");

  if (!input.isTenantActive) {
    return {
      allowed: false,
      code: "TENANT_INACTIVE",
      message: "Akun apotek Anda sedang dinonaktifkan. Hubungi administrator platform apoteku.id."
    };
  }

  const subStatus = String(input.subscriptionStatus || "ACTIVE").trim().toUpperCase();
  if (subStatus === "SUSPENDED" && !isConsolePath) {
    return {
      allowed: false,
      code: "TENANT_SUSPENDED",
      message:
        "Langganan apotek sedang ditangguhkan (SUSPENDED). Akses operasional dibekukan — silakan masuk ke Console untuk menyelesaikan pembayaran."
    };
  }

  return { allowed: true };
}
