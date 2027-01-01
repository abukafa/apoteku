import { describe, expect, it } from "bun:test";
import {
  calculateMrrFromSubscriptions,
  calculateSubscriptionPricing,
  computePercent,
  formatBytesToGb,
  getSubscriptionBadgeMeta,
  computeOnboardingProgress,
  evaluateBranchQuota,
  evaluateUserQuota,
  validatePlanSelection,
  calculateDiscountAmount,
  addBillingCycle,
  evaluateBillingGraceStatus,
  getInvoiceAgingBadgeMeta,
  getTrialRemainingInfo,
  normalizeSubscriptionDiscount,
  resolveSafeBillingRedirect,
  hasPermission,
  canAccessApi,
  canAccessRoute,
  ROLE_DEFAULT_ROUTES,
  setRolePermissionOverrides,
  getEffectiveRolePermissions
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
    expect(canAccessApi("CASHIER", "/pos/shifts/open", "POST").allowed).toBe(true);
    expect(canAccessApi("GUEST", "/pos/shifts/open", "POST").allowed).toBe(false);
    expect(canAccessApi("OWNER", "/services", "POST").allowed).toBe(true);
    expect(canAccessApi("CASHIER", "/services", "POST").allowed).toBe(false);
    expect(canAccessApi("CASHIER", "/bundles", "GET").allowed).toBe(true);
    expect(canAccessApi("CASHIER", "/bundles", "POST").allowed).toBe(false);
    expect(canAccessApi("GUEST", "/internal/caddy-allow", "GET").allowed).toBe(true);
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

    // 0 = Unlimited
    expect(evaluateBranchQuota(10, 0).isAtLimit).toBe(false);
    expect(evaluateUserQuota({ usedUsers: 25, branchCount: 2, maxUsers: 0, userQuotaPerBranch: 0 }).isUnlimited).toBe(true);
  });

  it("validates plan selection, discounts, and grace period H+3 locks", () => {
    expect(
      validatePlanSelection({
        branchCount: 3,
        userCount: 5,
        minBranches: 1,
        maxBranches: 1,
        maxUsers: 0
      }).allowed
    ).toBe(false);

    expect(
      validatePlanSelection({
        branchCount: 1,
        userCount: 10,
        minBranches: 1,
        maxBranches: 0,
        maxUsers: 5
      }).allowed
    ).toBe(false);

    const underMin = validatePlanSelection({
      branchCount: 1,
      userCount: 3,
      minBranches: 2,
      maxBranches: 0,
      maxUsers: 0
    });
    expect(underMin.allowed).toBe(true);
    expect(Boolean(underMin.warning)).toBe(true);

    expect(calculateDiscountAmount(299000, "PERCENT", 20)).toBe(59800);
    expect(calculateDiscountAmount(299000, "FIXED", 50000)).toBe(50000);

    const now = new Date("2026-12-30T12:00:00Z");
    expect(evaluateBillingGraceStatus("2026-12-28T12:00:00Z", "ACTIVE", 3, now).state).toBe("GRACE_WARNING");
    expect(evaluateBillingGraceStatus("2026-12-25T12:00:00Z", "ACTIVE", 3, now).state).toBe("LOCKED");
    expect(evaluateBillingGraceStatus(null, "SUSPENDED", 3, now).state).toBe("LOCKED");

    // Reminder H-3 & belum jatuh tempo: bayar 9 Des -> jatuh tempo setelah 9 Jan (9 Jan 23:59:59+07)
    const dueJan9 = new Date("2027-01-09T23:59:59+07:00");
    // 1 Jan (H-8) -> NORMAL (tidak tampil peringatan jatuh tempo)
    expect(evaluateBillingGraceStatus(dueJan9, "ACTIVE", 3, new Date("2027-01-01T10:00:00+07:00"), 3).state).toBe("NORMAL");
    // 7 Jan (H-3) -> DUE_REMINDER
    const h3 = evaluateBillingGraceStatus(dueJan9, "ACTIVE", 3, new Date("2027-01-07T10:00:00+07:00"), 3);
    expect(h3.state).toBe("DUE_REMINDER");
    expect(h3.daysUntilDue).toBe(3);
    // 9 Jan siang (hari H sebelum 23:59:59) -> masih DUE_REMINDER, belum jatuh tempo
    expect(evaluateBillingGraceStatus(dueJan9, "ACTIVE", 3, new Date("2027-01-09T15:00:00+07:00"), 3).state).toBe("DUE_REMINDER");
    // 10 Jan (setelah tgl 9) -> baru masuk GRACE_WARNING (masa tenggang 3 hari)
    const after9 = evaluateBillingGraceStatus(dueJan9, "ACTIVE", 3, new Date("2027-01-10T08:00:00+07:00"), 3);
    expect(after9.state).toBe("GRACE_WARNING");
    expect(after9.graceRemainingDays).toBe(3);

    // Kalender bulanan: 9 Des -> 9 Jan (bukan 8 Jan) & clamp 31 Jan -> 28 Feb
    const dec9Next = addBillingCycle(new Date(2026, 11, 9, 10, 0, 0), "MONTHLY");
    expect(dec9Next.getFullYear()).toBe(2027);
    expect(dec9Next.getMonth()).toBe(0);
    expect(dec9Next.getDate()).toBe(9);
    expect(dec9Next.getHours()).toBe(23);

    const jan31Next = addBillingCycle(new Date(2027, 0, 31, 10, 0, 0), "MONTHLY");
    expect(jan31Next.getMonth()).toBe(1);
    expect(jan31Next.getDate()).toBe(28);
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

  it("calculates 3-tier pricing (FLAT & Pro PER_BRANCH) with PERCENT and FIXED discounts accurately", () => {
    // Starter flat monthly
    expect(
      calculateSubscriptionPricing({
        billingCycle: "MONTHLY",
        unitPrice: 250000,
        pricingModel: "FLAT",
        branchCount: 1,
        discountType: "NONE",
        discountValue: 0
      })
    ).toEqual({
      baseAmount: 250000,
      discountAmount: 0,
      finalAmount: 250000,
      billableBranches: 1,
      monthlyEquivalent: 250000
    });

    // Pro per-branch monthly with 3 branches and 20% voucher discount
    expect(
      calculateSubscriptionPricing({
        billingCycle: "MONTHLY",
        unitPrice: 150000,
        pricingModel: "PER_BRANCH",
        branchCount: 3,
        discountType: "PERCENT",
        discountValue: 20
      })
    ).toEqual({
      baseAmount: 450000,
      discountAmount: 90000,
      finalAmount: 360000,
      billableBranches: 3,
      monthlyEquivalent: 360000
    });

    // Pro annual 2 branches with FIXED discount clamped safely
    expect(
      calculateSubscriptionPricing({
        billingCycle: "ANNUAL",
        unitPrice: 1500000,
        pricingModel: "PER_BRANCH",
        branchCount: 2,
        discountType: "FIXED",
        discountValue: 500000
      })
    ).toEqual({
      baseAmount: 3000000,
      discountAmount: 500000,
      finalAmount: 2500000,
      billableBranches: 2,
      monthlyEquivalent: Math.round(2500000 / 12)
    });

    // Decimal percentage discount (up to 2 decimal places)
    expect(
      normalizeSubscriptionDiscount({
        discountType: "PERCENT",
        discountValue: 12.5
      }).discountValue
    ).toBe(12.5);
    expect(
      normalizeSubscriptionDiscount({
        discountType: "PERCENT",
        discountValue: 33.336
      }).discountValue
    ).toBe(33.34);
    expect(
      calculateSubscriptionPricing({
        billingCycle: "MONTHLY",
        unitPrice: 250000,
        pricingModel: "FLAT",
        discountType: "PERCENT",
        discountValue: 12.5
      })
    ).toEqual({
      baseAmount: 250000,
      discountAmount: 31250,
      finalAmount: 218750,
      billableBranches: 1,
      monthlyEquivalent: 218750
    });

    // Negative / boundary safety: percent > 100 clamped to 100, fixed > base clamped to base, negative clamped to 0
    expect(
      normalizeSubscriptionDiscount({
        discountType: "PERCENT",
        discountValue: 150,
        voucherCode: " promo100 ",
        discountNotes: " Promo penuh "
      })
    ).toEqual({
      discountType: "PERCENT",
      discountValue: 100,
      voucherCode: "PROMO100",
      discountNotes: "Promo penuh"
    });
    expect(
      calculateSubscriptionPricing({
        billingCycle: "MONTHLY",
        unitPrice: 250000,
        pricingModel: "FLAT",
        discountType: "FIXED",
        discountValue: 999999
      }).finalAmount
    ).toBe(0);
  });

  it("evaluates unlimited branch quota (Pro) and per-tier user sub-account quotas", () => {
    const unlimitedBranch = evaluateBranchQuota(8, 0);
    expect(unlimitedBranch.isAtLimit).toBe(false);
    expect(unlimitedBranch.max).toBe(0);

    // Starter: max 3 users
    expect(
      evaluateUserQuota({ usedUsers: 3, branchCount: 1, maxUsers: 3, userQuotaPerBranch: 0 }).isAtLimit
    ).toBe(true);

    // Growth: max 15 users across up to 5 branches
    const growthQ = evaluateUserQuota({
      usedUsers: 12,
      branchCount: 4,
      maxUsers: 15,
      userQuotaPerBranch: 0
    });
    expect(growthQ.max).toBe(15);
    expect(growthQ.isAtLimit).toBe(false);
    expect(growthQ.isNearLimit).toBe(true);

    // Pro: 3 users per branch -> 4 branches = 12 max users
    const proQ = evaluateUserQuota({
      usedUsers: 11,
      branchCount: 4,
      maxUsers: 0,
      userQuotaPerBranch: 3
    });
    expect(proQ.max).toBe(12);
    expect(proQ.remaining).toBe(1);
    expect(proQ.isAtLimit).toBe(false);
    expect(proQ.perBranchLimit).toBe(3);

    const proAtLimit = evaluateUserQuota({
      usedUsers: 12,
      branchCount: 4,
      maxUsers: 0,
      userQuotaPerBranch: 3
    });
    expect(proAtLimit.isAtLimit).toBe(true);
  });

  it("validates safe internal billing/store redirect paths and calculates trial countdown", () => {
    expect(resolveSafeBillingRedirect("/console/billing?plan=PRO_MONTHLY")).toBe("/console/billing?plan=PRO_MONTHLY");
    expect(resolveSafeBillingRedirect("/store/pos")).toBe("/store/pos");
    expect(resolveSafeBillingRedirect("https://evil.com/phish", "/store")).toBe("/store");
    expect(resolveSafeBillingRedirect("//evil.com", "/store")).toBe("/store");
    expect(resolveSafeBillingRedirect("/other/route", "/store")).toBe("/store");

    const now = new Date("2026-12-21T12:00:00Z");
    const active = getTrialRemainingInfo(new Date("2026-12-24T12:00:00Z"), now);
    expect(active.isExpired).toBe(false);
    expect(active.remainingDays).toBe(3);

    const expired = getTrialRemainingInfo(new Date("2026-12-21T11:00:00Z"), now);
    expect(expired.isExpired).toBe(true);
    expect(expired.remainingMs).toBe(0);
  });

  it("supports dynamic RBAC role overrides while enforcing security guardrails and reset", () => {
    expect(hasPermission("CASHIER", "reports:sales:view")).toBe(false);

    // Override CASHIER to grant reports:sales:view, while attempting forbidden grants
    setRolePermissionOverrides({
      SUPERADMIN: ["pos:access"], // Must be ignored (SUPERADMIN always ["*"])
      CASHIER: [
        "pos:access",
        "reports:sales:view",
        "inventory:adjust", // Explicit-grant must be stripped
        "console:platform:manage" // Superadmin-only must be stripped
      ]
    });

    expect(hasPermission("SUPERADMIN", "console:platform:manage")).toBe(true);
    expect(hasPermission("CASHIER", "reports:sales:view")).toBe(true);
    expect(hasPermission("CASHIER", "inventory:adjust")).toBe(false);
    expect(hasPermission("CASHIER", "console:platform:manage")).toBe(false);
    expect(getEffectiveRolePermissions("CASHIER")).toContain("reports:sales:view");

    // Reset back to default
    setRolePermissionOverrides(null);
    expect(hasPermission("CASHIER", "reports:sales:view")).toBe(false);
  });
});
