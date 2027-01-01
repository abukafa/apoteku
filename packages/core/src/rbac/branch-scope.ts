export type UserBranchAssignmentMode = "ALL" | "SINGLE" | "MULTI_SPECIFIC";

/**
 * Normalizes a list of allowed branch UUIDs by trimming, removing empty/ALL/placeholder values, and deduplicating.
 */
export function normalizeAllowedBranchIds(ids?: readonly string[] | null): string[] {
  if (!Array.isArray(ids) || ids.length === 0) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of ids) {
    const clean = typeof raw === "string" ? raw.trim() : "";
    if (!clean || clean.toUpperCase() === "ALL" || clean === "1") continue;
    if (!seen.has(clean)) {
      seen.add(clean);
      out.push(clean);
    }
  }
  return out;
}

/**
 * Resolves a user's branch assignment mode from their primary `users.branchId` and `user_branches` entries.
 */
export function resolveUserBranchMode(
  userBranchId?: string | null,
  allowedBranchIds?: readonly string[] | null
): UserBranchAssignmentMode {
  const cleanAllowed = normalizeAllowedBranchIds(allowedBranchIds);
  if (cleanAllowed.length >= 2) return "MULTI_SPECIFIC";
  if (cleanAllowed.length === 1) return "SINGLE";

  const cleanPrimary = typeof userBranchId === "string" ? userBranchId.trim() : "";
  if (cleanPrimary && cleanPrimary.toUpperCase() !== "ALL" && cleanPrimary !== "1") {
    return "SINGLE";
  }
  return "ALL";
}

/**
 * Checks whether `requestedBranchId` is permitted for a user given their primary branch and specific multi-branch list.
 */
export function isBranchAllowedForUser(params: {
  userBranchId?: string | null;
  allowedBranchIds?: readonly string[] | null;
  requestedBranchId?: string | null;
}): boolean {
  const mode = resolveUserBranchMode(params.userBranchId, params.allowedBranchIds);
  const cleanReq = typeof params.requestedBranchId === "string" ? params.requestedBranchId.trim() : "";
  if (!cleanReq || cleanReq.toUpperCase() === "ALL") {
    return mode === "ALL";
  }
  if (mode === "ALL") return true;

  const cleanAllowed = normalizeAllowedBranchIds(params.allowedBranchIds);
  if (mode === "MULTI_SPECIFIC") {
    return cleanAllowed.includes(cleanReq);
  }

  const singleId =
    cleanAllowed[0] ||
    (typeof params.userBranchId === "string" ? params.userBranchId.trim() : "");
  return Boolean(singleId) && singleId === cleanReq;
}

/**
 * Resolves the effective branch ID for an authenticated request/session, enforcing strict branch scope isolation.
 */
export function resolveSessionBranchId(params: {
  userBranchId?: string | null;
  allowedBranchIds?: readonly string[] | null;
  requestedBranchId?: string | null;
}): { allowed: boolean; branchId: string | null; mode: UserBranchAssignmentMode } {
  const mode = resolveUserBranchMode(params.userBranchId, params.allowedBranchIds);
  const cleanAllowed = normalizeAllowedBranchIds(params.allowedBranchIds);
  const cleanPrimary = typeof params.userBranchId === "string" ? params.userBranchId.trim() : "";
  const cleanReq = typeof params.requestedBranchId === "string" ? params.requestedBranchId.trim() : "";

  if (mode === "ALL") {
    const validReq = cleanReq && cleanReq.toUpperCase() !== "ALL" && cleanReq !== "1" ? cleanReq : null;
    return { allowed: true, branchId: validReq, mode };
  }

  if (mode === "SINGLE") {
    const assigned =
      cleanAllowed[0] ||
      (cleanPrimary && cleanPrimary.toUpperCase() !== "ALL" && cleanPrimary !== "1" ? cleanPrimary : null);
    if (cleanReq && cleanReq.toUpperCase() !== "ALL" && cleanReq !== "1" && cleanReq !== assigned) {
      return { allowed: false, branchId: assigned, mode };
    }
    return { allowed: true, branchId: assigned, mode };
  }

  // MULTI_SPECIFIC
  const fallbackBranch =
    cleanPrimary && cleanAllowed.includes(cleanPrimary) ? cleanPrimary : cleanAllowed[0] || null;
  if (!cleanReq || cleanReq === "1") {
    return { allowed: true, branchId: fallbackBranch, mode };
  }
  if (cleanReq.toUpperCase() === "ALL" || !cleanAllowed.includes(cleanReq)) {
    return { allowed: false, branchId: fallbackBranch, mode };
  }
  return { allowed: true, branchId: cleanReq, mode };
}
