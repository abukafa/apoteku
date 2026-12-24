import { describe, expect, it } from "bun:test";
import {
  calculateProrationCredit,
  evaluatePlanTransition,
  type PlanTransitionPlanSnapshot
} from "../index.js";

const STARTER_MONTHLY: PlanTransitionPlanSnapshot = {
  id: "plan-starter-m",
  code: "STARTER_MONTHLY",
  name: "Starter (Bulanan)",
  billingCycle: "MONTHLY",
  pricingModel: "FLAT",
  price: 250000,
  maxBranches: 1,
  maxUsers: 3,
  userQuotaPerBranch: 0
};

const GROWTH_MONTHLY: PlanTransitionPlanSnapshot = {
  id: "plan-growth-m",
  code: "GROWTH_MONTHLY",
  name: "Growth (Bulanan)",
  billingCycle: "MONTHLY",
  pricingModel: "FLAT",
  price: 850000,
  maxBranches: 5,
  maxUsers: 15,
  userQuotaPerBranch: 0
};

const GROWTH_ANNUAL: PlanTransitionPlanSnapshot = {
  id: "plan-growth-a",
  code: "GROWTH_ANNUAL",
  name: "Growth (Tahunan)",
  billingCycle: "ANNUAL",
  pricingModel: "FLAT",
  price: 8500000,
  maxBranches: 5,
  maxUsers: 15,
  userQuotaPerBranch: 0
};

const PRO_MONTHLY: PlanTransitionPlanSnapshot = {
  id: "plan-pro-m",
  code: "PRO_MONTHLY",
  name: "Pro (Bulanan)",
  billingCycle: "MONTHLY",
  pricingModel: "PER_BRANCH",
  price: 150000,
  maxBranches: 0,
  maxUsers: 0,
  userQuotaPerBranch: 3
};

describe("Subscription Plan Transition, Proration & Downgrade Guard", () => {
  it("calculates proration credit and deducts from upgrade invoice (Growth -> Pro)", () => {
    const now = new Date("2026-12-16T00:00:00Z");
    const start = new Date("2026-12-01T00:00:00Z");
    const end = new Date("2026-12-31T00:00:00Z"); // 30 hari total, 15 hari tersisa -> kredit 50%

    const proration = calculateProrationCredit({
      currentPlanPrice: 850000,
      currentBillingCycle: "MONTHLY",
      currentPeriodStart: start,
      currentPeriodEnd: end,
      now
    });
    expect(proration.totalDays).toBe(30);
    expect(proration.remainingDays).toBe(15);
    expect(proration.creditAmount).toBe(425000);

    // 6 cabang di Pro = 6 * 150.000 = 900.000 - 425.000 = 475.000
    const evalUp = evaluatePlanTransition({
      currentPlan: GROWTH_MONTHLY,
      currentStatus: "ACTIVE",
      currentPeriodStart: start,
      currentPeriodEnd: end,
      targetPlan: PRO_MONTHLY,
      usedBranches: 6,
      usedUsers: 10,
      now
    });
    expect(evalUp.transitionType).toBe("UPGRADE");
    expect(evalUp.allowed).toBe(true);
    expect(evalUp.mode).toBe("IMMEDIATE");
    expect(evalUp.prorationCredit).toBe(425000);
    expect(evalUp.finalPayableAmount).toBe(475000);
  });

  it("blocks downgrade from Growth to Starter when active branches or users exceed Starter quota", () => {
    const now = new Date("2026-12-10T00:00:00Z");
    const end = new Date("2027-12-01T00:00:00Z");

    const blockedByBranch = evaluatePlanTransition({
      currentPlan: GROWTH_ANNUAL,
      currentStatus: "ACTIVE",
      currentPeriodStart: new Date("2026-12-01T00:00:00Z"),
      currentPeriodEnd: end,
      targetPlan: STARTER_MONTHLY,
      usedBranches: 3,
      usedUsers: 3,
      now
    });
    expect(blockedByBranch.transitionType).toBe("DOWNGRADE");
    expect(blockedByBranch.allowed).toBe(false);
    expect(blockedByBranch.blockReason).toContain("Cabang aktif (3)");

    const blockedByUser = evaluatePlanTransition({
      currentPlan: GROWTH_ANNUAL,
      currentStatus: "ACTIVE",
      currentPeriodStart: new Date("2026-12-01T00:00:00Z"),
      currentPeriodEnd: end,
      targetPlan: STARTER_MONTHLY,
      usedBranches: 1,
      usedUsers: 6,
      now
    });
    expect(blockedByUser.transitionType).toBe("DOWNGRADE");
    expect(blockedByUser.allowed).toBe(false);
    expect(blockedByUser.blockReason).toContain("User aktif (6)");
  });

  it("schedules downgrade at end of period without double-charging when quota fits", () => {
    const now = new Date("2026-12-10T00:00:00Z");
    const end = new Date("2027-12-01T00:00:00Z");

    const scheduled = evaluatePlanTransition({
      currentPlan: GROWTH_ANNUAL,
      currentStatus: "ACTIVE",
      currentPeriodStart: new Date("2026-12-01T00:00:00Z"),
      currentPeriodEnd: end,
      targetPlan: STARTER_MONTHLY,
      usedBranches: 1,
      usedUsers: 2,
      now
    });
    expect(scheduled.transitionType).toBe("DOWNGRADE");
    expect(scheduled.allowed).toBe(true);
    expect(scheduled.mode).toBe("SCHEDULED_END_OF_PERIOD");
    expect(scheduled.finalPayableAmount).toBe(0);
  });

  it("prevents accidental double-purchase on same active plan unless within 7 days of expiry", () => {
    const now = new Date("2026-12-10T00:00:00Z");
    const farEnd = new Date("2026-12-30T00:00:00Z"); // 20 hari tersisa
    const nearEnd = new Date("2026-12-15T00:00:00Z"); // 5 hari tersisa

    const farSame = evaluatePlanTransition({
      currentPlan: GROWTH_MONTHLY,
      currentStatus: "ACTIVE",
      currentPeriodStart: new Date("2026-12-01T00:00:00Z"),
      currentPeriodEnd: farEnd,
      targetPlan: GROWTH_MONTHLY,
      usedBranches: 2,
      usedUsers: 4,
      now
    });
    expect(farSame.transitionType).toBe("SAME_PLAN");
    expect(farSame.allowed).toBe(false);

    const nearSame = evaluatePlanTransition({
      currentPlan: GROWTH_MONTHLY,
      currentStatus: "ACTIVE",
      currentPeriodStart: new Date("2026-11-15T00:00:00Z"),
      currentPeriodEnd: nearEnd,
      targetPlan: GROWTH_MONTHLY,
      usedBranches: 2,
      usedUsers: 4,
      now
    });
    expect(nearSame.transitionType).toBe("SAME_PLAN");
    expect(nearSame.allowed).toBe(true);
    expect(nearSame.mode).toBe("ACCUMULATE_PERIOD");
  });
});
