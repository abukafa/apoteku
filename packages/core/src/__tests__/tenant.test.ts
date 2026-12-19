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
});
