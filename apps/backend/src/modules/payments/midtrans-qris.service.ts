import {
  buildMidtransChargePayload,
  detectMidtransEnvironment,
  extractMidtransPaymentInstructions,
  getPaymentChannelMeta,
  mapMidtransQrisStatus,
  normalizeMidtransGrossAmount,
  verifyMidtransWebhookSignature,
  type MidtransEnvironmentInfo,
  type NormalizedQrisPaymentStatus,
  type PaymentChannelCode,
  type PaymentInstructions
} from "@apoteku/core";

export interface MidtransDirectChargeRequest {
  channel: PaymentChannelCode;
  orderId: string;
  grossAmount: number;
  callbackUrl?: string;
  expiresInMinutes?: number;
  itemName?: string;
  itemDetails?: Array<{
    id: string;
    name: string;
    price: number;
    quantity: number;
  }>;
  customerDetails?: {
    first_name?: string;
    email?: string;
    phone?: string;
  };
}

export interface MidtransQrisChargeRequest {
  orderId: string;
  grossAmount: number;
  acquirer?: "gopay" | "airpay shopee";
  callbackUrl?: string;
  expiresInMinutes?: number;
  itemDetails?: Array<{
    id: string;
    name: string;
    price: number;
    quantity: number;
  }>;
  customerDetails?: {
    first_name?: string;
    email?: string;
    phone?: string;
  };
}

export interface MidtransQrisChargeResult {
  provider: "MIDTRANS";
  mode: MidtransEnvironmentInfo["mode"];
  orderId: string;
  transactionId: string | null;
  grossAmount: number;
  qrString: string | null;
  qrImageUrl: string | null;
  transactionStatus: string;
  normalizedStatus: NormalizedQrisPaymentStatus;
  expiresAt: Date;
}

export interface MidtransQrisStatusResult {
  provider: "MIDTRANS";
  mode: MidtransEnvironmentInfo["mode"];
  orderId: string;
  transactionId: string | null;
  statusCode: string;
  grossAmount: string | null;
  paymentType: string | null;
  transactionStatus: string;
  fraudStatus: string | null;
  normalizedStatus: NormalizedQrisPaymentStatus;
  settlementTime: string | null;
  notFound: boolean;
}

export function getMidtransGatewayStatus(): MidtransEnvironmentInfo & {
  sandboxNotes: string | null;
} {
  const serverKey = process.env.MIDTRANS_SERVER_KEY;
  const info = detectMidtransEnvironment(serverKey, process.env.MIDTRANS_IS_PRODUCTION);
  let sandboxNotes: string | null = null;
  if (info.configured && info.mode === "SANDBOX") {
    const sigKey = String(process.env.MIDTRANS_SIGNATURE_SECRET_KEY || "").trim();
    const clientKey = String(process.env.MIDTRANS_CLIENT_KEY || "").trim();
    if (sigKey && !sigKey.startsWith("SB-")) {
      sandboxNotes =
        "MIDTRANS_SERVER_KEY (SB-Mid-server-...) dipakai untuk API Sandbox & verifikasi webhook SHA-512; key non-SB lain diabaikan pada mode Sandbox.";
    } else if (clientKey && !clientKey.startsWith("SB-")) {
      sandboxNotes = "Core API QRIS aktif menggunakan MIDTRANS_SERVER_KEY Sandbox.";
    }
  }
  return { ...info, sandboxNotes };
}

export function buildMidtransBasicAuthHeader(serverKey: string): string {
  const encoded = Buffer.from(`${serverKey.trim()}:`).toString("base64");
  return `Basic ${encoded}`;
}

export function parseMidtransExpiryTime(expiryTime?: string | null, fallbackMinutes = 15): Date {
  const raw = String(expiryTime || "").trim();
  if (raw) {
    // Midtrans biasanya mengembalikan format "YYYY-MM-DD HH:mm:ss" (WIB +07:00) atau ISO string
    const normalized = raw.includes("T") ? raw : `${raw.replace(" ", "T")}+07:00`;
    const parsed = new Date(normalized);
    if (!Number.isNaN(parsed.getTime())) {
      return parsed;
    }
  }
  return new Date(Date.now() + fallbackMinutes * 60_000);
}

export async function createMidtransDirectCharge(
  req: MidtransDirectChargeRequest,
  fetcher: typeof fetch = fetch
): Promise<PaymentInstructions> {
  const serverKey = String(process.env.MIDTRANS_SERVER_KEY || "").trim();
  const env = detectMidtransEnvironment(serverKey, process.env.MIDTRANS_IS_PRODUCTION);
  if (!env.configured) {
    throw new Error("MIDTRANS_SERVER_KEY_NOT_CONFIGURED");
  }

  const meta = getPaymentChannelMeta(req.channel);
  const grossAmount = normalizeMidtransGrossAmount(req.grossAmount);
  const defaultMinutes = meta.category === "VIRTUAL_ACCOUNT" ? 24 * 60 : 15;
  const expiresInMinutes = Math.max(5, Math.min(60 * 24 * 7, Number(req.expiresInMinutes ?? defaultMinutes)));

  const payload = buildMidtransChargePayload({
    channel: meta.code,
    orderId: req.orderId,
    grossAmount,
    expiresInMinutes,
    callbackUrl: req.callbackUrl,
    itemName: req.itemName,
    itemDetails: req.itemDetails,
    customerDetails: req.customerDetails
  });

  const headers: Record<string, string> = {
    Accept: "application/json",
    "Content-Type": "application/json",
    Authorization: buildMidtransBasicAuthHeader(serverKey)
  };
  if (req.callbackUrl) {
    headers["X-Override-Notification"] = req.callbackUrl;
  }

  const res = await fetcher(`${env.baseUrl}/charge`, {
    method: "POST",
    headers,
    body: JSON.stringify(payload)
  });

  const data = (await res.json().catch(() => ({}))) as Record<string, any>;
  const statusCode = String(data.status_code ?? res.status);
  if (!res.ok || !["200", "201", "202"].includes(statusCode)) {
    const msg = data.status_message || data.error_messages?.join?.(", ") || `HTTP ${res.status}`;
    throw new Error(`MIDTRANS_CHARGE_FAILED:${statusCode}:${msg}`);
  }

  const expiresAt = parseMidtransExpiryTime(data.expiry_time, expiresInMinutes);
  return extractMidtransPaymentInstructions(
    meta.code,
    env.mode,
    data,
    req.orderId,
    grossAmount,
    expiresAt.toISOString()
  );
}

export async function createMidtransQrisCharge(
  req: MidtransQrisChargeRequest,
  fetcher: typeof fetch = fetch
): Promise<MidtransQrisChargeResult> {
  const instructions = await createMidtransDirectCharge(
    {
      channel: "QRIS",
      orderId: req.orderId,
      grossAmount: req.grossAmount,
      callbackUrl: req.callbackUrl,
      expiresInMinutes: req.expiresInMinutes ?? 15,
      itemDetails: req.itemDetails,
      customerDetails: req.customerDetails
    },
    fetcher
  );

  return {
    provider: "MIDTRANS",
    mode: instructions.mode,
    orderId: instructions.orderId,
    transactionId: instructions.transactionId || null,
    grossAmount: instructions.grossAmount,
    qrString: instructions.qrString || null,
    qrImageUrl: instructions.qrImageUrl || null,
    transactionStatus: instructions.transactionStatus || "pending",
    normalizedStatus: instructions.normalizedStatus || "PENDING",
    expiresAt: instructions.expiresAt ? new Date(instructions.expiresAt) : new Date(Date.now() + 15 * 60_000)
  };
}

export async function fetchMidtransTransactionStatus(
  orderId: string,
  fetcher: typeof fetch = fetch
): Promise<MidtransQrisStatusResult> {
  const serverKey = String(process.env.MIDTRANS_SERVER_KEY || "").trim();
  const env = detectMidtransEnvironment(serverKey, process.env.MIDTRANS_IS_PRODUCTION);
  if (!env.configured) {
    throw new Error("MIDTRANS_SERVER_KEY_NOT_CONFIGURED");
  }

  const res = await fetcher(`${env.baseUrl}/${encodeURIComponent(orderId)}/status`, {
    method: "GET",
    headers: {
      Accept: "application/json",
      Authorization: buildMidtransBasicAuthHeader(serverKey)
    }
  });

  const data = (await res.json().catch(() => ({}))) as Record<string, any>;
  const statusCode = String(data.status_code ?? res.status);

  if (res.status === 404 || statusCode === "404") {
    return {
      provider: "MIDTRANS",
      mode: env.mode,
      orderId,
      transactionId: null,
      statusCode: "404",
      grossAmount: null,
      paymentType: null,
      transactionStatus: "not_found",
      fraudStatus: null,
      normalizedStatus: "PENDING",
      settlementTime: null,
      notFound: true
    };
  }

  if (!res.ok && !["200", "201", "202", "407"].includes(statusCode)) {
    const msg = data.status_message || `HTTP ${res.status}`;
    throw new Error(`MIDTRANS_STATUS_FAILED:${statusCode}:${msg}`);
  }

  const transactionStatus = String(data.transaction_status || "pending");
  const fraudStatus = data.fraud_status ? String(data.fraud_status) : null;

  return {
    provider: "MIDTRANS",
    mode: env.mode,
    orderId: String(data.order_id || orderId),
    transactionId: data.transaction_id ? String(data.transaction_id) : null,
    statusCode,
    grossAmount: data.gross_amount ? String(data.gross_amount) : null,
    paymentType: data.payment_type ? String(data.payment_type) : null,
    transactionStatus,
    fraudStatus,
    normalizedStatus: mapMidtransQrisStatus(transactionStatus, fraudStatus),
    settlementTime: data.settlement_time ? String(data.settlement_time) : null,
    notFound: false
  };
}

export async function verifyMidtransNotificationPayload(payload: Record<string, unknown>): Promise<boolean> {
  const serverKey = String(process.env.MIDTRANS_SERVER_KEY || "").trim();
  return verifyMidtransWebhookSignature(
    {
      order_id: payload.order_id,
      status_code: payload.status_code,
      gross_amount: payload.gross_amount,
      signature_key: payload.signature_key
    },
    serverKey
  );
}

export interface PosQrisSession {
  orderId: string;
  tenantId: string;
  branchId: string;
  channel?: PaymentChannelCode;
  amount: number;
  provider: "MIDTRANS" | "SIMULATION";
  mode: MidtransEnvironmentInfo["mode"];
  transactionId: string | null;
  qrString: string | null;
  qrImageUrl: string | null;
  deeplinkUrl?: string | null;
  bankName?: string | null;
  vaNumber?: string | null;
  billerCode?: string | null;
  billKey?: string | null;
  instructions?: PaymentInstructions | null;
  transactionStatus: string;
  normalizedStatus: NormalizedQrisPaymentStatus;
  expiresAt: string;
  paidAt: string | null;
  createdAt: string;
}

const MAX_POS_QRIS_SESSIONS = 500;
const posQrisSessionMap = new Map<string, PosQrisSession>();

export function savePosQrisSession(session: PosQrisSession): void {
  if (posQrisSessionMap.size >= MAX_POS_QRIS_SESSIONS) {
    const oldestKey = posQrisSessionMap.keys().next().value;
    if (oldestKey) posQrisSessionMap.delete(oldestKey);
  }
  posQrisSessionMap.set(session.orderId, session);
}

export function getPosQrisSession(orderId: string): PosQrisSession | null {
  return posQrisSessionMap.get(orderId) || null;
}

export function updatePosQrisSessionStatus(
  orderId: string,
  normalizedStatus: NormalizedQrisPaymentStatus,
  transactionStatus: string,
  transactionId?: string | null
): PosQrisSession | null {
  const existing = posQrisSessionMap.get(orderId);
  if (!existing) return null;
  const updated: PosQrisSession = {
    ...existing,
    normalizedStatus,
    transactionStatus,
    ...(transactionId ? { transactionId } : {}),
    ...(normalizedStatus === "PAID" && !existing.paidAt ? { paidAt: new Date().toISOString() } : {})
  };
  posQrisSessionMap.set(orderId, updated);
  return updated;
}
