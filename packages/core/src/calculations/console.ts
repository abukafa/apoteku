export type SubscriptionCycle = "LIFETIME" | "MONTHLY" | "ANNUAL" | "TRIAL";
export type SubscriptionStatus =
  | "ACTIVE"
  | "TRIAL"
  | "VERIFICATION_PENDING"
  | "PAST_DUE"
  | "SUSPENDED";

export interface MrrSubscriptionItem {
  billingCycle: string;
  price: number | string;
  status: string;
}

export interface MrrSummary {
  mrr: number;
  activeCount: number;
  paidCount: number;
  paidRatioPercent: number;
}

/**
 * Menghitung Monthly Recurring Revenue (MRR) dan rasio kepatuhan bayar dari daftar langganan tenant.
 * Paket ANNUAL dikonversi ke nilai bulanan (price / 12), sedangkan LIFETIME/TRIAL tidak dihitung ke MRR bulanan.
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
    const cycle = String(item.billingCycle || "").toUpperCase();
    const price = Number(item.price) || 0;

    if (status === "ACTIVE" || status === "TRIAL" || status === "VERIFICATION_PENDING") {
      activeCount++;
    }

    if (status === "ACTIVE") {
      paidCount++;
      if (cycle === "MONTHLY") {
        mrr += price;
      } else if (cycle === "ANNUAL") {
        mrr += Math.round(price / 12);
      }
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

export function evaluateBranchQuota(usedBranches: number, maxBranches: number): {
  used: number;
  max: number;
  remaining: number;
  usagePercent: number;
  isAtLimit: boolean;
  isNearLimit: boolean;
} {
  const used = Math.max(0, Math.floor(Number(usedBranches) || 0));
  const max = Math.max(1, Math.floor(Number(maxBranches) || 1));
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
