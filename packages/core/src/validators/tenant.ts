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
  code?: "TENANT_INACTIVE" | "TENANT_SUSPENDED" | "TENANT_TRIAL_EXPIRED" | "TENANT_PAYMENT_REQUIRED";
  message?: string;
}

/**
 * Evaluasi apakah tenant diperbolehkan mengakses endpoint API.
 * Saat status langganan SUSPENDED, PENDING_PAYMENT, atau TRIAL telah habis (>3 hari),
 * akses portal /console/* tetap dibuka untuk OWNER agar dapat memilih paket & bayar QRIS,
 * sedangkan seluruh API operasional /store/* diblokir secara real-time.
 */
export function evaluateTenantOperationalAccess(input: {
  isTenantActive: boolean;
  subscriptionStatus?: string | null;
  trialEndsAt?: string | Date | null;
  currentPeriodEnd?: string | Date | null;
  now?: Date;
  normPath: string;
}): TenantOperationalAccessResult {
  const path = String(input.normPath || "");
  const isConsolePath = path === "/console" || path.startsWith("/console/") || path.startsWith("/auth/");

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
        "Langganan apotek sedang ditangguhkan (SUSPENDED). Akses operasional dibekukan — silakan masuk ke Billing Console untuk menyelesaikan pembayaran."
    };
  }

  if (subStatus === "PENDING_PAYMENT" && !isConsolePath) {
    return {
      allowed: false,
      code: "TENANT_PAYMENT_REQUIRED",
      message:
        "Akun apotek Anda menunggu pembayaran paket perdana. Silakan selesaikan pembayaran QRIS di Billing Console untuk membuka akses toko."
    };
  }

  if (subStatus === "TRIAL" && !isConsolePath) {
    const expirySource = input.trialEndsAt ?? input.currentPeriodEnd;
    if (expirySource) {
      const expiryMs = new Date(expirySource).getTime();
      const nowMs = (input.now || new Date()).getTime();
      if (Number.isFinite(expiryMs) && nowMs > expiryMs) {
        return {
          allowed: false,
          code: "TENANT_TRIAL_EXPIRED",
          message:
            "Masa uji coba gratis 3 hari telah berakhir. Silakan pilih paket & selesaikan pembayaran di Billing Console untuk membuka kembali akses toko."
        };
      }
    }
  }

  return { allowed: true };
}
