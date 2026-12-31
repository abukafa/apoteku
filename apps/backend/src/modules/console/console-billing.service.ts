import { db, schema } from "@apoteku/db";
import { and, eq, inArray, sql } from "drizzle-orm";
import {
  calculateSubscriptionPricing,
  evaluatePlanTransition,
  validatePlanSelection
} from "@apoteku/core";
import { validateVoucherForAmount } from "./console-vouchers.service.js";
import { invalidateTenantStatusCache } from "../../middleware/tenant.js";
import type { ConsoleActor } from "./console.service.js";
import {
  attachPaymentChannelToInvoice,
  attachQrisToInvoice,
  getInvoiceDynamicQris,
  getQrisBillingConfig,
  handleMidtransWebhook,
  switchBillingInvoiceChannel,
  syncBillingInvoiceQrisStatus,
  updateQrisBillingConfig
} from "./console-billing-qris.service.js";
import {
  createSubscriptionPlan,
  generateDueRenewalInvoices,
  updateSubscriptionPlan,
  updateTenantSubscriptionDiscount
} from "./console-billing-plans.service.js";

export {
  createSubscriptionPlan,
  generateDueRenewalInvoices,
  getInvoiceDynamicQris,
  getQrisBillingConfig,
  handleMidtransWebhook,
  switchBillingInvoiceChannel,
  syncBillingInvoiceQrisStatus,
  updateQrisBillingConfig,
  updateSubscriptionPlan,
  updateTenantSubscriptionDiscount
};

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

export async function requestPlanUpgrade(
  actor: ConsoleActor,
  body: { tenantId?: string; planId: string; paymentMethod?: string; paymentChannel?: string; voucherCode?: string }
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

  const [[sub], [{ branchCount }], [{ userCount }]] = await Promise.all([
    db
      .select()
      .from(schema.tenantSubscriptions)
      .where(eq(schema.tenantSubscriptions.tenantId, targetTenantId))
      .limit(1),
    db
      .select({ branchCount: sql<number>`count(*)::int` })
      .from(schema.branches)
      .where(eq(schema.branches.tenantId, targetTenantId)),
    db
      .select({ userCount: sql<number>`count(*)::int` })
      .from(schema.users)
      .where(and(eq(schema.users.tenantId, targetTenantId), eq(schema.users.isActive, true)))
  ]);

  const selectionCheck = validatePlanSelection({
    branchCount,
    userCount,
    minBranches: plan.minBranches,
    maxBranches: plan.maxBranches,
    maxUsers: plan.maxUsers,
    userQuotaPerBranch: plan.userQuotaPerBranch
  });
  if (!selectionCheck.allowed) {
    throw new Error(selectionCheck.error || "Paket tidak sesuai dengan jumlah cabang/user aktif saat ini.");
  }

  let currentPlan: typeof schema.subscriptionPlans.$inferSelect | null = null;
  if (sub?.planId) {
    const [cp] = await db
      .select()
      .from(schema.subscriptionPlans)
      .where(eq(schema.subscriptionPlans.id, sub.planId))
      .limit(1);
    currentPlan = cp || null;
  }

  const pricing = calculateSubscriptionPricing({
    billingCycle: plan.billingCycle,
    unitPrice: plan.price,
    pricingModel: plan.pricingModel,
    branchCount,
    discountType: sub?.discountType || "NONE",
    discountValue: sub?.discountValue || 0
  });

  let appliedVoucherCode: string | null = null;
  let voucherDiscountAmount = 0;
  if (body.voucherCode && body.voucherCode.trim()) {
    const vRes = await validateVoucherForAmount(body.voucherCode, pricing.finalAmount);
    appliedVoucherCode = vRes.voucher.code;
    voucherDiscountAmount = vRes.discountAmount;
    pricing.discountAmount += voucherDiscountAmount;
    pricing.finalAmount = vRes.finalAmount;
  }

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
          scheduledPlanId: null,
          scheduledAt: null,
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

  const transition = evaluatePlanTransition({
    currentPlan,
    currentStatus: sub?.status,
    currentPeriodStart: sub?.currentPeriodStart,
    currentPeriodEnd: sub?.currentPeriodEnd,
    targetPlan: plan,
    usedBranches: branchCount,
    usedUsers: userCount,
    discountType: sub?.discountType || "NONE",
    discountValue: sub?.discountValue || 0
  });

  if (!transition.allowed && !superAdmin) {
    throw new Error(transition.blockReason || "Transisi paket langganan tidak diizinkan.");
  }

  // Skenario Downgrade -> Jadwalkan pindah paket setelah masa aktif saat ini habis (tidak hangus & tidak bayar dobel)
  if (transition.mode === "SCHEDULED_END_OF_PERIOD" && sub && !superAdmin) {
    await db
      .update(schema.tenantSubscriptions)
      .set({
        scheduledPlanId: plan.id,
        scheduledAt: new Date(),
        updatedAt: new Date()
      })
      .where(eq(schema.tenantSubscriptions.id, sub.id));

    await db.insert(schema.platformAuditLogs).values({
      actorUserId: actor.userId || null,
      actorRole: actor.role,
      action: "SUBSCRIPTION_DOWNGRADE_SCHEDULED",
      targetTenantId,
      metadata: {
        fromPlanId: sub.planId,
        toPlanId: plan.id,
        toPlanName: plan.name,
        effectiveAt: sub.currentPeriodEnd
      }
    });

    return {
      activatedImmediately: false,
      scheduledDowngrade: true,
      scheduledPlan: { id: plan.id, code: plan.code, name: plan.name },
      effectiveAt: sub.currentPeriodEnd,
      transition,
      invoice: null,
      dynamicQris: null,
      pricing
    };
  }

  // Skenario Upgrade / Cycle Change dengan kredit proration sisa masa >= harga paket baru
  if (transition.finalPayableAmount <= 0 && sub) {
    const nextEnd = computeNextPeriodEnd(plan.billingCycle, new Date(), plan.trialDays || 3);
    await db
      .update(schema.tenantSubscriptions)
      .set({
        planId: plan.id,
        maxBranches: plan.maxBranches,
        maxUsers: plan.maxUsers,
        userQuotaPerBranch: plan.userQuotaPerBranch,
        scheduledPlanId: null,
        scheduledAt: null,
        status: "ACTIVE",
        currentPeriodStart: new Date(),
        currentPeriodEnd: nextEnd,
        updatedAt: new Date()
      })
      .where(eq(schema.tenantSubscriptions.id, sub.id));
    invalidateTenantStatusCache(targetTenantId);

    await db.insert(schema.platformAuditLogs).values({
      actorUserId: actor.userId || null,
      actorRole: actor.role,
      action: "SUBSCRIPTION_PRORATION_SWITCH",
      targetTenantId,
      metadata: {
        fromPlanId: sub.planId,
        toPlanId: plan.id,
        prorationCredit: transition.prorationCredit
      }
    });

    return {
      activatedImmediately: true,
      prorationCredit: transition.prorationCredit,
      transition,
      invoice: null,
      dynamicQris: null,
      pricing
    };
  }

  const targetGatewayRef =
    transition.mode === "ACCUMULATE_PERIOD" ? `RENEW:${plan.id}` : `PLAN:${plan.id}`;
  const payableAmount = transition.finalPayableAmount;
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
    (inv) => inv.gatewayRef === targetGatewayRef && Number(inv.amount || 0) === payableAmount
  );

  const requestedChannel = body.paymentChannel || body.paymentMethod || undefined;

  if (matchingUnpaid) {
    const qrisData = await attachPaymentChannelToInvoice(
      matchingUnpaid,
      requestedChannel || matchingUnpaid.paymentChannel || "QRIS"
    );
    return {
      activatedImmediately: false,
      reusedExistingInvoice: true,
      invoice: matchingUnpaid,
      transition,
      dynamicQris: qrisData.dynamicQris,
      qrImageUrl: qrisData.qrImageUrl,
      qrExpiresAt: qrisData.qrExpiresAt,
      paymentChannel: qrisData.paymentChannel,
      paymentInstructions: qrisData.paymentInstructions,
      enabledPaymentChannels: qrisData.enabledPaymentChannels,
      manualBankAccounts: qrisData.manualBankAccounts,
      gatewayProvider: qrisData.gatewayProvider,
      gatewayMode: qrisData.gatewayMode,
      gatewayWarning: qrisData.gatewayWarning,
      pricing,
      qrisConfigured: qrisData.qrisConfigured,
      merchantName: qrisData.merchantName
    };
  }

  // Cancel stale UNPAID upgrade invoices from previous plan selections before issuing the new one
  const staleUpgradeIds = existingUnpaidInvoices
    .filter((inv) => inv.gatewayRef && (inv.gatewayRef.startsWith("PLAN:") || inv.gatewayRef.startsWith("RENEW:")))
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
  const prorationSuffix =
    transition.prorationCredit > 0
      ? ` • Kredit sisa masa (${transition.remainingDays} hr) Rp ${transition.prorationCredit.toLocaleString("id-ID")}`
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
      prorationCredit: String(transition.prorationCredit),
      voucherCode: sub?.voucherCode || null,
      amount: String(payableAmount),
      status: "UNPAID",
      paymentMethod: requestedChannel || "QRIS",
      paymentChannel: requestedChannel || "QRIS",
      gatewayRef: targetGatewayRef,
      notes: `${transition.mode === "ACCUMULATE_PERIOD" ? "Perpanjangan awal" : "Upgrade"} paket ${plan.name}${branchSuffix}${discountSuffix}${prorationSuffix}`
    })
    .returning();

  const qrisData = await attachQrisToInvoice(invoice, { paymentChannel: requestedChannel || "QRIS" });

  return {
    activatedImmediately: false,
    invoice,
    transition,
    dynamicQris: qrisData.dynamicQris,
    qrImageUrl: qrisData.qrImageUrl,
    qrExpiresAt: qrisData.qrExpiresAt,
    paymentChannel: qrisData.paymentChannel,
    paymentInstructions: qrisData.paymentInstructions,
    enabledPaymentChannels: qrisData.enabledPaymentChannels,
    manualBankAccounts: qrisData.manualBankAccounts,
    gatewayProvider: qrisData.gatewayProvider,
    gatewayMode: qrisData.gatewayMode,
    gatewayWarning: qrisData.gatewayWarning,
    pricing,
    qrisConfigured: qrisData.qrisConfigured,
    merchantName: qrisData.merchantName
  };
}

export async function cancelScheduledDowngrade(actor: ConsoleActor, body?: { tenantId?: string }) {
  const superAdmin = isSuperAdmin(actor);
  const targetTenantId = superAdmin && body?.tenantId ? body.tenantId : await resolveActorTenantId(actor);
  if (!targetTenantId) {
    throw new Error("Tenant tujuan tidak ditemukan.");
  }

  await db
    .update(schema.tenantSubscriptions)
    .set({
      scheduledPlanId: null,
      scheduledAt: null,
      updatedAt: new Date()
    })
    .where(eq(schema.tenantSubscriptions.tenantId, targetTenantId));

  await db.insert(schema.platformAuditLogs).values({
    actorUserId: actor.userId || null,
    actorRole: actor.role,
    action: "SUBSCRIPTION_DOWNGRADE_CANCELLED",
    targetTenantId
  });

  return { cancelled: true };
}
