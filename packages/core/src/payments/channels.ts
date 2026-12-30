import { mapMidtransQrisStatus, normalizeMidtransGrossAmount, type MidtransMode, type NormalizedQrisPaymentStatus } from "../formatters/midtrans.js";

export type PaymentChannelCategory = "QRIS" | "VIRTUAL_ACCOUNT" | "EWALLET" | "MANUAL_BANK";

export type PaymentChannelCode =
  | "QRIS"
  | "VA_BCA"
  | "VA_BSI"
  | "VA_BNI"
  | "VA_BRI"
  | "VA_MANDIRI"
  | "VA_PERMATA"
  | "VA_CIMB"
  | "GOPAY"
  | "SHOPEEPAY"
  | "MANUAL_TRANSFER";

export interface PaymentChannelMeta {
  code: PaymentChannelCode;
  label: string;
  shortLabel: string;
  category: PaymentChannelCategory;
  gateway: "MIDTRANS" | "MANUAL";
  midtransPaymentType?: "qris" | "bank_transfer" | "echannel" | "permata" | "gopay" | "shopeepay";
  midtransBank?: "bca" | "bsi" | "bni" | "bri" | "cimb";
  supportsBilling: boolean;
  supportsPos: boolean;
  orderSuffix: string;
  productionNote?: string;
}

export interface ManualBankAccount {
  bankName: string;
  accountNumber: string;
  accountHolder: string;
  isActive?: boolean;
}

export interface PaymentInstructions {
  channel: PaymentChannelCode;
  provider: "MIDTRANS" | "EMVCO" | "MANUAL" | "SIMULATION";
  mode: MidtransMode;
  orderId: string;
  transactionId?: string | null;
  grossAmount: number;
  transactionStatus?: string;
  normalizedStatus?: NormalizedQrisPaymentStatus;
  expiresAt?: string | null;
  bankName?: string | null;
  vaNumber?: string | null;
  billerCode?: string | null;
  billKey?: string | null;
  qrString?: string | null;
  qrImageUrl?: string | null;
  deeplinkUrl?: string | null;
  manualAccounts?: ManualBankAccount[];
  warning?: string | null;
}

export const PAYMENT_CHANNEL_CATALOG: readonly PaymentChannelMeta[] = [
  {
    code: "QRIS",
    label: "QRIS Dinamis (Semua E-Wallet & m-Banking)",
    shortLabel: "QRIS",
    category: "QRIS",
    gateway: "MIDTRANS",
    midtransPaymentType: "qris",
    supportsBilling: true,
    supportsPos: true,
    orderSuffix: "QR"
  },
  {
    code: "VA_BCA",
    label: "BCA Virtual Account",
    shortLabel: "BCA VA",
    category: "VIRTUAL_ACCOUNT",
    gateway: "MIDTRANS",
    midtransPaymentType: "bank_transfer",
    midtransBank: "bca",
    supportsBilling: true,
    supportsPos: true,
    orderSuffix: "BCA",
    productionNote: "Aktifkan channel BCA VA di dashboard Midtrans Production."
  },
  {
    code: "VA_BSI",
    label: "BSI Virtual Account",
    shortLabel: "BSI VA",
    category: "VIRTUAL_ACCOUNT",
    gateway: "MIDTRANS",
    midtransPaymentType: "bank_transfer",
    midtransBank: "bsi",
    supportsBilling: true,
    supportsPos: true,
    orderSuffix: "BSI",
    productionNote: "Aktifkan channel BSI VA di dashboard Midtrans Production."
  },
  {
    code: "VA_BNI",
    label: "BNI Virtual Account",
    shortLabel: "BNI VA",
    category: "VIRTUAL_ACCOUNT",
    gateway: "MIDTRANS",
    midtransPaymentType: "bank_transfer",
    midtransBank: "bni",
    supportsBilling: true,
    supportsPos: true,
    orderSuffix: "BNI"
  },
  {
    code: "VA_BRI",
    label: "BRI Virtual Account",
    shortLabel: "BRI VA",
    category: "VIRTUAL_ACCOUNT",
    gateway: "MIDTRANS",
    midtransPaymentType: "bank_transfer",
    midtransBank: "bri",
    supportsBilling: true,
    supportsPos: true,
    orderSuffix: "BRI"
  },
  {
    code: "VA_MANDIRI",
    label: "Mandiri Bill Payment",
    shortLabel: "Mandiri",
    category: "VIRTUAL_ACCOUNT",
    gateway: "MIDTRANS",
    midtransPaymentType: "echannel",
    supportsBilling: true,
    supportsPos: true,
    orderSuffix: "MDR"
  },
  {
    code: "VA_PERMATA",
    label: "Permata Virtual Account",
    shortLabel: "Permata",
    category: "VIRTUAL_ACCOUNT",
    gateway: "MIDTRANS",
    midtransPaymentType: "permata",
    supportsBilling: true,
    supportsPos: true,
    orderSuffix: "PRM"
  },
  {
    code: "VA_CIMB",
    label: "CIMB Niaga Virtual Account",
    shortLabel: "CIMB",
    category: "VIRTUAL_ACCOUNT",
    gateway: "MIDTRANS",
    midtransPaymentType: "bank_transfer",
    midtransBank: "cimb",
    supportsBilling: true,
    supportsPos: true,
    orderSuffix: "CMB"
  },
  {
    code: "GOPAY",
    label: "GoPay (QR / Deeplink Langsung)",
    shortLabel: "GoPay",
    category: "EWALLET",
    gateway: "MIDTRANS",
    midtransPaymentType: "gopay",
    supportsBilling: true,
    supportsPos: true,
    orderSuffix: "GPY"
  },
  {
    code: "SHOPEEPAY",
    label: "ShopeePay (QR / Deeplink Langsung)",
    shortLabel: "ShopeePay",
    category: "EWALLET",
    gateway: "MIDTRANS",
    midtransPaymentType: "shopeepay",
    supportsBilling: true,
    supportsPos: true,
    orderSuffix: "SPY"
  },
  {
    code: "MANUAL_TRANSFER",
    label: "Transfer Bank Manual (Rekening BCA / BSI)",
    shortLabel: "Transfer Manual",
    category: "MANUAL_BANK",
    gateway: "MANUAL",
    supportsBilling: true,
    supportsPos: false,
    orderSuffix: "MNL"
  }
] as const;

export const DEFAULT_ENABLED_PAYMENT_CHANNELS: PaymentChannelCode[] = PAYMENT_CHANNEL_CATALOG.map((c) => c.code);

export function getPaymentChannelMeta(code?: string | null): PaymentChannelMeta {
  const normalized = String(code || "QRIS").trim().toUpperCase() as PaymentChannelCode;
  const found = PAYMENT_CHANNEL_CATALOG.find((c) => c.code === normalized);
  if (!found) {
    throw new Error(`Channel pembayaran tidak dikenal: ${code}`);
  }
  return found;
}

export function normalizeEnabledPaymentChannels(raw?: unknown): PaymentChannelCode[] {
  if (!Array.isArray(raw) || raw.length === 0) {
    return [...DEFAULT_ENABLED_PAYMENT_CHANNELS];
  }
  const validCodes = new Set<string>(PAYMENT_CHANNEL_CATALOG.map((c) => c.code));
  const filtered = raw
    .map((item) => String(item || "").trim().toUpperCase())
    .filter((code): code is PaymentChannelCode => validCodes.has(code));
  return filtered.length > 0 ? Array.from(new Set(filtered)) : [...DEFAULT_ENABLED_PAYMENT_CHANNELS];
}

export interface MidtransChargePayloadInput {
  channel: PaymentChannelCode;
  orderId: string;
  grossAmount: number;
  expiresInMinutes?: number;
  callbackUrl?: string;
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

export function buildMidtransChargePayload(input: MidtransChargePayloadInput): Record<string, unknown> {
  const meta = getPaymentChannelMeta(input.channel);
  if (meta.gateway !== "MIDTRANS" || !meta.midtransPaymentType) {
    throw new Error(`Channel ${meta.code} tidak menggunakan Midtrans Core API.`);
  }

  const grossAmount = normalizeMidtransGrossAmount(input.grossAmount);
  const expiresInMinutes = Math.max(5, Math.min(60 * 24 * 7, Number(input.expiresInMinutes ?? 60)));

  const payload: Record<string, unknown> = {
    payment_type: meta.midtransPaymentType,
    transaction_details: {
      order_id: input.orderId,
      gross_amount: grossAmount
    },
    custom_expiry: {
      expiry_duration: expiresInMinutes,
      unit: "minute"
    }
  };

  if (meta.midtransPaymentType === "qris") {
    payload.qris = { acquirer: "gopay" };
  } else if (meta.midtransPaymentType === "bank_transfer" && meta.midtransBank) {
    payload.bank_transfer = { bank: meta.midtransBank };
  } else if (meta.midtransPaymentType === "echannel") {
    payload.echannel = {
      bill_info1: "Pembayaran",
      bill_info2: (input.itemName || "Tagihan Apoteku").slice(0, 30)
    };
  } else if (meta.midtransPaymentType === "gopay") {
    payload.gopay = {
      enable_callback: Boolean(input.callbackUrl),
      ...(input.callbackUrl ? { callback_url: input.callbackUrl } : {})
    };
  } else if (meta.midtransPaymentType === "shopeepay" && input.callbackUrl) {
    payload.shopeepay = {
      callback_url: input.callbackUrl
    };
  }

  if (input.itemDetails?.length) {
    payload.item_details = input.itemDetails.map((item) => ({
      id: item.id.slice(0, 50),
      name: item.name.slice(0, 50),
      price: Math.round(Number(item.price)),
      quantity: Math.max(1, Math.round(Number(item.quantity)))
    }));
  }
  if (input.customerDetails) {
    payload.customer_details = input.customerDetails;
  }

  return payload;
}

export function extractMidtransPaymentInstructions(
  channel: PaymentChannelCode,
  mode: MidtransMode,
  rawData: Record<string, any>,
  fallbackOrderId: string,
  fallbackGrossAmount: number,
  expiresAtIso: string
): PaymentInstructions {
  const meta = getPaymentChannelMeta(channel);
  const actions = Array.isArray(rawData.actions) ? rawData.actions : [];

  const qrAction =
    actions.find((a: any) => a?.name === "generate-qr-code") ||
    actions.find((a: any) => a?.name === "generate-qr-code-v2") ||
    null;
  const deeplinkAction = actions.find((a: any) => a?.name === "deeplink-redirect") || null;

  const vaList = Array.isArray(rawData.va_numbers) ? rawData.va_numbers : [];
  const firstVa = vaList[0] || null;
  const vaNumber =
    firstVa?.va_number ||
    rawData.permata_va_number ||
    rawData.va_number ||
    null;

  const transactionStatus = String(rawData.transaction_status || "pending");
  return {
    channel: meta.code,
    provider: "MIDTRANS",
    mode,
    orderId: String(rawData.order_id || fallbackOrderId),
    transactionId: rawData.transaction_id ? String(rawData.transaction_id) : null,
    grossAmount: fallbackGrossAmount,
    transactionStatus,
    normalizedStatus: mapMidtransQrisStatus(transactionStatus, rawData.fraud_status),
    expiresAt: expiresAtIso,
    bankName: firstVa?.bank ? String(firstVa.bank).toUpperCase() : meta.midtransBank?.toUpperCase() || (meta.code === "VA_PERMATA" ? "PERMATA" : meta.code === "VA_MANDIRI" ? "MANDIRI" : null),
    vaNumber: vaNumber ? String(vaNumber) : null,
    billerCode: rawData.biller_code ? String(rawData.biller_code) : null,
    billKey: rawData.bill_key ? String(rawData.bill_key) : null,
    qrString: rawData.qr_string ? String(rawData.qr_string) : null,
    qrImageUrl: qrAction?.url ? String(qrAction.url) : null,
    deeplinkUrl: deeplinkAction?.url ? String(deeplinkAction.url) : null
  };
}
