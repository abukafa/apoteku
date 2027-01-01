import { db, schema } from "@apoteku/db";
import { and, desc, eq, sql } from "drizzle-orm";
import {
  calculateDiscountAmount,
  evaluateBillingGraceStatus,
  evaluateBranchQuota,
  evaluateUserQuota
} from "@apoteku/core";
import type { ConsoleActor } from "./console.service.js";

export async function listBillingVouchers() {
  return db.select().from(schema.billingVouchers).orderBy(desc(schema.billingVouchers.createdAt));
}

export async function createBillingVoucher(
  actor: ConsoleActor,
  body: {
    code: string;
    description?: string;
    discountType: string;
    discountValue: number;
    duration?: string;
    maxUses?: number;
    expiresAt?: string | null;
  }
) {
  const cleanCode = body.code.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, "");
  if (!cleanCode) throw new Error("Kode voucher wajib diisi.");

  const [created] = await db
    .insert(schema.billingVouchers)
    .values({
      code: cleanCode,
      description: body.description?.trim() || null,
      discountType: body.discountType === "FIXED" ? "FIXED" : "PERCENT",
      discountValue: String(Math.max(0, Number(body.discountValue) || 0)),
      duration: body.duration || "FIRST_MONTH",
      maxUses: Math.max(0, Number(body.maxUses) || 0),
      expiresAt: body.expiresAt ? new Date(body.expiresAt) : null,
      isActive: true
    })
    .returning();

  await db.insert(schema.platformAuditLogs).values({
    actorUserId: actor.userId || null,
    actorRole: actor.role,
    action: "VOUCHER_CREATE",
    metadata: { code: cleanCode, discountType: body.discountType, discountValue: body.discountValue }
  });

  return created;
}

export async function toggleBillingVoucher(voucherId: string, isActive: boolean) {
  const [updated] = await db
    .update(schema.billingVouchers)
    .set({ isActive })
    .where(eq(schema.billingVouchers.id, voucherId))
    .returning();
  if (!updated) throw new Error("Voucher tidak ditemukan.");
  return updated;
}

export async function deleteBillingVoucher(actor: ConsoleActor, voucherId: string) {
  const [deleted] = await db
    .delete(schema.billingVouchers)
    .where(eq(schema.billingVouchers.id, voucherId))
    .returning();
  if (!deleted) throw new Error("Voucher tidak ditemukan.");

  await db.insert(schema.platformAuditLogs).values({
    actorUserId: actor.userId || null,
    actorRole: actor.role,
    action: "VOUCHER_DELETE",
    metadata: { voucherId, code: deleted.code }
  });

  return deleted;
}

export async function validateVoucherForAmount(code: string, baseAmount: number) {
  const cleanCode = code.trim().toUpperCase();
  if (!cleanCode) throw new Error("Masukkan kode voucher.");

  const [v] = await db
    .select()
    .from(schema.billingVouchers)
    .where(and(eq(schema.billingVouchers.code, cleanCode), eq(schema.billingVouchers.isActive, true)))
    .limit(1);

  if (!v) throw new Error(`Kode voucher "${cleanCode}" tidak ditemukan atau tidak aktif.`);
  if (v.expiresAt && new Date(v.expiresAt).getTime() < Date.now()) {
    throw new Error(`Kode voucher "${cleanCode}" sudah kedaluwarsa.`);
  }
  if (v.maxUses > 0 && v.usedCount >= v.maxUses) {
    throw new Error(`Kuota penggunaan voucher "${cleanCode}" sudah habis.`);
  }

  const discountAmount = calculateDiscountAmount(baseAmount, v.discountType, v.discountValue);
  return {
    voucher: v,
    discountAmount,
    finalAmount: Math.max(0, baseAmount - discountAmount)
  };
}

export async function getTenantSubscriptionGuardStatus(tenantId: string) {
  if (!tenantId) {
    return {
      lockState: "NORMAL" as const,
      daysOverdue: 0,
      graceRemainingDays: 3,
      daysUntilDue: null as number | null,
      dueDate: null as string | null,
      warnings: [] as string[]
    };
  }

  const [[sub], [{ branchCount }], [{ userCount }], [oldestUnpaid]] = await Promise.all([
    db
      .select({
        status: schema.tenantSubscriptions.status,
        maxBranches: schema.tenantSubscriptions.maxBranches,
        maxUsers: schema.tenantSubscriptions.maxUsers,
        userQuotaPerBranch: schema.tenantSubscriptions.userQuotaPerBranch,
        currentPeriodEnd: schema.tenantSubscriptions.currentPeriodEnd,
        minBranches: schema.subscriptionPlans.minBranches
      })
      .from(schema.tenantSubscriptions)
      .innerJoin(schema.subscriptionPlans, eq(schema.tenantSubscriptions.planId, schema.subscriptionPlans.id))
      .where(eq(schema.tenantSubscriptions.tenantId, tenantId))
      .limit(1),
    db.select({ branchCount: sql<number>`count(*)::int` }).from(schema.branches).where(eq(schema.branches.tenantId, tenantId)),
    db
      .select({ userCount: sql<number>`count(*)::int` })
      .from(schema.users)
      .where(and(eq(schema.users.tenantId, tenantId), eq(schema.users.isActive, true))),
    db
      .select({ dueDate: schema.billingInvoices.dueDate, createdAt: schema.billingInvoices.createdAt })
      .from(schema.billingInvoices)
      .where(and(eq(schema.billingInvoices.tenantId, tenantId), eq(schema.billingInvoices.status, "UNPAID")))
      .orderBy(schema.billingInvoices.createdAt)
      .limit(1)
  ]);

  if (!sub) {
    return {
      lockState: "NORMAL" as const,
      daysOverdue: 0,
      graceRemainingDays: 3,
      daysUntilDue: null as number | null,
      dueDate: null as string | null,
      warnings: [] as string[]
    };
  }

  // Prioritaskan dueDate pada invoice UNPAID -> fallback ke currentPeriodEnd langganan (JANGAN fallback ke createdAt invoice!)
  const dueRef = oldestUnpaid ? (oldestUnpaid.dueDate || sub.currentPeriodEnd || null) : null;
  const grace = evaluateBillingGraceStatus(dueRef, sub.status, 3, new Date(), 3);

  const warnings: string[] = [];
  const branchQuota = evaluateBranchQuota(branchCount, sub.maxBranches);
  const userQuota = evaluateUserQuota({
    usedUsers: userCount,
    branchCount: Math.max(1, branchCount),
    maxUsers: sub.maxUsers,
    userQuotaPerBranch: sub.userQuotaPerBranch
  });

  if (sub.minBranches > 1 && branchCount < sub.minBranches) {
    warnings.push(`Cabang aktif (${branchCount}) masih di bawah syarat minimal paket (${sub.minBranches} cabang).`);
  }
  if (branchQuota.isAtLimit) {
    warnings.push(`Kuota cabang penuh (${branchQuota.used}/${branchQuota.max}).`);
  }
  if (userQuota.isAtLimit) {
    warnings.push(`Kuota user penuh (${userQuota.used}/${userQuota.max}).`);
  }

  return {
    lockState: grace.state,
    daysOverdue: grace.daysOverdue,
    graceRemainingDays: grace.graceRemainingDays,
    daysUntilDue: grace.daysUntilDue,
    dueDate: dueRef ? new Date(dueRef).toISOString() : null,
    warnings
  };
}
