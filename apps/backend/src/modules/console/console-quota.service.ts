import { db, schema } from "@apoteku/db";
import { and, desc, eq, ilike, or, sql } from "drizzle-orm";
import { evaluateBranchQuota, evaluateUserQuota, getSubscriptionBadgeMeta } from "@apoteku/core";
import type { ConsoleActor } from "./console.service.js";
import { isSuperAdmin, resolveActorTenantId } from "./console-health.service.js";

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

export async function getBranchesQuotaOverview(actor: ConsoleActor, search?: string) {
  const superAdmin = isSuperAdmin(actor);
  const scopedTenantId = superAdmin ? null : await resolveActorTenantId(actor);
  const q = (search || "").trim();

  const conditions = [];
  if (scopedTenantId) conditions.push(eq(schema.tenants.id, scopedTenantId));
  if (q) {
    conditions.push(
      or(ilike(schema.tenants.name, `%${q}%`), ilike(schema.tenants.subdomain, `%${q}%`))
    );
  }

  const tenantRows = await db
    .select({
      id: schema.tenants.id,
      code: schema.tenants.code,
      name: schema.tenants.name,
      subdomain: schema.tenants.subdomain,
      planCode: schema.subscriptionPlans.code,
      planName: schema.subscriptionPlans.name,
      pricingModel: schema.subscriptionPlans.pricingModel,
      subscriptionStatus: schema.tenantSubscriptions.status,
      maxBranches: schema.tenantSubscriptions.maxBranches,
      maxUsers: schema.tenantSubscriptions.maxUsers,
      userQuotaPerBranch: schema.tenantSubscriptions.userQuotaPerBranch,
      userCount: sql<number>`(SELECT count(*)::int FROM users u WHERE u.tenant_id = ${schema.tenants.id} AND u.is_active = true)`
    })
    .from(schema.tenants)
    .leftJoin(schema.tenantSubscriptions, eq(schema.tenants.id, schema.tenantSubscriptions.tenantId))
    .leftJoin(schema.subscriptionPlans, eq(schema.tenantSubscriptions.planId, schema.subscriptionPlans.id))
    .where(conditions.length > 0 ? and(...conditions) : undefined)
    .orderBy(desc(schema.tenants.createdAt));

  const branchRows = await db
    .select({
      id: schema.branches.id,
      tenantId: schema.branches.tenantId,
      code: schema.branches.code,
      name: schema.branches.name,
      address: schema.branches.address,
      phone: schema.branches.phone,
      siaNumber: schema.branches.siaNumber,
      sipaNumber: schema.branches.sipaNumber
    })
    .from(schema.branches)
    .where(scopedTenantId ? eq(schema.branches.tenantId, scopedTenantId) : undefined)
    .orderBy(schema.branches.code);

  const branchesByTenant = new Map<string, typeof branchRows>();
  for (const b of branchRows) {
    const list = branchesByTenant.get(b.tenantId) || [];
    list.push(b);
    branchesByTenant.set(b.tenantId, list);
  }

  const items = tenantRows.map((t) => {
    const branches = branchesByTenant.get(t.id) || [];
    const maxBranches = t.maxBranches ?? 1;
    const quota = evaluateBranchQuota(branches.length, maxBranches);
    const userQuota = evaluateUserQuota({
      usedUsers: Number(t.userCount || 0),
      branchCount: branches.length || 1,
      maxUsers: Number(t.maxUsers ?? 3),
      userQuotaPerBranch: Number(t.userQuotaPerBranch ?? 0)
    });
    return {
      ...t,
      displaySubdomain: t.subdomain ? `${t.subdomain}.apoteku.id` : `${t.code.toLowerCase()}.apoteku.id`,
      badge: getSubscriptionBadgeMeta(t.subscriptionStatus || "ACTIVE"),
      quota,
      userQuota,
      isUnlimitedBranches: maxBranches <= 0,
      branches
    };
  });

  const totalBranches = items.reduce((acc, i) => acc + i.quota.used, 0);
  const totalQuota = items.reduce((acc, i) => acc + (i.quota.max > 0 ? i.quota.max : i.quota.used), 0);
  const unlimitedCount = items.filter((i) => i.isUnlimitedBranches).length;
  const atLimitCount = items.filter((i) => i.quota.isAtLimit).length;

  return {
    summary: {
      totalBranches,
      totalQuota,
      unlimitedCount,
      atLimitCount
    },
    items
  };
}
