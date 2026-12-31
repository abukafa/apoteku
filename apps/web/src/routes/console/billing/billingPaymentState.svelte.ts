import { DEFAULT_ENABLED_PAYMENT_CHANNELS, type ManualBankAccount, type PaymentInstructions } from "@apoteku/core";

export interface BillingCheckoutModalState {
  open: boolean;
  invoiceId: string;
  invoiceNo: string;
  baseAmount: number;
  discountAmount: number;
  prorationCredit: number;
  voucherCode: string | null;
  amount: number;
  merchantName: string;
  paymentChannel: string;
  paymentInstructions: PaymentInstructions | null;
  enabledPaymentChannels: string[];
  manualBankAccounts: ManualBankAccount[];
  dynamicQris: string | null;
  qrImageUrl: string | null;
  qrExpiresAt: string | null;
  gatewayProvider: string;
  gatewayMode: string;
  gatewayWarning: string | null;
  qrisConfigured: boolean;
  canConfirm: boolean;
}

export function createInitialCheckoutModalState(): BillingCheckoutModalState {
  return {
    open: false,
    invoiceId: "",
    invoiceNo: "",
    baseAmount: 0,
    discountAmount: 0,
    prorationCredit: 0,
    voucherCode: null,
    amount: 0,
    merchantName: "APOTEKU INDONESIA",
    paymentChannel: "QRIS",
    paymentInstructions: null,
    enabledPaymentChannels: [...DEFAULT_ENABLED_PAYMENT_CHANNELS],
    manualBankAccounts: [],
    dynamicQris: null,
    qrImageUrl: null,
    qrExpiresAt: null,
    gatewayProvider: "NONE",
    gatewayMode: "UNCONFIGURED",
    gatewayWarning: null,
    qrisConfigured: false,
    canConfirm: false
  };
}

export function applyPaymentDataToModal(
  prev: BillingCheckoutModalState,
  data: any,
  opts?: {
    invoiceId?: string;
    baseAmount?: number;
    discountAmount?: number;
    prorationCredit?: number;
    voucherCode?: string | null;
    amount?: number;
    canConfirm?: boolean;
    open?: boolean;
    fallbackMerchant?: string;
  }
): BillingCheckoutModalState {
  const inv = data?.invoice;
  return {
    ...prev,
    open: opts?.open ?? true,
    invoiceId: opts?.invoiceId ?? prev.invoiceId,
    invoiceNo: data.invoiceNo || inv?.invoiceNo || prev.invoiceNo,
    baseAmount: Number(data.baseAmount ?? inv?.baseAmount ?? opts?.baseAmount ?? prev.baseAmount),
    discountAmount: Number(data.discountAmount ?? inv?.discountAmount ?? opts?.discountAmount ?? prev.discountAmount),
    prorationCredit: Number(data.prorationCredit ?? inv?.prorationCredit ?? opts?.prorationCredit ?? prev.prorationCredit),
    voucherCode: (data.voucherCode ?? inv?.voucherCode ?? opts?.voucherCode ?? prev.voucherCode) || null,
    amount: Number(data.amount ?? inv?.amount ?? opts?.amount ?? prev.amount),
    merchantName: data.merchantName || opts?.fallbackMerchant || prev.merchantName,
    paymentChannel: data.paymentChannel || data.paymentInstructions?.channel || "QRIS",
    paymentInstructions: data.paymentInstructions || null,
    enabledPaymentChannels: Array.isArray(data.enabledPaymentChannels)
      ? data.enabledPaymentChannels
      : prev.enabledPaymentChannels,
    manualBankAccounts: Array.isArray(data.manualBankAccounts)
      ? data.manualBankAccounts
      : prev.manualBankAccounts,
    dynamicQris: data.dynamicQris ?? null,
    qrImageUrl: data.qrImageUrl || null,
    qrExpiresAt: data.qrExpiresAt || null,
    gatewayProvider: data.gatewayProvider || "NONE",
    gatewayMode: data.gatewayMode || "UNCONFIGURED",
    gatewayWarning: data.gatewayWarning || null,
    qrisConfigured: Boolean(data.qrisConfigured),
    canConfirm: opts?.canConfirm ?? prev.canConfirm
  };
}
