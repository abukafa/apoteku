export type MidtransMode = "SANDBOX" | "PRODUCTION" | "UNCONFIGURED";
export type NormalizedQrisPaymentStatus = "PENDING" | "PAID" | "EXPIRED" | "FAILED";

export interface MidtransEnvironmentInfo {
  configured: boolean;
  mode: MidtransMode;
  baseUrl: string;
  keyPrefix: string | null;
}

const MIDTRANS_SANDBOX_BASE_URL = "https://api.sandbox.midtrans.com/v2";
const MIDTRANS_PRODUCTION_BASE_URL = "https://api.midtrans.com/v2";

/**
 * Deteksi mode Midtrans (Sandbox vs Production) secara aman dari prefix Server Key.
 * Key diawali `SB-` selalu diarahkan ke Sandbox agar tidak pernah salah endpoint.
 */
export function detectMidtransEnvironment(
  serverKey?: string | null,
  isProductionFlag?: string | boolean | null
): MidtransEnvironmentInfo {
  const key = String(serverKey || "").trim();
  if (!key) {
    return {
      configured: false,
      mode: "UNCONFIGURED",
      baseUrl: MIDTRANS_SANDBOX_BASE_URL,
      keyPrefix: null
    };
  }

  const forceSandbox =
    key.startsWith("SB-") ||
    (typeof isProductionFlag === "boolean"
      ? !isProductionFlag
      : typeof isProductionFlag === "string" && isProductionFlag.trim().toLowerCase() === "false");

  const mode: MidtransMode = forceSandbox ? "SANDBOX" : "PRODUCTION";
  return {
    configured: true,
    mode,
    baseUrl: mode === "PRODUCTION" ? MIDTRANS_PRODUCTION_BASE_URL : MIDTRANS_SANDBOX_BASE_URL,
    keyPrefix: key.length > 14 ? `${key.slice(0, 14)}...` : `${key.slice(0, 6)}...`
  };
}

/**
 * Format nominal tagihan IDR ke bilangan bulat positif sesuai kontrak Midtrans Core API QRIS.
 */
export function normalizeMidtransGrossAmount(amount: number | string): number {
  const num = Number(amount);
  if (!Number.isFinite(num) || num <= 0) {
    throw new Error("Nominal pembayaran QRIS harus lebih dari 0.");
  }
  return Math.round(num);
}

/**
 * Bangun string input signature webhook Midtrans: order_id + status_code + gross_amount + ServerKey.
 */
export function buildMidtransSignatureInput(
  orderId: string,
  statusCode: string | number,
  grossAmount: string | number,
  serverKey: string
): string {
  return `${String(orderId)}${String(statusCode)}${String(grossAmount)}${String(serverKey)}`;
}

/**
 * Hitung hash SHA-512 lowercase hex untuk validasi `signature_key` webhook Midtrans.
 */
export async function computeMidtransSignature(
  orderId: string,
  statusCode: string | number,
  grossAmount: string | number,
  serverKey: string
): Promise<string> {
  const raw = buildMidtransSignatureInput(orderId, statusCode, grossAmount, serverKey);
  const encoded = new TextEncoder().encode(raw);
  const digest = await crypto.subtle.digest("SHA-512", encoded);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

/**
 * Perbandingan string hex constant-time agar tahan timing attack.
 */
export function timingSafeHexEquals(a: string, b: string): boolean {
  const left = a.trim().toLowerCase();
  const right = b.trim().toLowerCase();
  if (left.length === 0 || left.length !== right.length) {
    return false;
  }
  let diff = 0;
  for (let i = 0; i < left.length; i += 1) {
    diff |= left.charCodeAt(i) ^ right.charCodeAt(i);
  }
  return diff === 0;
}

/**
 * Verifikasi keaslian payload notifikasi webhook Midtrans menggunakan `MIDTRANS_SERVER_KEY`.
 */
export async function verifyMidtransWebhookSignature(
  payload: {
    order_id?: unknown;
    status_code?: unknown;
    gross_amount?: unknown;
    signature_key?: unknown;
  },
  serverKey?: string | null
): Promise<boolean> {
  const key = String(serverKey || "").trim();
  const orderId = String(payload?.order_id ?? "").trim();
  const statusCode = String(payload?.status_code ?? "").trim();
  const grossAmount = String(payload?.gross_amount ?? "").trim();
  const signatureKey = String(payload?.signature_key ?? "").trim();

  if (!key || !orderId || !statusCode || !grossAmount || !signatureKey) {
    return false;
  }

  const expected = await computeMidtransSignature(orderId, statusCode, grossAmount, key);
  return timingSafeHexEquals(expected, signatureKey);
}

/**
 * Pemetaan status transaksi Midtrans QRIS ke status internal Apoteku.
 */
export function mapMidtransQrisStatus(
  transactionStatus?: string | null,
  fraudStatus?: string | null
): NormalizedQrisPaymentStatus {
  const tx = String(transactionStatus ?? "").trim().toLowerCase();
  const fraud = String(fraudStatus ?? "").trim().toLowerCase();

  if (tx === "settlement") {
    return "PAID";
  }
  if (tx === "capture") {
    return fraud === "challenge" || fraud === "deny" ? "FAILED" : "PAID";
  }
  if (tx === "expire") {
    return "EXPIRED";
  }
  if (tx === "cancel" || tx === "deny" || tx === "failure") {
    return "FAILED";
  }
  return "PENDING";
}
