import { describe, expect, it } from "bun:test";
import {
  calculateMrrFromSubscriptions,
  computePercent,
  formatBytesToGb,
  getSubscriptionBadgeMeta,
  computeOnboardingProgress,
  evaluateBranchQuota,
  getInvoiceAgingBadgeMeta,
  hasPermission,
  canAccessApi,
  canAccessRoute,
  ROLE_DEFAULT_ROUTES
} from "../index.js";

describe("Console Calculations & RBAC", () => {
  it("calculates MRR accurately for monthly and annual plans", () => {
    const res = calculateMrrFromSubscriptions([
      { billingCycle: "LIFETIME", price: 0, status: "ACTIVE" },
      { billingCycle: "MONTHLY", price: 299000, status: "ACTIVE" },
      { billingCycle: "ANNUAL", price: 5988000, status: "ACTIVE" }, // 499000 / mo
      { billingCycle: "TRIAL", price: 0, status: "VERIFICATION_PENDING" }
    ]);

    expect(res.mrr).toBe(299000 + 499000);
    expect(res.activeCount).toBe(4);
    expect(res.paidCount).toBe(3);
    expect(res.paidRatioPercent).toBe(75);
  });

  it("handles empty subscription array safely", () => {
    const res = calculateMrrFromSubscriptions([]);
    expect(res.mrr).toBe(0);
    expect(res.paidRatioPercent).toBe(0);
  });

  it("formats bytes to GB and computes bounded percent", () => {
    expect(formatBytesToGb(4.2 * 1024 * 1024 * 1024)).toBe(4.2);
    expect(computePercent(42, 80)).toBe(53);
    expect(computePercent(120, 100)).toBe(100);
    expect(computePercent(10, 0)).toBe(0);
  });

  it("maps subscription status badges", () => {
    expect(getSubscriptionBadgeMeta("ACTIVE").tone).toBe("emerald");
    expect(getSubscriptionBadgeMeta("VERIFICATION_PENDING")).toEqual({
      label: "Verifikasi QRIS",
      tone: "amber"
    });
    expect(getSubscriptionBadgeMeta("SUSPENDED").tone).toBe("rose");
  });

  it("grants console:access to SUPERADMIN and OWNER, but restricts console:platform:manage to SUPERADMIN only", () => {
    expect(hasPermission("SUPERADMIN", "console:access")).toBe(true);
    expect(hasPermission("SUPERADMIN", "console:platform:manage")).toBe(true);

    expect(hasPermission("OWNER", "console:access")).toBe(true);
    expect(hasPermission("OWNER", "console:platform:manage")).toBe(false);

    expect(hasPermission("PHARMACIST", "console:access")).toBe(false);
    expect(hasPermission("CASHIER", "console:access")).toBe(false);

    expect(canAccessRoute("SUPERADMIN", "/console").allowed).toBe(true);
    expect(canAccessRoute("OWNER", "/console").allowed).toBe(true);
    expect(canAccessRoute("CASHIER", "/console").allowed).toBe(false);

    expect(canAccessApi("OWNER", "/console/overview", "GET").allowed).toBe(true);
    expect(canAccessApi("OWNER", "/console/system/maintenance", "POST").allowed).toBe(false);
    expect(canAccessApi("SUPERADMIN", "/console/system/maintenance", "POST").allowed).toBe(true);
    expect(canAccessApi("OWNER", "/console/onboarding", "GET").allowed).toBe(true);
    expect(canAccessApi("OWNER", "/console/branches", "GET").allowed).toBe(true);
    expect(canAccessApi("OWNER", "/console/billing/invoices", "POST").allowed).toBe(false);
    expect(canAccessApi("SUPERADMIN", "/console/billing/invoices", "POST").allowed).toBe(true);
    expect(canAccessApi("OWNER", "/console/billing/invoices/inv-1/submit-payment", "POST").allowed).toBe(true);
    expect(ROLE_DEFAULT_ROUTES.SUPERADMIN).toBe("/console");
  });

  it("computes onboarding progress and branch quota accurately", () => {
    const partial = computeOnboardingProgress({
      hasSubdomain: true,
      hasOwner: true,
      hasBranch: true,
      hasProducts: false,
      hasSales: false
    });
    expect(partial).toEqual({ completedCount: 3, totalSteps: 5, percent: 60, isReady: false });

    const full = computeOnboardingProgress({
      hasSubdomain: true,
      hasOwner: true,
      hasBranch: true,
      hasProducts: true,
      hasSales: true
    });
    expect(full.isReady).toBe(true);
    expect(full.percent).toBe(100);

    expect(evaluateBranchQuota(1, 1)).toEqual({
      used: 1,
      max: 1,
      remaining: 0,
      usagePercent: 100,
      isAtLimit: true,
      isNearLimit: false
    });
    expect(evaluateBranchQuota(4, 5)).toEqual({
      used: 4,
      max: 5,
      remaining: 1,
      usagePercent: 80,
      isAtLimit: false,
      isNearLimit: true
    });
  });

  it("evaluates invoice aging badge (warning <= 10 days, danger > 10 days)", () => {
    const now = new Date("2026-12-19T12:00:00Z");
    const day3 = new Date("2026-12-16T12:00:00Z");
    const day10 = new Date("2026-12-09T12:00:00Z");
    const day11 = new Date("2026-12-08T12:00:00Z");

    expect(getInvoiceAgingBadgeMeta("UNPAID", day3, now).tone).toBe("amber");
    expect(getInvoiceAgingBadgeMeta("UNPAID", day10, now).tone).toBe("amber");
    expect(getInvoiceAgingBadgeMeta("UNPAID", day11, now).tone).toBe("rose");
    expect(getInvoiceAgingBadgeMeta("PAID", day11, now).tone).toBe("emerald");
  });
});
