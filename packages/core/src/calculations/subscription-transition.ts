import { calculateSubscriptionPricing } from "./console.js";

export type PlanTransitionType =
  | "NEW_OR_EXPIRED"
  | "SAME_PLAN"
  | "UPGRADE"
  | "CYCLE_CHANGE"
  | "DOWNGRADE";

export type PlanTransitionMode = "IMMEDIATE" | "SCHEDULED_END_OF_PERIOD" | "ACCUMULATE_PERIOD";

export interface PlanTransitionPlanSnapshot {
  id: string;
  code: string;
  name: string;
  billingCycle: string;
  pricingModel?: string | null;
  price: number | string;
  maxBranches: number;
  maxUsers?: number | null;
  userQuotaPerBranch?: number | null;
}

export interface ProrationResult {
  remainingDays: number;
  totalDays: number;
  creditAmount: number;
}

export interface PlanTransitionEvaluation {
  transitionType: PlanTransitionType;
  allowed: boolean;
  blockReason: string | null;
  mode: PlanTransitionMode;
  prorationCredit: number;
  remainingDays: number;
  finalPayableAmount: number;
  ctaLabel: string;
}

const DAY_MS = 24 * 60 * 60 * 1000;

export function resolvePlanTierRank(code?: string | null): number {
  const upper = String(code || "").trim().toUpperCase();
  if (upper.startsWith("TRIAL")) return 0;
  if (upper.startsWith("STARTER")) return 1;
  if (upper.startsWith("GROWTH")) return 2;
  if (upper.startsWith("PRO")) return 3;
  return 2;
}

export function resolveCycleDays(billingCycle?: string | null): number {
  const cycle = String(billingCycle || "").trim().toUpperCase();
  if (cycle === "ANNUAL") return 365;
  if (cycle === "MONTHLY") return 30;
  if (cycle === "TRIAL") return 3;
  return 0;
}

export function calculateProrationCredit(params: {
  currentPlanPrice: number | string;
  currentBillingCycle: string;
  currentPricingModel?: string | null;
  currentBranchCount?: number;
  currentPeriodStart?: Date | string | null;
  currentPeriodEnd?: Date | string | null;
  now?: Date;
}): ProrationResult {
  const now = params.now ?? new Date();
  const unitPrice = Number(params.currentPlanPrice || 0);
  if (!Number.isFinite(unitPrice) || unitPrice <= 0 || !params.currentPeriodEnd) {
    return { remainingDays: 0, totalDays: 0, creditAmount: 0 };
  }

  const endDate = new Date(params.currentPeriodEnd);
  if (Number.isNaN(endDate.getTime()) || endDate.getTime() <= now.getTime()) {
    return { remainingDays: 0, totalDays: 0, creditAmount: 0 };
  }

  const defaultCycleDays = resolveCycleDays(params.currentBillingCycle);
  let totalDays = defaultCycleDays;
  if (params.currentPeriodStart) {
    const startDate = new Date(params.currentPeriodStart);
    if (!Number.isNaN(startDate.getTime()) && endDate.getTime() > startDate.getTime()) {
      const measuredDays = Math.round((endDate.getTime() - startDate.getTime()) / DAY_MS);
      if (measuredDays > 0) totalDays = measuredDays;
    }
  }
  if (totalDays <= 0) {
    return { remainingDays: 0, totalDays: 0, creditAmount: 0 };
  }

  const remainingDays = Math.min(
    totalDays,
    Math.max(0, Math.ceil((endDate.getTime() - now.getTime()) / DAY_MS))
  );
  if (remainingDays <= 0) {
    return { remainingDays: 0, totalDays, creditAmount: 0 };
  }

  const effectiveBranches =
    String(params.currentPricingModel || "FLAT").toUpperCase() === "PER_BRANCH"
      ? Math.max(1, Number(params.currentBranchCount || 1))
      : 1;
  const effectiveCyclePrice = Math.round(unitPrice * effectiveBranches);
  const creditAmount = Math.round((remainingDays / totalDays) * effectiveCyclePrice);

  return {
    remainingDays,
    totalDays,
    creditAmount: Math.max(0, creditAmount)
  };
}

function resolveTargetUserLimit(plan: PlanTransitionPlanSnapshot, branchCount: number): number {
  const maxUsers = Number(plan.maxUsers || 0);
  if (maxUsers > 0) return maxUsers;
  const perBranch = Number(plan.userQuotaPerBranch || 0);
  if (perBranch > 0) return perBranch * Math.max(1, branchCount);
  return 0; // Unlimited
}

export function evaluatePlanTransition(params: {
  currentPlan?: PlanTransitionPlanSnapshot | null;
  currentStatus?: string | null;
  currentPeriodStart?: Date | string | null;
  currentPeriodEnd?: Date | string | null;
  targetPlan: PlanTransitionPlanSnapshot;
  usedBranches: number;
  usedUsers: number;
  discountType?: string | null;
  discountValue?: number | string | null;
  now?: Date;
}): PlanTransitionEvaluation {
  const now = params.now ?? new Date();
  const branchCount = Math.max(1, Number(params.usedBranches || 1));
  const pricing = calculateSubscriptionPricing({
    billingCycle: params.targetPlan.billingCycle,
    unitPrice: params.targetPlan.price,
    pricingModel: params.targetPlan.pricingModel || "FLAT",
    branchCount,
    discountType: params.discountType || "NONE",
    discountValue: params.discountValue || 0
  });

  const statusUpper = String(params.currentStatus || "").toUpperCase();
  const endDate = params.currentPeriodEnd ? new Date(params.currentPeriodEnd) : null;
  const hasActivePaidPeriod =
    Boolean(params.currentPlan) &&
    statusUpper === "ACTIVE" &&
    String(params.currentPlan?.billingCycle || "").toUpperCase() !== "TRIAL" &&
    (!endDate || endDate.getTime() > now.getTime());

  // 1. User baru / Trial / Expired / Suspended -> bayar langsung penuh
  if (!hasActivePaidPeriod || !params.currentPlan) {
    return {
      transitionType: "NEW_OR_EXPIRED",
      allowed: true,
      blockReason: null,
      mode: "IMMEDIATE",
      prorationCredit: 0,
      remainingDays: 0,
      finalPayableAmount: pricing.finalAmount,
      ctaLabel: "Pilih & Bayar"
    };
  }

  const proration = calculateProrationCredit({
    currentPlanPrice: params.currentPlan.price,
    currentBillingCycle: params.currentPlan.billingCycle,
    currentPricingModel: params.currentPlan.pricingModel,
    currentBranchCount: branchCount,
    currentPeriodStart: params.currentPeriodStart,
    currentPeriodEnd: params.currentPeriodEnd,
    now
  });

  // 2. Paket yang persis sama -> hanya izinkan perpanjang awal bila sisa <= 7 hari
  if (params.currentPlan.id === params.targetPlan.id) {
    const canEarlyRenew = proration.remainingDays > 0 && proration.remainingDays <= 7;
    return {
      transitionType: "SAME_PLAN",
      allowed: canEarlyRenew,
      blockReason: canEarlyRenew ? null : "Paket ini sedang aktif.",
      mode: "ACCUMULATE_PERIOD",
      prorationCredit: 0,
      remainingDays: proration.remainingDays,
      finalPayableAmount: pricing.finalAmount,
      ctaLabel: canEarlyRenew ? "Perpanjang Lebih Awal" : "Paket Aktif"
    };
  }

  const currentRank = resolvePlanTierRank(params.currentPlan.code);
  const targetRank = resolvePlanTierRank(params.targetPlan.code);
  const currentCycle = String(params.currentPlan.billingCycle || "").toUpperCase();
  const targetCycle = String(params.targetPlan.billingCycle || "").toUpperCase();

  const isUpgrade =
    targetRank > currentRank ||
    (targetRank === currentRank && currentCycle === "MONTHLY" && targetCycle === "ANNUAL");

  if (isUpgrade) {
    const finalPayableAmount = Math.max(0, pricing.finalAmount - proration.creditAmount);
    return {
      transitionType: targetRank > currentRank ? "UPGRADE" : "CYCLE_CHANGE",
      allowed: true,
      blockReason: null,
      mode: "IMMEDIATE",
      prorationCredit: proration.creditAmount,
      remainingDays: proration.remainingDays,
      finalPayableAmount,
      ctaLabel:
        proration.creditAmount > 0
          ? "Upgrade (Potong Sisa Masa)"
          : targetRank > currentRank
            ? "Upgrade Paket"
            : "Beralih ke Tahunan"
    };
  }

  // 3. Downgrade (ke tier lebih rendah atau Annual -> Monthly)
  const targetMaxBranches = Number(params.targetPlan.maxBranches || 0);
  if (targetMaxBranches > 0 && params.usedBranches > targetMaxBranches) {
    return {
      transitionType: "DOWNGRADE",
      allowed: false,
      blockReason: `Cabang aktif (${params.usedBranches}) melebihi batas paket ${params.targetPlan.name} (maks. ${targetMaxBranches} cabang). Nonaktifkan cabang berlebih terlebih dahulu.`,
      mode: "SCHEDULED_END_OF_PERIOD",
      prorationCredit: 0,
      remainingDays: proration.remainingDays,
      finalPayableAmount: 0,
      ctaLabel: "Melebihi Kuota Cabang"
    };
  }

  const targetUserLimit = resolveTargetUserLimit(params.targetPlan, branchCount);
  if (targetUserLimit > 0 && params.usedUsers > targetUserLimit) {
    return {
      transitionType: "DOWNGRADE",
      allowed: false,
      blockReason: `User aktif (${params.usedUsers}) melebihi batas paket ${params.targetPlan.name} (maks. ${targetUserLimit} user). Nonaktifkan user berlebih terlebih dahulu.`,
      mode: "SCHEDULED_END_OF_PERIOD",
      prorationCredit: 0,
      remainingDays: proration.remainingDays,
      finalPayableAmount: 0,
      ctaLabel: "Melebihi Kuota User"
    };
  }

  return {
    transitionType: "DOWNGRADE",
    allowed: true,
    blockReason: null,
    mode: "SCHEDULED_END_OF_PERIOD",
    prorationCredit: 0,
    remainingDays: proration.remainingDays,
    finalPayableAmount: 0,
    ctaLabel: "Jadwalkan Akhir Periode"
  };
}

export interface InvoiceBreakdownInput {
  amount: number | string;
  baseAmount?: number | string | null;
  discountAmount?: number | string | null;
  prorationCredit?: number | string | null;
  voucherCode?: string | null;
}

export interface InvoiceBreakdownResult {
  normalAmount: number;
  discountAmount: number;
  prorationCredit: number;
  totalBilled: number;
  discountPercent: number | null;
  voucherCode: string | null;
  hasDiscount: boolean;
  hasProration: boolean;
  hasDeductions: boolean;
}

/**
 * Menguraikan komponen nominal tagihan SaaS (Harga Normal, Diskon, Kredit Prorata, dan Total Ditagihkan).
 * Aman untuk invoice lama yang belum mengisi `baseAmount` (fallback ke `amount + discount + proration`).
 */
export function resolveInvoiceBreakdown(input: InvoiceBreakdownInput): InvoiceBreakdownResult {
  const toSafeAmount = (v?: number | string | null) => {
    const n = Number(v ?? 0);
    return Number.isFinite(n) && n > 0 ? Math.round(n) : 0;
  };

  const totalBilled = toSafeAmount(input.amount);
  const discountAmount = toSafeAmount(input.discountAmount);
  const prorationCredit = toSafeAmount(input.prorationCredit);
  const rawBase = toSafeAmount(input.baseAmount);
  const normalAmount = rawBase > 0 ? rawBase : totalBilled + discountAmount + prorationCredit;
  const discountPercent =
    normalAmount > 0 && discountAmount > 0
      ? Math.round((discountAmount / normalAmount) * 10000) / 100
      : null;
  const voucherCode = input.voucherCode?.trim() ? input.voucherCode.trim().toUpperCase() : null;

  return {
    normalAmount,
    discountAmount,
    prorationCredit,
    totalBilled,
    discountPercent,
    voucherCode,
    hasDiscount: discountAmount > 0,
    hasProration: prorationCredit > 0,
    hasDeductions: discountAmount > 0 || prorationCredit > 0
  };
}
