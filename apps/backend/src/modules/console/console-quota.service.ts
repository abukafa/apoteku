import { db, schema } from "@apoteku/db";
import { and, eq, sql } from "drizzle-orm";
import { evaluateBranchQuota, evaluateUserQuota } from "@apoteku/core";

/**
 * Validasi kuota cabang (maxBranches) sebelum membuat cabang baru.
 * Nilai maxBranches <= 0 (paket Pro) mengizinkan cabang tanpa batas (unlimited).
 */
export async function assertTenantBranchQuota(
  tenantId: string,
  txOrDb: any = db
): Promise<{ allowed: boolean; error?: string }> {
  const [tenantRow] = await txOrDb
    .select({ isActive: schema.tenants.isActive })
    .from(schema.tenants)
    .where(eq(schema.tenants.id, tenantId))
    .limit(1);

  if (!tenantRow || !tenantRow.isActive) {
    return { allowed: false, error: "Tenant tidak aktif atau tidak ditemukan." };
  }

  const [{ branchCount }] = await txOrDb
    .select({ branchCount: sql<number>`count(*)::int` })
    .from(schema.branches)
    .where(eq(schema.branches.tenantId, tenantId));

  const [sub] = await txOrDb
    .select({
      maxBranches: schema.tenantSubscriptions.maxBranches,
      status: schema.tenantSubscriptions.status
    })
    .from(schema.tenantSubscriptions)
    .where(eq(schema.tenantSubscriptions.tenantId, tenantId))
    .limit(1);

  if (sub && String(sub.status || "").toUpperCase() === "SUSPENDED") {
    return {
      allowed: false,
      error: "Langganan apotek sedang SUSPENDED. Selesaikan tagihan di Console sebelum menambah cabang."
    };
  }

  if (!sub || sub.maxBranches <= 0) {
    return { allowed: true };
  }

  const quota = evaluateBranchQuota(branchCount, sub.maxBranches);
  if (quota.isAtLimit) {
    return {
      allowed: false,
      error: `Kuota cabang paket Anda sudah penuh (${quota.used}/${quota.max}). Upgrade ke Growth (maks 5 cabang) atau Pro (unlimited) di Console.`
    };
  }
  return { allowed: true };
}

/**
 * Validasi kuota user sub-akun tenant berdasarkan paket:
 * - Starter: maks 3 user
 * - Growth: maks 15 user
 * - Pro: 3 user per cabang aktif (3 * branchCount)
 */
export async function assertTenantUserQuota(
  tenantId: string,
  txOrDb: any = db
): Promise<{ allowed: boolean; error?: string }> {
  const [tenantRow] = await txOrDb
    .select({ isActive: schema.tenants.isActive })
    .from(schema.tenants)
    .where(eq(schema.tenants.id, tenantId))
    .limit(1);

  if (!tenantRow || !tenantRow.isActive) {
    return { allowed: false, error: "Tenant tidak aktif atau tidak ditemukan." };
  }

  const [sub] = await txOrDb
    .select({
      status: schema.tenantSubscriptions.status,
      maxUsers: schema.tenantSubscriptions.maxUsers,
      userQuotaPerBranch: schema.tenantSubscriptions.userQuotaPerBranch
    })
    .from(schema.tenantSubscriptions)
    .where(eq(schema.tenantSubscriptions.tenantId, tenantId))
    .limit(1);

  if (sub && String(sub.status || "").toUpperCase() === "SUSPENDED") {
    return {
      allowed: false,
      error: "Langganan apotek sedang SUSPENDED. Selesaikan tagihan di Console sebelum menambah pengguna."
    };
  }

  if (!sub) return { allowed: true };

  const [[{ branchCount }], [{ activeUserCount }]] = await Promise.all([
    txOrDb
      .select({ branchCount: sql<number>`count(*)::int` })
      .from(schema.branches)
      .where(eq(schema.branches.tenantId, tenantId)),
    txOrDb
      .select({ activeUserCount: sql<number>`count(*)::int` })
      .from(schema.users)
      .where(and(eq(schema.users.tenantId, tenantId), eq(schema.users.isActive, true)))
  ]);

  const userQuota = evaluateUserQuota({
    usedUsers: activeUserCount,
    branchCount,
    maxUsers: sub.maxUsers,
    userQuotaPerBranch: sub.userQuotaPerBranch
  });

  if (userQuota.isAtLimit) {
    const scopeHint =
      userQuota.perBranchLimit > 0
        ? `(${userQuota.perBranchLimit} user/cabang × ${Math.max(1, branchCount)} cabang). Tambah cabang baru di paket Pro untuk memperluas kuota user.`
        : "Upgrade ke Growth (maks 15 user) atau Pro (3 user/cabang) di Console.";
    return {
      allowed: false,
      error: `Kuota user sub-akun penuh (${userQuota.used}/${userQuota.max}). ${scopeHint}`
    };
  }

  return { allowed: true };
}
