import { db, schema } from "@apoteku/db";
import { eq, inArray, sql } from "drizzle-orm";
import {
  calculateSubscriptionPricing,
  normalizeSubscriptionDiscount
} from "@apoteku/core";
import type { ConsoleActor } from "./console.service.js";
import { getQrisBillingConfig } from "./console-billing-qris.service.js";

export async function createSubscriptionPlan(
  actor: ConsoleActor,
  body: {
    code: string;
    name: string;
    billingCycle: string;
    pricingModel?: string;
    price: number;
    minBranches?: number;
    maxBranches: number;
    maxUsers?: number;
    userQuotaPerBranch?: number;
    trialDays?: number;
  }
) {
  const cleanCode = body.code
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_]/g, "_");
  if (!cleanCode) throw new Error("Kode paket wajib diisi.");

  const pricingModel = String(body.pricingModel || "FLAT").toUpperCase() === "PER_BRANCH" ? "PER_BRANCH" : "FLAT";
  const minBranches = Math.max(1, Number(body.minBranches ?? 1));
  const maxBranches = Math.max(0, Number(body.maxBranches ?? 1));
  const maxUsers = Math.max(0, Number(body.maxUsers ?? 3));
  const userQuotaPerBranch = Math.max(0, Number(body.userQuotaPerBranch ?? 0));

  const [created] = await db
    .insert(schema.subscriptionPlans)
    .values({
      code: cleanCode,
      name: body.name.trim(),
      billingCycle: body.billingCycle.toUpperCase(),
      pricingModel,
      price: String(Math.max(0, Number(body.price) || 0)),
      minBranches,
      maxBranches,
      maxUsers,
      userQuotaPerBranch,
      trialDays: Math.max(0, Number(body.trialDays) || 0),
      isActive: true
    })
    .returning();

  await db.insert(schema.platformAuditLogs).values({
    actorUserId: actor.userId || null,
    actorRole: actor.role,
    action: "PLAN_CREATE",
    metadata: { code: cleanCode, pricingModel, price: body.price, maxBranches, maxUsers, userQuotaPerBranch }
  });

  return created;
}

export async function updateSubscriptionPlan(
  actor: ConsoleActor,
  planId: string,
  body: {
    name?: string;
    pricingModel?: string;
    price?: number;
    minBranches?: number;
    maxBranches?: number;
    maxUsers?: number;
    userQuotaPerBranch?: number;
    trialDays?: number;
    isActive?: boolean;
  }
) {
  const [updated] = await db
    .update(schema.subscriptionPlans)
    .set({
      ...(body.name !== undefined ? { name: body.name.trim() } : {}),
      ...(body.pricingModel !== undefined
        ? { pricingModel: String(body.pricingModel).toUpperCase() === "PER_BRANCH" ? "PER_BRANCH" : "FLAT" }
        : {}),
      ...(body.price !== undefined ? { price: String(Math.max(0, Number(body.price) || 0)) } : {}),
      ...(body.minBranches !== undefined ? { minBranches: Math.max(1, Number(body.minBranches) || 1) } : {}),
      ...(body.maxBranches !== undefined ? { maxBranches: Math.max(0, Number(body.maxBranches) || 0) } : {}),
      ...(body.maxUsers !== undefined ? { maxUsers: Math.max(0, Number(body.maxUsers) || 0) } : {}),
      ...(body.userQuotaPerBranch !== undefined
        ? { userQuotaPerBranch: Math.max(0, Number(body.userQuotaPerBranch) || 0) }
        : {}),
      ...(body.trialDays !== undefined ? { trialDays: Math.max(0, Number(body.trialDays) || 0) } : {}),
      ...(body.isActive !== undefined ? { isActive: body.isActive } : {})
    })
    .where(eq(schema.subscriptionPlans.id, planId))
    .returning();

  if (!updated) throw new Error("Paket langganan tidak ditemukan.");

  await db.insert(schema.platformAuditLogs).values({
    actorUserId: actor.userId || null,
    actorRole: actor.role,
    action: "PLAN_UPDATE",
    metadata: { planId, ...body }
  });

  return updated;
}

/**
 * Mengatur atau membatalkan diskon / voucher langsung pada langganan tenant (manual oleh Superadmin).
 */
export async function updateTenantSubscriptionDiscount(
  actor: ConsoleActor,
  tenantId: string,
  body: {
    discountType: string;
    discountValue: number;
    voucherCode?: string | null;
    discountNotes?: string | null;
  }
) {
  const [sub] = await db
    .select({ id: schema.tenantSubscriptions.id })
    .from(schema.tenantSubscriptions)
    .where(eq(schema.tenantSubscriptions.tenantId, tenantId))
    .limit(1);

  if (!sub) {
    throw new Error("Data langganan tenant tidak ditemukan.");
  }

  const normalized = normalizeSubscriptionDiscount(body);

  const [updated] = await db
    .update(schema.tenantSubscriptions)
    .set({
      discountType: normalized.discountType,
      discountValue: String(normalized.discountValue),
      voucherCode: normalized.voucherCode,
      discountNotes: normalized.discountNotes,
      updatedAt: new Date()
    })
    .where(eq(schema.tenantSubscriptions.id, sub.id))
    .returning();

  await db.insert(schema.platformAuditLogs).values({
    actorUserId: actor.userId || null,
    actorRole: actor.role,
    action: "SUBSCRIPTION_DISCOUNT_UPDATE",
    targetTenantId: tenantId,
    metadata: { ...normalized }
  });

  return updated;
}

/**
 * Menerbitkan tagihan otomatis untuk langganan MONTHLY/ANNUAL yang mendekati atau melewati jatuh tempo.
 * Memperhitungkan jadwal downgrade (`scheduledPlanId`), tarif PER_BRANCH (Pro), dan diskon/voucher aktif.
 */
export async function generateDueRenewalInvoices(actor?: ConsoleActor) {
  const cfg = await getQrisBillingConfig();
  const horizonMs = cfg.billingAutoGenerateDaysBefore * 24 * 60 * 60 * 1000;
  const horizonDate = new Date(Date.now() + horizonMs);

  const subs = await db
    .select({
      id: schema.tenantSubscriptions.id,
      tenantId: schema.tenantSubscriptions.tenantId,
      planId: schema.tenantSubscriptions.planId,
      scheduledPlanId: schema.tenantSubscriptions.scheduledPlanId,
      status: schema.tenantSubscriptions.status,
      autoRenew: schema.tenantSubscriptions.autoRenew,
      currentPeriodEnd: schema.tenantSubscriptions.currentPeriodEnd,
      discountType: schema.tenantSubscriptions.discountType,
      discountValue: schema.tenantSubscriptions.discountValue,
      voucherCode: schema.tenantSubscriptions.voucherCode,
      planName: schema.subscriptionPlans.name,
      billingCycle: schema.subscriptionPlans.billingCycle,
      pricingModel: schema.subscriptionPlans.pricingModel,
      price: schema.subscriptionPlans.price,
      branchCount: sql<number>`(SELECT count(*)::int FROM branches b WHERE b.tenant_id = ${schema.tenantSubscriptions.tenantId})`
    })
    .from(schema.tenantSubscriptions)
    .innerJoin(schema.subscriptionPlans, eq(schema.tenantSubscriptions.planId, schema.subscriptionPlans.id))
    .where(eq(schema.tenantSubscriptions.autoRenew, true));

  const openInvoices = await db
    .select({ tenantId: schema.billingInvoices.tenantId })
    .from(schema.billingInvoices)
    .where(inArray(schema.billingInvoices.status, ["UNPAID", "PENDING_VERIFICATION"]));

  const tenantsWithOpenInvoice = new Set(openInvoices.map((i) => i.tenantId));
  let generatedCount = 0;

  for (const s of subs) {
    let targetPlanId = s.planId;
    let targetPlanName = s.planName;
    let cycle = String(s.billingCycle || "").toUpperCase();
    let targetPricingModel = s.pricingModel;
    let targetPrice = s.price;

    if (s.scheduledPlanId) {
      const [schedPlan] = await db
        .select()
        .from(schema.subscriptionPlans)
        .where(eq(schema.subscriptionPlans.id, s.scheduledPlanId))
        .limit(1);
      if (schedPlan) {
        targetPlanId = schedPlan.id;
        targetPlanName = schedPlan.name;
        cycle = String(schedPlan.billingCycle || "").toUpperCase();
        targetPricingModel = schedPlan.pricingModel;
        targetPrice = schedPlan.price;
      }
    }

    if (cycle !== "MONTHLY" && cycle !== "ANNUAL") continue;
    if (tenantsWithOpenInvoice.has(s.tenantId)) continue;

    const isDue = !s.currentPeriodEnd || new Date(s.currentPeriodEnd) <= horizonDate;
    if (!isDue) continue;

    const pricing = calculateSubscriptionPricing({
      billingCycle: cycle,
      unitPrice: targetPrice,
      pricingModel: targetPricingModel,
      branchCount: Number(s.branchCount || 1),
      discountType: s.discountType,
      discountValue: s.discountValue
    });

    if (pricing.finalAmount <= 0) continue;

    const branchSuffix = targetPricingModel === "PER_BRANCH" ? ` (${pricing.billableBranches} cabang)` : "";
    const discountSuffix =
      pricing.discountAmount > 0
        ? ` • Diskon ${s.voucherCode ? `[${s.voucherCode}] ` : ""}Rp ${pricing.discountAmount.toLocaleString("id-ID")}`
        : "";

    const invNo = `INV-REN-${new Date().toISOString().slice(0, 10).replace(/-/g, "")}-${Math.floor(1000 + Math.random() * 9000)}`;
    const invoiceDueDate = s.currentPeriodEnd ? new Date(s.currentPeriodEnd) : null;
    await db.insert(schema.billingInvoices).values({
      tenantId: s.tenantId,
      subscriptionId: s.id,
      invoiceNo: invNo,
      baseAmount: String(pricing.baseAmount),
      discountAmount: String(pricing.discountAmount),
      voucherCode: s.voucherCode || null,
      amount: String(pricing.finalAmount),
      status: "UNPAID",
      dueDate: invoiceDueDate,
      paymentMethod: "QRIS",
      paymentChannel: "QRIS",
      gatewayRef: `PLAN:${targetPlanId}`,
      notes: `Tagihan perpanjangan otomatis (${targetPlanName}${branchSuffix}${discountSuffix})`
    });
    tenantsWithOpenInvoice.add(s.tenantId);
    generatedCount++;
  }

  if (actor && generatedCount > 0) {
    await db.insert(schema.platformAuditLogs).values({
      actorUserId: actor.userId || null,
      actorRole: actor.role,
      action: "BILLING_AUTO_GENERATE",
      metadata: { generatedCount }
    });
  }

  return { generatedCount };
}
