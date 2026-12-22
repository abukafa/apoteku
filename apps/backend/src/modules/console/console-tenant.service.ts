import { db, schema } from "@apoteku/db";
import { and, asc, desc, eq, ilike, or, sql } from "drizzle-orm";
import {
  calculateMrrFromSubscriptions,
  calculateSubscriptionPricing,
  evaluateBranchQuota,
  evaluateUserQuota,
  getSubscriptionBadgeMeta,
  normalizeSubscriptionDiscount
} from "@apoteku/core";
import { invalidateTenantStatusCache } from "../../middleware/tenant.js";
import {
  getConsoleSystemHealth,
  isSuperAdmin,
  resolveActorTenantId,
  type ConsoleActor
} from "./console-health.service.js";

export async function getConsoleOverview(actor: ConsoleActor) {
  const superAdmin = isSuperAdmin(actor);
  const scopedTenantId = superAdmin ? null : await resolveActorTenantId(actor);

  const subRows = await db
    .select({
      tenantId: schema.tenants.id,
      isActive: schema.tenants.isActive,
      createdAt: schema.tenants.createdAt,
      status: schema.tenantSubscriptions.status,
      billingCycle: schema.subscriptionPlans.billingCycle,
      pricingModel: schema.subscriptionPlans.pricingModel,
      price: schema.subscriptionPlans.price,
      discountType: schema.tenantSubscriptions.discountType,
      discountValue: schema.tenantSubscriptions.discountValue,
      branchCount: sql<number>`(SELECT count(*)::int FROM branches b WHERE b.tenant_id = ${schema.tenants.id})`
    })
    .from(schema.tenants)
    .leftJoin(schema.tenantSubscriptions, eq(schema.tenants.id, schema.tenantSubscriptions.tenantId))
    .leftJoin(schema.subscriptionPlans, eq(schema.tenantSubscriptions.planId, schema.subscriptionPlans.id))
    .where(scopedTenantId ? eq(schema.tenants.id, scopedTenantId) : undefined);

  const weekAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
  const totalTenants = subRows.length;
  const activeTenants = subRows.filter((r) => r.isActive).length;
  const newThisWeek = subRows.filter((r) => r.createdAt && new Date(r.createdAt) >= weekAgo).length;

  const mrrSummary = calculateMrrFromSubscriptions(
    subRows.map((r) => ({
      billingCycle: r.billingCycle || "MONTHLY",
      price: r.price || 0,
      status: r.status || (r.isActive ? "ACTIVE" : "SUSPENDED"),
      pricingModel: r.pricingModel || "FLAT",
      branchCount: Number(r.branchCount || 1),
      discountType: r.discountType || "NONE",
      discountValue: r.discountValue || 0
    }))
  );

  const [shiftCountRow] = await db
    .select({ cnt: sql<number>`count(*)::int` })
    .from(schema.cashierShifts)
    .where(
      scopedTenantId
        ? and(eq(schema.cashierShifts.isOpen, true), eq(schema.cashierShifts.tenantId, scopedTenantId))
        : eq(schema.cashierShifts.isOpen, true)
    );

  const health = await getConsoleSystemHealth();

  return {
    scope: superAdmin ? "PLATFORM" : "TENANT",
    kpis: {
      totalTenants,
      activeTenants,
      newThisWeek,
      mrr: mrrSummary.mrr,
      paidRatioPercent: mrrSummary.paidRatioPercent,
      activeCashierSessions: Number(shiftCountRow?.cnt || 0),
      syncQueuePending: 0
    },
    systemHealth: health
  };
}

export async function listConsoleTenants(
  actor: ConsoleActor,
  params: { search?: string; planCode?: string; status?: string; page?: number; limit?: number }
) {
  const superAdmin = isSuperAdmin(actor);
  const scopedTenantId = superAdmin ? null : await resolveActorTenantId(actor);

  const page = Math.max(1, Number(params.page || 1));
  const limit = Math.min(50, Math.max(1, Number(params.limit || 10)));
  const search = (params.search || "").trim();
  const planCode = (params.planCode || "").trim();
  const statusFilter = (params.status || "").trim();

  const conditions = [];
  if (scopedTenantId) {
    conditions.push(eq(schema.tenants.id, scopedTenantId));
  }
  if (search) {
    conditions.push(
      or(
        ilike(schema.tenants.name, `%${search}%`),
        ilike(schema.tenants.subdomain, `%${search}%`),
        ilike(schema.tenants.code, `%${search}%`)
      )
    );
  }
  if (planCode && planCode !== "ALL") {
    conditions.push(eq(schema.subscriptionPlans.code, planCode));
  }
  if (statusFilter && statusFilter !== "ALL") {
    conditions.push(eq(schema.tenantSubscriptions.status, statusFilter));
  }

  const whereExpr = conditions.length > 0 ? and(...conditions) : undefined;

  const rows = await db
    .select({
      id: schema.tenants.id,
      code: schema.tenants.code,
      name: schema.tenants.name,
      subdomain: schema.tenants.subdomain,
      website: schema.tenants.website,
      email: schema.tenants.email,
      phone: schema.tenants.phone,
      isActive: schema.tenants.isActive,
      createdAt: schema.tenants.createdAt,
      planCode: schema.subscriptionPlans.code,
      planName: schema.subscriptionPlans.name,
      billingCycle: schema.subscriptionPlans.billingCycle,
      pricingModel: schema.subscriptionPlans.pricingModel,
      planPrice: schema.subscriptionPlans.price,
      subscriptionId: schema.tenantSubscriptions.id,
      subscriptionStatus: schema.tenantSubscriptions.status,
      maxBranches: schema.tenantSubscriptions.maxBranches,
      maxUsers: schema.tenantSubscriptions.maxUsers,
      userQuotaPerBranch: schema.tenantSubscriptions.userQuotaPerBranch,
      discountType: schema.tenantSubscriptions.discountType,
      discountValue: schema.tenantSubscriptions.discountValue,
      voucherCode: schema.tenantSubscriptions.voucherCode,
      discountNotes: schema.tenantSubscriptions.discountNotes,
      currentPeriodStart: schema.tenantSubscriptions.currentPeriodStart,
      currentPeriodEnd: schema.tenantSubscriptions.currentPeriodEnd,
      paymentGateway: schema.tenantSubscriptions.paymentGateway,
      branchCount: sql<number>`(SELECT count(*)::int FROM branches b WHERE b.tenant_id = ${schema.tenants.id})`,
      userCount: sql<number>`(SELECT count(*)::int FROM users u WHERE u.tenant_id = ${schema.tenants.id} AND u.is_active = true)`,
      pendingInvoiceId: sql<string | null>`(
        SELECT bi.id FROM billing_invoices bi
        WHERE bi.tenant_id = ${schema.tenants.id} AND bi.status = 'PENDING_VERIFICATION'
        ORDER BY bi.created_at DESC LIMIT 1
      )`
    })
    .from(schema.tenants)
    .leftJoin(schema.tenantSubscriptions, eq(schema.tenants.id, schema.tenantSubscriptions.tenantId))
    .leftJoin(schema.subscriptionPlans, eq(schema.tenantSubscriptions.planId, schema.subscriptionPlans.id))
    .where(whereExpr)
    .orderBy(desc(schema.tenants.createdAt));

  const total = rows.length;
  const start = (page - 1) * limit;
  const items = rows.slice(start, start + limit).map((r) => {
    const subStatus = r.subscriptionStatus || (r.isActive ? "ACTIVE" : "SUSPENDED");
    const effectivePricing = calculateSubscriptionPricing({
      billingCycle: r.billingCycle || "MONTHLY",
      unitPrice: r.planPrice || 0,
      pricingModel: r.pricingModel || "FLAT",
      branchCount: Number(r.branchCount || 1),
      discountType: r.discountType || "NONE",
      discountValue: r.discountValue || 0
    });
    const branchQuota = evaluateBranchQuota(Number(r.branchCount || 0), r.maxBranches ?? 1);
    const userQuota = evaluateUserQuota({
      usedUsers: Number(r.userCount || 0),
      branchCount: Number(r.branchCount || 1),
      maxUsers: Number(r.maxUsers ?? 3),
      userQuotaPerBranch: Number(r.userQuotaPerBranch ?? 0)
    });
    return {
      ...r,
      subscriptionStatus: subStatus,
      discountValue: Number(r.discountValue || 0),
      effectivePricing,
      branchQuota,
      userQuota,
      badge: getSubscriptionBadgeMeta(subStatus),
      displaySubdomain: r.subdomain
        ? `${r.subdomain}.apoteku.id`
        : r.website || `${r.code.toLowerCase()}.apoteku.id`
    };
  });

  const plans = await db
    .select()
    .from(schema.subscriptionPlans)
    .where(eq(schema.subscriptionPlans.isActive, true))
    .orderBy(asc(schema.subscriptionPlans.price), asc(schema.subscriptionPlans.name));

  return {
    items,
    total,
    page,
    limit,
    totalPages: Math.max(1, Math.ceil(total / limit)),
    plans
  };
}

export async function updateConsoleTenant(
  actor: ConsoleActor,
  tenantId: string,
  body: {
    name?: string;
    planCode?: string;
    subscriptionStatus?: string;
    maxBranches?: number;
    maxUsers?: number;
    userQuotaPerBranch?: number;
    discountType?: string;
    discountValue?: number;
    voucherCode?: string | null;
    discountNotes?: string | null;
    isActive?: boolean;
  }
) {
  const [existing] = await db
    .select()
    .from(schema.tenants)
    .where(eq(schema.tenants.id, tenantId))
    .limit(1);
  if (!existing) {
    throw new Error("Tenant tidak ditemukan.");
  }

  await db.transaction(async (tx) => {
    if (body.name !== undefined || body.isActive !== undefined) {
      await tx
        .update(schema.tenants)
        .set({
          ...(body.name !== undefined ? { name: body.name.trim() } : {}),
          ...(body.isActive !== undefined ? { isActive: body.isActive } : {})
        })
        .where(eq(schema.tenants.id, tenantId));
    }

    let matchedPlan: typeof schema.subscriptionPlans.$inferSelect | undefined;
    if (body.planCode) {
      const [plan] = await tx
        .select()
        .from(schema.subscriptionPlans)
        .where(eq(schema.subscriptionPlans.code, body.planCode))
        .limit(1);
      if (plan) matchedPlan = plan;
    }

    const [sub] = await tx
      .select()
      .from(schema.tenantSubscriptions)
      .where(eq(schema.tenantSubscriptions.tenantId, tenantId))
      .limit(1);

    if (sub) {
      const hasDiscountPatch =
        body.discountType !== undefined ||
        body.discountValue !== undefined ||
        body.voucherCode !== undefined ||
        body.discountNotes !== undefined;

      const normDiscount = hasDiscountPatch
        ? normalizeSubscriptionDiscount({
            discountType: body.discountType ?? sub.discountType,
            discountValue: body.discountValue ?? Number(sub.discountValue || 0),
            voucherCode: body.voucherCode === undefined ? sub.voucherCode : body.voucherCode,
            discountNotes: body.discountNotes === undefined ? sub.discountNotes : body.discountNotes
          })
        : null;

      await tx
        .update(schema.tenantSubscriptions)
        .set({
          ...(matchedPlan
            ? {
                planId: matchedPlan.id,
                maxBranches: matchedPlan.maxBranches,
                maxUsers: matchedPlan.maxUsers,
                userQuotaPerBranch: matchedPlan.userQuotaPerBranch
              }
            : {}),
          ...(body.subscriptionStatus ? { status: body.subscriptionStatus } : {}),
          ...(body.maxBranches !== undefined ? { maxBranches: Math.max(0, Number(body.maxBranches) || 0) } : {}),
          ...(body.maxUsers !== undefined ? { maxUsers: Math.max(0, Number(body.maxUsers) || 0) } : {}),
          ...(body.userQuotaPerBranch !== undefined
            ? { userQuotaPerBranch: Math.max(0, Number(body.userQuotaPerBranch) || 0) }
            : {}),
          ...(normDiscount
            ? {
                discountType: normDiscount.discountType,
                discountValue: String(normDiscount.discountValue),
                voucherCode: normDiscount.voucherCode,
                discountNotes: normDiscount.discountNotes
              }
            : {}),
          updatedAt: new Date()
        })
        .where(eq(schema.tenantSubscriptions.id, sub.id));
    }

    await tx.insert(schema.platformAuditLogs).values({
      actorUserId: actor.userId || null,
      actorRole: actor.role,
      action: "TENANT_UPDATE",
      targetTenantId: tenantId,
      metadata: body
    });
  });

  invalidateTenantStatusCache(tenantId);
  return { success: true };
}
