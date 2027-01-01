import { db, schema } from "@apoteku/db";
import { and, asc, eq, inArray } from "drizzle-orm";
import { normalizeAllowedBranchIds } from "@apoteku/core";

export interface AllowedBranchRecord {
  id: string;
  code: string;
  name: string;
  isDefault: boolean;
}

const allowedBranchIdsCache = new Map<string, { ids: string[]; ts: number }>();
const CACHE_TTL_MS = 15000;

export function invalidateUserBranchesCache(userId?: string) {
  if (userId) {
    allowedBranchIdsCache.delete(userId);
  } else {
    allowedBranchIdsCache.clear();
  }
}

/**
 * Fetches ordered allowed branches for a user from `user_branches` joined with `branches`.
 */
export async function getUserAllowedBranches(userId: string): Promise<AllowedBranchRecord[]> {
  if (!userId) return [];
  const rows = await db
    .select({
      id: schema.branches.id,
      code: schema.branches.code,
      name: schema.branches.name,
      isDefault: schema.userBranches.isDefault
    })
    .from(schema.userBranches)
    .innerJoin(schema.branches, eq(schema.userBranches.branchId, schema.branches.id))
    .where(eq(schema.userBranches.userId, userId))
    .orderBy(asc(schema.branches.code));

  return rows.map((r) => ({
    id: r.id,
    code: r.code,
    name: r.name,
    isDefault: Boolean(r.isDefault)
  }));
}

/**
 * Cached lookup of allowed branch UUIDs for middleware/guard enforcement.
 */
export async function getUserAllowedBranchIds(userId: string): Promise<string[]> {
  if (!userId) return [];
  const cached = allowedBranchIdsCache.get(userId);
  const now = Date.now();
  if (cached && now - cached.ts < CACHE_TTL_MS) {
    return cached.ids;
  }

  const rows = await db
    .select({ branchId: schema.userBranches.branchId })
    .from(schema.userBranches)
    .where(eq(schema.userBranches.userId, userId));

  const ids = normalizeAllowedBranchIds(rows.map((r) => r.branchId));
  allowedBranchIdsCache.set(userId, { ids, ts: now });
  return ids;
}

/**
 * Validates and replaces `user_branches` assignments inside a DB transaction.
 * When `allowedBranchIds` has fewer than 2 entries, clears `user_branches` (falls back to `users.branchId` SINGLE/ALL).
 */
export async function syncUserAllowedBranches(
  txOrDb: any,
  tenantId: string,
  userId: string,
  defaultBranchId: string | null,
  rawAllowedBranchIds?: readonly string[] | null
): Promise<string[]> {
  const cleanIds = normalizeAllowedBranchIds(rawAllowedBranchIds);
  await txOrDb.delete(schema.userBranches).where(eq(schema.userBranches.userId, userId));

  if (cleanIds.length < 2) {
    invalidateUserBranchesCache(userId);
    return [];
  }

  // Verify all requested branches belong to the same tenant
  const validBranches = await txOrDb
    .select({ id: schema.branches.id })
    .from(schema.branches)
    .where(and(eq(schema.branches.tenantId, tenantId), inArray(schema.branches.id, cleanIds)));

  if (validBranches.length !== cleanIds.length) {
    throw new Error("Sebagian cabang penugasan tidak ditemukan atau bukan milik tenant ini.");
  }

  const effectiveDefault =
    defaultBranchId && cleanIds.includes(defaultBranchId) ? defaultBranchId : cleanIds[0];

  await txOrDb.insert(schema.userBranches).values(
    cleanIds.map((bId) => ({
      tenantId,
      userId,
      branchId: bId,
      isDefault: bId === effectiveDefault
    }))
  );

  invalidateUserBranchesCache(userId);
  return cleanIds;
}
