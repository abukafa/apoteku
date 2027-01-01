import { describe, expect, it } from "bun:test";
import {
  isBranchAllowedForUser,
  normalizeAllowedBranchIds,
  resolveSessionBranchId,
  resolveUserBranchMode
} from "../rbac/branch-scope.js";

const B1 = "11111111-1111-4111-8111-111111111111";
const B2 = "22222222-2222-4222-8222-222222222222";
const B3 = "33333333-3333-4333-8333-333333333333";

describe("branch-scope helpers", () => {
  it("normalizes and deduplicates allowed branch IDs", () => {
    expect(normalizeAllowedBranchIds([` ${B1} `, B1, "ALL", "1", "", B2])).toEqual([B1, B2]);
    expect(normalizeAllowedBranchIds(null)).toEqual([]);
  });

  it("resolves ALL, SINGLE, and MULTI_SPECIFIC modes accurately", () => {
    expect(resolveUserBranchMode(null, [])).toBe("ALL");
    expect(resolveUserBranchMode("ALL", [])).toBe("ALL");
    expect(resolveUserBranchMode(B1, [])).toBe("SINGLE");
    expect(resolveUserBranchMode(null, [B1])).toBe("SINGLE");
    expect(resolveUserBranchMode(B1, [B1, B2])).toBe("MULTI_SPECIFIC");
  });

  it("enforces positive and negative branch access for each mode", () => {
    // ALL mode allows any branch or ALL
    expect(isBranchAllowedForUser({ userBranchId: null, allowedBranchIds: [], requestedBranchId: B3 })).toBe(true);
    expect(isBranchAllowedForUser({ userBranchId: null, allowedBranchIds: [], requestedBranchId: "ALL" })).toBe(true);

    // SINGLE mode locks strictly to assigned branch
    expect(isBranchAllowedForUser({ userBranchId: B1, allowedBranchIds: [], requestedBranchId: B1 })).toBe(true);
    expect(isBranchAllowedForUser({ userBranchId: B1, allowedBranchIds: [], requestedBranchId: B2 })).toBe(false);
    expect(isBranchAllowedForUser({ userBranchId: B1, allowedBranchIds: [], requestedBranchId: "ALL" })).toBe(false);

    // MULTI_SPECIFIC mode allows only assigned branches and rejects others or ALL
    expect(isBranchAllowedForUser({ userBranchId: B1, allowedBranchIds: [B1, B2], requestedBranchId: B1 })).toBe(true);
    expect(isBranchAllowedForUser({ userBranchId: B1, allowedBranchIds: [B1, B2], requestedBranchId: B2 })).toBe(true);
    expect(isBranchAllowedForUser({ userBranchId: B1, allowedBranchIds: [B1, B2], requestedBranchId: B3 })).toBe(false);
    expect(isBranchAllowedForUser({ userBranchId: B1, allowedBranchIds: [B1, B2], requestedBranchId: "ALL" })).toBe(false);
  });

  it("resolves session branch ID and rejects unauthorized branch spoofing", () => {
    expect(
      resolveSessionBranchId({ userBranchId: B1, allowedBranchIds: [B1, B2], requestedBranchId: B2 })
    ).toEqual({ allowed: true, branchId: B2, mode: "MULTI_SPECIFIC" });

    expect(
      resolveSessionBranchId({ userBranchId: B1, allowedBranchIds: [B1, B2], requestedBranchId: B3 })
    ).toEqual({ allowed: false, branchId: B1, mode: "MULTI_SPECIFIC" });

    expect(
      resolveSessionBranchId({ userBranchId: B1, allowedBranchIds: [B1, B2], requestedBranchId: "ALL" })
    ).toEqual({ allowed: false, branchId: B1, mode: "MULTI_SPECIFIC" });

    expect(
      resolveSessionBranchId({ userBranchId: B1, allowedBranchIds: [B1, B2], requestedBranchId: "" })
    ).toEqual({ allowed: true, branchId: B1, mode: "MULTI_SPECIFIC" });
  });
});
