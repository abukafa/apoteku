import { db, schema } from "@apoteku/db";
import { and, eq, inArray, sql } from "drizzle-orm";
import {
  calculateSubscriptionPricing,
  generateDynamicQris,
  normalizeSubscriptionDiscount
} from "@apoteku/core";
import { invalidateTenantStatusCache } from "../../middleware/tenant.js";
import type { ConsoleActor } from "./console.service.js";

function isSuperAdmin(actor: ConsoleActor): boolean {
  return actor.role.toUpperCase() === "SUPERADMIN";
}

async function resolveActorTenantId(actor: ConsoleActor): Promise<string | null> {
  if (actor.userId) {
    const [u] = await db
      .select({ tenantId: schema.users.tenantId })
      .from(schema.users)
      .where(eq(schema.users.id, actor.userId))
      .limit(1);
    if (u?.tenantId) return u.tenantId;
  }
  return actor.tenantId || null;
}

export function computeNextPeriodEnd(
  billingCycle: string,
  fromDate = new Date(),
  trialDays = 3
): Date | null {
  const cycle = String(billingCycle || "").toUpperCase();
  if (cycle === "LIFETIME") return null;
  const end = new Date(fromDate.getTime());
  if (cycle === "ANNUAL") {
    end.setDate(end.getDate() + 365);
    return end;
  }
  if (cycle === "TRIAL") {
    end.setDate(end.getDate() + Math.max(1, Number(trialDays) || 3));
    return end;
  }
  end.setDate(end.getDate() + 30);
  return end;
}

export async function createSubscriptionPlan(
  actor: ConsoleActor,
  body: {
    code: string;
    name: string;
    billingCycle: string;
    pricingModel?: string;
    price: number;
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

export async function getQrisBillingConfig() {
  const [row] = await db
    .select()
    .from(schema.platformSettings)
    .where(eq(schema.platformSettings.id, "global"))
    .limit(1);

  return {
    qrisConfigured: Boolean(row?.qrisStaticPayload && row.qrisStaticPayload.trim().length > 20),
    qrisStaticPayload: row?.qrisStaticPayload || "",
    qrisMerchantName: row?.qrisMerchantName || "APOTEKU INDONESIA",
    billingAutoGenerateDaysBefore: row?.billingAutoGenerateDaysBefore ?? 7
  };
}

export async function updateQrisBillingConfig(
  actor: ConsoleActor,
  body: {
    qrisStaticPayload: string;
    qrisMerchantName?: string;
    billingAutoGenerateDaysBefore?: number;
  }
) {
  const payload = body.qrisStaticPayload.trim();
  if (payload) {
    generateDynamicQris(payload, 10000);
  }

  await db
    .insert(schema.platformSettings)
    .values({
      id: "global",
      qrisStaticPayload: payload || null,
      qrisMerchantName: body.qrisMerchantName?.trim() || "APOTEKU INDONESIA",
      billingAutoGenerateDaysBefore: Math.max(1, Math.min(30, Number(body.billingAutoGenerateDaysBefore) || 7)),
      updatedBy: actor.userId || null,
      updatedAt: new Date()
    })
    .onConflictDoUpdate({
      target: schema.platformSettings.id,
      set: {
        qrisStaticPayload: payload || null,
        qrisMerchantName: body.qrisMerchantName?.trim() || "APOTEKU INDONESIA",
        billingAutoGenerateDaysBefore: Math.max(
          1,
          Math.min(30, Number(body.billingAutoGenerateDaysBefore) || 7)
        ),
        updatedBy: actor.userId || null,
        updatedAt: new Date()
      }
    });

  return getQrisBillingConfig();
}

export async function getInvoiceDynamicQris(actor: ConsoleActor, invoiceId: string) {
  const [inv] = await db
    .select()
    .from(schema.billingInvoices)
    .where(eq(schema.billingInvoices.id, invoiceId))
    .limit(1);
  if (!inv) throw new Error("Invoice tidak ditemukan.");

  if (!isSuperAdmin(actor)) {
    const ownTenantId = await resolveActorTenantId(actor);
    if (ownTenantId !== inv.tenantId) throw new Error("FORBIDDEN_TENANT_SCOPE");
  }

  const cfg = await getQrisBillingConfig();
  if (!cfg.qrisConfigured) {
    return {
      invoiceNo: inv.invoiceNo,
      amount: Number(inv.amount || 0),
      qrisConfigured: false,
      dynamicQris: null,
      merchantName: cfg.qrisMerchantName
    };
  }

  const dynamicQris = generateDynamicQris(cfg.qrisStaticPayload, Number(inv.amount || 0));
  return {
    invoiceNo: inv.invoiceNo,
    amount: Number(inv.amount || 0),
    qrisConfigured: true,
    dynamicQris,
    merchantName: cfg.qrisMerchantName
  };
}

export async function requestPlanUpgrade(
  actor: ConsoleActor,
  body: { tenantId?: string; planId: string; paymentMethod?: string }
) {
  const superAdmin = isSuperAdmin(actor);
  const targetTenantId = superAdmin ? body.tenantId : await resolveActorTenantId(actor);
  if (!targetTenantId) {
    throw new Error("Tenant tujuan tidak ditemukan.");
  }

  const [plan] = await db
    .select()
    .from(schema.subscriptionPlans)
    .where(and(eq(schema.subscriptionPlans.id, body.planId), eq(schema.subscriptionPlans.isActive, true)))
    .limit(1);
  if (!plan) throw new Error("Paket langganan tidak ditemukan atau tidak aktif.");

  const [[sub], [{ branchCount }]] = await Promise.all([
    db
      .select()
      .from(schema.tenantSubscriptions)
      .where(eq(schema.tenantSubscriptions.tenantId, targetTenantId))
      .limit(1),
    db
      .select({ branchCount: sql<number>`count(*)::int` })
      .from(schema.branches)
      .where(eq(schema.branches.tenantId, targetTenantId))
  ]);

  const pricing = calculateSubscriptionPricing({
    billingCycle: plan.billingCycle,
    unitPrice: plan.price,
    pricingModel: plan.pricingModel,
    branchCount,
    discountType: sub?.discountType || "NONE",
    discountValue: sub?.discountValue || 0
  });

  if (pricing.finalAmount <= 0) {
    if (String(plan.billingCycle || "").toUpperCase() === "TRIAL" && sub && !superAdmin) {
      throw new Error("Masa uji coba gratis hanya berlaku satu kali saat pendaftaran awal apotek.");
    }
    if (sub) {
      const nextEnd = computeNextPeriodEnd(plan.billingCycle, new Date(), plan.trialDays || 3);
      await db
        .update(schema.tenantSubscriptions)
        .set({
          planId: plan.id,
          maxBranches: plan.maxBranches,
          maxUsers: plan.maxUsers,
          userQuotaPerBranch: plan.userQuotaPerBranch,
          status: plan.billingCycle === "TRIAL" ? "TRIAL" : "ACTIVE",
          currentPeriodStart: new Date(),
          currentPeriodEnd: nextEnd,
          updatedAt: new Date()
        })
        .where(eq(schema.tenantSubscriptions.id, sub.id));
      invalidateTenantStatusCache(targetTenantId);
    }
    return {
      activatedImmediately: true,
      invoice: null,
      dynamicQris: null,
      pricing
    };
  }

  const targetGatewayRef = `PLAN:${plan.id}`;
  const existingUnpaidInvoices = await db
    .select()
    .from(schema.billingInvoices)
    .where(
      and(
        eq(schema.billingInvoices.tenantId, targetTenantId),
        eq(schema.billingInvoices.status, "UNPAID")
      )
    );

  // Re-use existing UNPAID invoice for the exact same plan and amount (prevents duplicate rows on modal close/reopen)
  const matchingUnpaid = existingUnpaidInvoices.find(
    (inv) => inv.gatewayRef === targetGatewayRef && Number(inv.amount || 0) === pricing.finalAmount
  );

  const cfg = await getQrisBillingConfig();
  if (matchingUnpaid) {
    const dynamicQris = cfg.qrisConfigured
      ? generateDynamicQris(cfg.qrisStaticPayload, Number(matchingUnpaid.amount || 0))
      : null;
    return {
      activatedImmediately: false,
      reusedExistingInvoice: true,
      invoice: matchingUnpaid,
      dynamicQris,
      pricing,
      qrisConfigured: cfg.qrisConfigured,
      merchantName: cfg.qrisMerchantName
    };
  }

  // Cancel stale UNPAID upgrade invoices from previous plan selections before issuing the new one
  const staleUpgradeIds = existingUnpaidInvoices
    .filter((inv) => inv.gatewayRef && inv.gatewayRef.startsWith("PLAN:"))
    .map((inv) => inv.id);
  if (staleUpgradeIds.length > 0) {
    await db
      .update(schema.billingInvoices)
      .set({ status: "EXPIRED" })
      .where(inArray(schema.billingInvoices.id, staleUpgradeIds));
  }

  const branchSuffix = plan.pricingModel === "PER_BRANCH" ? ` (${pricing.billableBranches} cabang)` : "";
  const discountSuffix =
    pricing.discountAmount > 0
      ? ` • Diskon ${sub?.voucherCode ? `[${sub.voucherCode}] ` : ""}Rp ${pricing.discountAmount.toLocaleString("id-ID")}`
      : "";

  const invNo = `INV-UPG-${new Date().toISOString().slice(0, 10).replace(/-/g, "")}-${Math.floor(1000 + Math.random() * 9000)}`;
  const [invoice] = await db
    .insert(schema.billingInvoices)
    .values({
      tenantId: targetTenantId,
      subscriptionId: sub?.id || null,
      invoiceNo: invNo,
      baseAmount: String(pricing.baseAmount),
      discountAmount: String(pricing.discountAmount),
      voucherCode: sub?.voucherCode || null,
      amount: String(pricing.finalAmount),
      status: "UNPAID",
      paymentMethod: body.paymentMethod || "QRIS",
      gatewayRef: targetGatewayRef,
      notes: `Upgrade / Perpanjangan paket ${plan.name}${branchSuffix}${discountSuffix}`
    })
    .returning();

  const dynamicQris = cfg.qrisConfigured
    ? generateDynamicQris(cfg.qrisStaticPayload, pricing.finalAmount)
    : null;

  return {
    activatedImmediately: false,
    invoice,
    dynamicQris,
    pricing,
    qrisConfigured: cfg.qrisConfigured,
    merchantName: cfg.qrisMerchantName
  };
}

/**
 * Menerbitkan tagihan otomatis untuk langganan MONTHLY/ANNUAL yang mendekati atau melewati jatuh tempo.
 * Memperhitungkan tarif PER_BRANCH (Pro) dan diskon/voucher aktif pada tenant_subscriptions.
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
    const cycle = String(s.billingCycle || "").toUpperCase();
    if (cycle !== "MONTHLY" && cycle !== "ANNUAL") continue;
    if (tenantsWithOpenInvoice.has(s.tenantId)) continue;

    const isDue = !s.currentPeriodEnd || new Date(s.currentPeriodEnd) <= horizonDate;
    if (!isDue) continue;

    const pricing = calculateSubscriptionPricing({
      billingCycle: cycle,
      unitPrice: s.price,
      pricingModel: s.pricingModel,
      branchCount: Number(s.branchCount || 1),
      discountType: s.discountType,
      discountValue: s.discountValue
    });

    if (pricing.finalAmount <= 0) continue;

    const branchSuffix = s.pricingModel === "PER_BRANCH" ? ` (${pricing.billableBranches} cabang)` : "";
    const discountSuffix =
      pricing.discountAmount > 0
        ? ` • Diskon ${s.voucherCode ? `[${s.voucherCode}] ` : ""}Rp ${pricing.discountAmount.toLocaleString("id-ID")}`
        : "";

    const invNo = `INV-REN-${new Date().toISOString().slice(0, 10).replace(/-/g, "")}-${Math.floor(1000 + Math.random() * 9000)}`;
    await db.insert(schema.billingInvoices).values({
      tenantId: s.tenantId,
      subscriptionId: s.id,
      invoiceNo: invNo,
      baseAmount: String(pricing.baseAmount),
      discountAmount: String(pricing.discountAmount),
      voucherCode: s.voucherCode || null,
      amount: String(pricing.finalAmount),
      status: "UNPAID",
      paymentMethod: "QRIS",
      gatewayRef: `PLAN:${s.planId}`,
      notes: `Tagihan perpanjangan otomatis (${s.planName}${branchSuffix}${discountSuffix})`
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
