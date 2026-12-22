import { describe, expect, it } from "bun:test";
import {
  evaluateTenantOperationalAccess,
  isUuidString,
  sanitizeSelfRegisterRole
} from "../validators/tenant.js";

describe("multi-tenant operational validators", () => {
  it("validates UUID strings accurately", () => {
    expect(isUuidString("bdc6fb84-837c-4c51-9744-b503b212c1fc")).toBe(true);
    expect(isUuidString("not-a-uuid")).toBe(false);
    expect(isUuidString("")).toBe(false);
    expect(isUuidString(null)).toBe(false);
  });

  it("forces non-first self-registered users to GUEST role regardless of client payload", () => {
    expect(sanitizeSelfRegisterRole(true)).toBe("OWNER");
    expect(sanitizeSelfRegisterRole(false)).toBe("GUEST");
  });

  it("blocks operational endpoints when tenant is SUSPENDED but allows /console paths for billing", () => {
    const storeBlocked = evaluateTenantOperationalAccess({
      isTenantActive: true,
      subscriptionStatus: "SUSPENDED",
      normPath: "/products"
    });
    expect(storeBlocked.allowed).toBe(false);
    expect(storeBlocked.code).toBe("TENANT_SUSPENDED");

    const consoleAllowed = evaluateTenantOperationalAccess({
      isTenantActive: true,
      subscriptionStatus: "SUSPENDED",
      normPath: "/console/billing/overview"
    });
    expect(consoleAllowed.allowed).toBe(true);

    const consoleRootAllowed = evaluateTenantOperationalAccess({
      isTenantActive: true,
      subscriptionStatus: "SUSPENDED",
      normPath: "/console/overview"
    });
    expect(consoleRootAllowed.allowed).toBe(true);

    const inactiveBlocked = evaluateTenantOperationalAccess({
      isTenantActive: false,
      subscriptionStatus: "ACTIVE",
      normPath: "/console/billing/overview"
    });
    expect(inactiveBlocked.allowed).toBe(false);
    expect(inactiveBlocked.code).toBe("TENANT_INACTIVE");
  });

  it("allows operational access during active 3-day trial and blocks immediately once expired", () => {
    const now = new Date("2026-12-21T12:00:00Z");
    const activeTrialEnd = new Date("2026-12-24T12:00:00Z");
    const expiredTrialEnd = new Date("2026-12-21T11:59:59Z");

    expect(
      evaluateTenantOperationalAccess({
        isTenantActive: true,
        subscriptionStatus: "TRIAL",
        trialEndsAt: activeTrialEnd,
        now,
        normPath: "/products"
      }).allowed
    ).toBe(true);

    const expiredStore = evaluateTenantOperationalAccess({
      isTenantActive: true,
      subscriptionStatus: "TRIAL",
      trialEndsAt: expiredTrialEnd,
      now,
      normPath: "/pos/checkout"
    });
    expect(expiredStore.allowed).toBe(false);
    expect(expiredStore.code).toBe("TENANT_TRIAL_EXPIRED");

    // Console remains accessible so Owner can upgrade/pay
    expect(
      evaluateTenantOperationalAccess({
        isTenantActive: true,
        subscriptionStatus: "TRIAL",
        trialEndsAt: expiredTrialEnd,
        now,
        normPath: "/console/billing/upgrade"
      }).allowed
    ).toBe(true);

    // PENDING_PAYMENT blocks /store but allows /console
    const pendingStore = evaluateTenantOperationalAccess({
      isTenantActive: true,
      subscriptionStatus: "PENDING_PAYMENT",
      normPath: "/products"
    });
    expect(pendingStore.allowed).toBe(false);
    expect(pendingStore.code).toBe("TENANT_PAYMENT_REQUIRED");

    expect(
      evaluateTenantOperationalAccess({
        isTenantActive: true,
        subscriptionStatus: "PENDING_PAYMENT",
        normPath: "/console/billing/overview"
      }).allowed
    ).toBe(true);
  });
});
