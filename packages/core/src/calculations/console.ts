export type SubscriptionCycle = "LIFETIME" | "MONTHLY" | "ANNUAL" | "TRIAL";
export type SubscriptionPricingModel = "FLAT" | "PER_BRANCH";
export type SubscriptionDiscountType = "NONE" | "PERCENT" | "FIXED";
export type SubscriptionStatus =
  | "ACTIVE"
  | "TRIAL"
  | "VERIFICATION_PENDING"
  | "PAST_DUE"
  | "SUSPENDED";

export interface SubscriptionDiscountInput {
  discountType?: string | null;
  discountValue?: number | string | null;
  voucherCode?: string | null;
  discountNotes?: string | null;
}

export interface NormalizedSubscriptionDiscount {
  discountType: SubscriptionDiscountType;
  discountValue: number;
  voucherCode: string | null;
  discountNotes: string | null;
}

/**
 * Menormalkan parameter diskon/voucher langganan tenant agar valid (fail-safe bounds).
 */
export function normalizeSubscriptionDiscount(
  input: SubscriptionDiscountInput
): NormalizedSubscriptionDiscount {
  const rawType = String(input.discountType || "NONE").trim().toUpperCase();
  const discountType: SubscriptionDiscountType =
    rawType === "PERCENT" || rawType === "FIXED" ? rawType : "NONE";

  const numericVal = Math.max(0, Number(input.discountValue || 0));
  let discountValue = Number.isFinite(numericVal) ? numericVal : 0;
  if (discountType === "PERCENT") {
    discountValue = Math.min(100, discountValue);
  } else if (discountType === "NONE") {
    discountValue = 0;
  }
  discountValue = Math.round(discountValue * 100) / 100;

  const cleanVoucher = typeof input.voucherCode === "string"
    ? input.voucherCode.trim().toUpperCase().slice(0, 60)
    : "";
  const cleanNotes = typeof input.discountNotes === "string"
    ? input.discountNotes.trim()
    : "";

  return {
    discountType,
    discountValue,
    voucherCode: cleanVoucher || null,
    discountNotes: cleanNotes || null
  };
}

export interface SubscriptionPricingInput {
  billingCycle: string;
  unitPrice: number | string;
  pricingModel?: string | null;
  branchCount?: number;
  discountType?: string | null;
  discountValue?: number | string | null;
}

export interface SubscriptionPricingSummary {
  baseAmount: number;
  discountAmount: number;
  finalAmount: number;
  billableBranches: number;
  monthlyEquivalent: number;
}

/**
 * Menghitung tagihan langganan secara seragam untuk mode FLAT (Starter/Growth)
 * maupun PER_BRANCH (Pro: harga * jumlah cabang), lengkap dengan potongan diskon/voucher.
 */
export function calculateSubscriptionPricing(
  input: SubscriptionPricingInput
): SubscriptionPricingSummary {
  const cycle = String(input.billingCycle || "").toUpperCase();
  const pricingModel = String(input.pricingModel || "FLAT").toUpperCase();
  const unitPrice = Math.max(0, Number(input.unitPrice) || 0);
  const billableBranches =
    pricingModel === "PER_BRANCH" ? Math.max(1, Math.floor(Number(input.branchCount) || 1)) : 1;

  const baseAmount = Math.round(unitPrice * billableBranches);
  const normDiscount = normalizeSubscriptionDiscount({
    discountType: input.discountType,
    discountValue: input.discountValue
  });

  let discountAmount = 0;
  if (normDiscount.discountType === "PERCENT" && normDiscount.discountValue > 0) {
    discountAmount = Math.round((baseAmount * normDiscount.discountValue) / 100);
  } else if (normDiscount.discountType === "FIXED" && normDiscount.discountValue > 0) {
    discountAmount = Math.round(Math.min(baseAmount, normDiscount.discountValue));
  }

  const finalAmount = Math.max(0, baseAmount - discountAmount);
  const monthlyEquivalent =
    cycle === "ANNUAL"
      ? Math.round(finalAmount / 12)
      : cycle === "MONTHLY"
        ? finalAmount
        : 0;

  return {
    baseAmount,
    discountAmount,
    finalAmount,
    billableBranches,
    monthlyEquivalent
  };
}

export interface MrrSubscriptionItem {
  billingCycle: string;
  price: number | string;
  status: string;
  pricingModel?: string | null;
  branchCount?: number;
  discountType?: string | null;
  discountValue?: number | string | null;
}

export interface MrrSummary {
  mrr: number;
  activeCount: number;
  paidCount: number;
  paidRatioPercent: number;
}

/**
 * Menghitung Monthly Recurring Revenue (MRR) dan rasio kepatuhan bayar dari daftar langganan tenant.
 * Memperhitungkan paket PER_BRANCH (dikalikan cabang) serta diskon aktif pada tenant_subscriptions.
 */
export function calculateMrrFromSubscriptions(items: MrrSubscriptionItem[]): MrrSummary {
  if (!items || items.length === 0) {
    return { mrr: 0, activeCount: 0, paidCount: 0, paidRatioPercent: 0 };
  }

  let mrr = 0;
  let activeCount = 0;
  let paidCount = 0;

  for (const item of items) {
    const status = String(item.status || "").toUpperCase();

    if (status === "ACTIVE" || status === "TRIAL" || status === "VERIFICATION_PENDING") {
      activeCount++;
    }

    if (status === "ACTIVE") {
      paidCount++;
      const pricing = calculateSubscriptionPricing({
        billingCycle: item.billingCycle,
        unitPrice: item.price,
        pricingModel: item.pricingModel,
        branchCount: item.branchCount,
        discountType: item.discountType,
        discountValue: item.discountValue
      });
      mrr += pricing.monthlyEquivalent;
    }
  }

  const paidRatioPercent = activeCount > 0 ? Math.round((paidCount / activeCount) * 100) : 0;
  return { mrr, activeCount, paidCount, paidRatioPercent };
}

export function formatBytesToGb(bytes: number): number {
  if (!Number.isFinite(bytes) || bytes <= 0) return 0;
  return Math.round((bytes / (1024 * 1024 * 1024)) * 10) / 10;
}

export function computePercent(used: number, total: number): number {
  if (!Number.isFinite(used) || !Number.isFinite(total) || total <= 0) return 0;
  return Math.min(100, Math.max(0, Math.round((used / total) * 100)));
}

export interface SubscriptionBadgeMeta {
  label: string;
  tone: "emerald" | "amber" | "rose" | "slate";
}

export function getSubscriptionBadgeMeta(status: string): SubscriptionBadgeMeta {
  switch (String(status || "").toUpperCase()) {
    case "ACTIVE":
      return { label: "Aktif", tone: "emerald" };
    case "TRIAL":
      return { label: "Trial Aktif", tone: "emerald" };
    case "VERIFICATION_PENDING":
      return { label: "Verifikasi QRIS", tone: "amber" };
    case "PENDING_PAYMENT":
      return { label: "Menunggu Bayar", tone: "amber" };
    case "PAST_DUE":
      return { label: "Menunggak", tone: "amber" };
    case "SUSPENDED":
      return { label: "Disuspend", tone: "rose" };
    default:
      return { label: status || "Unknown", tone: "slate" };
  }
}

export interface OnboardingChecklistInput {
  hasSubdomain: boolean;
  hasOwner: boolean;
  hasBranch: boolean;
  hasProducts: boolean;
  hasSales: boolean;
}

export function computeOnboardingProgress(steps: OnboardingChecklistInput): {
  completedCount: number;
  totalSteps: number;
  percent: number;
  isReady: boolean;
} {
  const flags = [
    Boolean(steps.hasSubdomain),
    Boolean(steps.hasOwner),
    Boolean(steps.hasBranch),
    Boolean(steps.hasProducts),
    Boolean(steps.hasSales)
  ];
  const totalSteps = flags.length;
  const completedCount = flags.filter(Boolean).length;
  const percent = Math.round((completedCount / totalSteps) * 100);
  return {
    completedCount,
    totalSteps,
    percent,
    isReady: completedCount === totalSteps
  };
}

/**
 * Evaluasi kuota cabang. Nilai maxBranches <= 0 menandakan paket Unlimited cabang (misal Pro).
 */
export function evaluateBranchQuota(usedBranches: number, maxBranches: number): {
  used: number;
  max: number;
  remaining: number;
  usagePercent: number;
  isAtLimit: boolean;
  isNearLimit: boolean;
} {
  const used = Math.max(0, Math.floor(Number(usedBranches) || 0));
  const rawMax = Math.floor(Number(maxBranches) ?? 1);
  if (rawMax <= 0) {
    return {
      used,
      max: 0,
      remaining: 9999,
      usagePercent: 0,
      isAtLimit: false,
      isNearLimit: false
    };
  }
  const max = Math.max(1, rawMax);
  const remaining = Math.max(0, max - used);
  const usagePercent = Math.min(100, Math.round((used / max) * 100));
  return {
    used,
    max,
    remaining,
    usagePercent,
    isAtLimit: used >= max,
    isNearLimit: used < max && usagePercent >= 80
  };
}

/**
 * Evaluasi kuota user sub-akun tenant:
 * - Starter: maxUsers = 3 (1 cabang)
 * - Growth: maxUsers = 15 (maks 5 cabang)
 * - Pro: userQuotaPerBranch = 3 (efektif 3 * max(1, branchCount))
 */
export function evaluateUserQuota(params: {
  usedUsers: number;
  branchCount: number;
  maxUsers: number;
  userQuotaPerBranch: number;
}): {
  used: number;
  max: number;
  remaining: number;
  usagePercent: number;
  isAtLimit: boolean;
  isNearLimit: boolean;
  isUnlimited: boolean;
  perBranchLimit: number;
} {
  const used = Math.max(0, Math.floor(Number(params.usedUsers) || 0));
  const branches = Math.max(1, Math.floor(Number(params.branchCount) || 1));
  const perBranch = Math.max(0, Math.floor(Number(params.userQuotaPerBranch) || 0));
  const fixedMax = Math.max(0, Math.floor(Number(params.maxUsers) || 0));

  const effectiveMax = perBranch > 0 ? branches * perBranch : fixedMax;
  if (effectiveMax <= 0) {
    return {
      used,
      max: 0,
      remaining: 9999,
      usagePercent: 0,
      isAtLimit: false,
      isNearLimit: false,
      isUnlimited: true,
      perBranchLimit: perBranch
    };
  }

  const remaining = Math.max(0, effectiveMax - used);
  const usagePercent = Math.min(100, Math.round((used / effectiveMax) * 100));
  return {
    used,
    max: effectiveMax,
    remaining,
    usagePercent,
    isAtLimit: used >= effectiveMax,
    isNearLimit: used < effectiveMax && usagePercent >= 80,
    isUnlimited: false,
    perBranchLimit: perBranch
  };
}

export interface InvoiceAgingBadgeMeta {
  label: string;
  tone: "emerald" | "amber" | "rose" | "slate";
  daysElapsed: number;
}

/**
 * Menentukan status dinamis invoice berdasarkan umur penerbitan:
 * - 0–10 hari belum bayar -> warning (amber)
 * - > 10 hari belum bayar -> danger (rose)
 */
export function getInvoiceAgingBadgeMeta(
  status: string,
  createdAt: string | Date,
  now: Date = new Date()
): InvoiceAgingBadgeMeta {
  const st = String(status || "").toUpperCase();
  const createdMs = new Date(createdAt).getTime();
  const daysElapsed = Number.isFinite(createdMs)
    ? Math.max(0, Math.floor((now.getTime() - createdMs) / (24 * 60 * 60 * 1000)))
    : 0;

  if (st === "PAID") {
    return { label: "Lunas (PAID)", tone: "emerald", daysElapsed };
  }
  if (st === "PENDING_VERIFICATION") {
    return { label: `Verifikasi QRIS (${daysElapsed} hr)`, tone: "amber", daysElapsed };
  }
  if (st === "EXPIRED") {
    return { label: "Kedaluwarsa", tone: "slate", daysElapsed };
  }
  if (daysElapsed > 10) {
    return { label: `Menunggak (${daysElapsed} hr)`, tone: "rose", daysElapsed };
  }
  return { label: `Belum Dibayar (${daysElapsed} hr)`, tone: "amber", daysElapsed };
}

/**
 * Memastikan target redirect pasca-login tetap berada di path internal yang aman
 * (mencegah open-redirect ke domain eksternal).
 */
export function resolveSafeBillingRedirect(rawRedirect?: string | null, fallback = "/store"): string {
  const clean = String(rawRedirect || "").trim();
  if (!clean || !clean.startsWith("/") || clean.startsWith("//") || clean.startsWith("/\\")) {
    return fallback;
  }
  if (clean.startsWith("/console") || clean.startsWith("/store")) {
    return clean;
  }
  return fallback;
}

export interface TrialRemainingInfo {
  isExpired: boolean;
  remainingMs: number;
  remainingDays: number;
  remainingHours: number;
  label: string;
}

/**
 * Menghitung sisa waktu masa uji coba gratis (default 3 hari) secara presisi.
 */
export function getTrialRemainingInfo(
  trialEndsAt?: string | Date | null,
  now: Date = new Date()
): TrialRemainingInfo {
  if (!trialEndsAt) {
    return { isExpired: false, remainingMs: 0, remainingDays: 0, remainingHours: 0, label: "Uji Coba Aktif" };
  }
  const endMs = new Date(trialEndsAt).getTime();
  if (!Number.isFinite(endMs)) {
    return { isExpired: false, remainingMs: 0, remainingDays: 0, remainingHours: 0, label: "Uji Coba Aktif" };
  }
  const diff = endMs - now.getTime();
  if (diff <= 0) {
    return { isExpired: true, remainingMs: 0, remainingDays: 0, remainingHours: 0, label: "Masa Uji Coba Berakhir" };
  }
  const remainingDays = Math.floor(diff / (24 * 60 * 60 * 1000));
  const remainingHours = Math.floor((diff % (24 * 60 * 60 * 1000)) / (60 * 60 * 1000));
  const label =
    remainingDays > 0
      ? `${remainingDays} hari ${remainingHours} jam tersisa`
      : `${Math.max(1, Math.ceil(diff / (60 * 60 * 1000)))} jam tersisa`;

  return {
    isExpired: false,
    remainingMs: diff,
    remainingDays: Math.floor(diff / (24 * 60 * 60 * 1000)),
    remainingHours: Math.floor((diff % (24 * 60 * 60 * 1000)) / (60 * 60 * 1000)),
    label
  };
}

export interface PlanSelectionCheckInput {
  branchCount: number;
  userCount: number;
  minBranches: number;
  maxBranches: number;
  maxUsers: number;
  userQuotaPerBranch?: number;
}

export interface PlanSelectionCheckResult {
  allowed: boolean;
  error?: string;
  warning?: string;
}

/**
 * Validasi kelayakan pemilihan/downgrade paket berdasarkan jumlah cabang & user aktif saat ini:
 * - Tolak jika branchCount > maxBranches (saat maxBranches > 0)
 * - Tolak jika userCount > effectiveMaxUsers (saat effectiveMaxUsers > 0)
 * - Izinkan dengan warning jika branchCount < minBranches
 */
export function validatePlanSelection(input: PlanSelectionCheckInput): PlanSelectionCheckResult {
  const branches = Math.max(0, Math.floor(Number(input.branchCount) || 0));
  const users = Math.max(0, Math.floor(Number(input.userCount) || 0));
  const minBranches = Math.max(1, Math.floor(Number(input.minBranches) || 1));
  const maxBranches = Math.floor(Number(input.maxBranches) || 0);
  const perBranch = Math.max(0, Math.floor(Number(input.userQuotaPerBranch) || 0));
  const fixedMaxUsers = Math.floor(Number(input.maxUsers) || 0);

  if (maxBranches > 0 && branches > maxBranches) {
    return {
      allowed: false,
      error: `Jumlah cabang aktif (${branches}) melebihi batas paket (${maxBranches} cabang). Nonaktifkan cabang berlebih terlebih dahulu.`
    };
  }

  const effectiveMaxUsers = perBranch > 0 ? Math.max(1, branches) * perBranch : fixedMaxUsers;
  if (effectiveMaxUsers > 0 && users > effectiveMaxUsers) {
    return {
      allowed: false,
      error: `Jumlah user aktif (${users}) melebihi batas paket (${effectiveMaxUsers} user). Nonaktifkan user berlebih terlebih dahulu.`
    };
  }

  if (branches < minBranches) {
    return {
      allowed: true,
      warning: `Paket ini mensyaratkan minimal ${minBranches} cabang (saat ini ${branches} cabang). Silakan tambahkan cabang setelah aktivasi.`
    };
  }

  return { allowed: true };
}

export function calculateDiscountAmount(
  basePrice: number,
  discountType?: string | null,
  discountValue?: number | string | null
): number {
  const base = Math.max(0, Number(basePrice) || 0);
  const val = Math.max(0, Number(discountValue) || 0);
  const type = String(discountType || "NONE").toUpperCase();
  if (base <= 0 || val <= 0 || type === "NONE") return 0;
  if (type === "PERCENT") {
    return Math.min(base, Math.round((base * Math.min(100, val)) / 100));
  }
  if (type === "FIXED") {
    return Math.min(base, Math.round(val));
  }
  return 0;
}

export type BillingLockState = "NORMAL" | "DUE_REMINDER" | "GRACE_WARNING" | "LOCKED";

/**
 * Menghitung akhir periode langganan berbasis kalender (MONTHLY = +1 bulan, ANNUAL = +1 tahun)
 * dan menetapkan akhir hari (23:59:59) agar jatuh tempo berlaku SETELAH tanggal tersebut berakhir.
 */
export function addBillingCycle(startDate: Date, billingCycle: string): Date {
  const cycle = String(billingCycle || "MONTHLY").toUpperCase();
  const next = new Date(startDate.getTime());
  if (cycle === "ANNUAL") {
    const origDay = next.getDate();
    next.setFullYear(next.getFullYear() + 1);
    if (next.getDate() < origDay) next.setDate(0);
  } else {
    const origDay = next.getDate();
    next.setMonth(next.getMonth() + 1);
    if (next.getDate() < origDay) next.setDate(0);
  }
  next.setHours(23, 59, 59, 999);
  return next;
}

export function evaluateBillingGraceStatus(
  dueDate?: string | Date | null,
  subscriptionStatus?: string | null,
  graceDays = 3,
  now: Date = new Date(),
  reminderDays = 3
): {
  state: BillingLockState;
  daysOverdue: number;
  graceRemainingDays: number;
  daysUntilDue: number | null;
} {
  const st = String(subscriptionStatus || "ACTIVE").toUpperCase();
  if (st === "SUSPENDED" || st === "PAST_DUE") {
    return { state: "LOCKED", daysOverdue: graceDays + 1, graceRemainingDays: 0, daysUntilDue: 0 };
  }
  if (!dueDate) {
    return { state: "NORMAL", daysOverdue: 0, graceRemainingDays: graceDays, daysUntilDue: null };
  }
  const dueMs = new Date(dueDate).getTime();
  if (!Number.isFinite(dueMs)) {
    return { state: "NORMAL", daysOverdue: 0, graceRemainingDays: graceDays, daysUntilDue: null };
  }
  const DAY_MS = 24 * 60 * 60 * 1000;
  const diffMs = now.getTime() - dueMs;
  if (diffMs <= 0) {
    const daysUntilDue = Math.ceil(Math.abs(diffMs) / DAY_MS);
    if (reminderDays > 0 && daysUntilDue <= reminderDays) {
      return {
        state: "DUE_REMINDER",
        daysOverdue: 0,
        graceRemainingDays: graceDays,
        daysUntilDue
      };
    }
    return { state: "NORMAL", daysOverdue: 0, graceRemainingDays: graceDays, daysUntilDue };
  }
  const daysOverdue = Math.floor(diffMs / DAY_MS);
  if (daysOverdue > graceDays) {
    return { state: "LOCKED", daysOverdue, graceRemainingDays: 0, daysUntilDue: 0 };
  }
  return {
    state: "GRACE_WARNING",
    daysOverdue,
    graceRemainingDays: Math.max(0, graceDays - daysOverdue),
    daysUntilDue: 0
  };
}
