import { db, schema } from "@apoteku/db";
import { and, asc, desc, eq, ilike, or, sql } from "drizzle-orm";
import {
  calculateMrrFromSubscriptions,
  calculateSubscriptionPricing,
  computeOnboardingProgress,
  evaluateBranchQuota,
  evaluateUserQuota,
  getSubscriptionBadgeMeta,
  getTrialRemainingInfo
} from "@apoteku/core";
import { invalidateTenantStatusCache } from "../../middleware/tenant.js";
import type { ConsoleActor } from "./console.service.js";
import {
  generateDueRenewalInvoices,
  getQrisBillingConfig
} from "./console-billing.service.js";

export { assertTenantBranchQuota, assertTenantUserQuota } from "./console-quota.service.js";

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

export async function getOnboardingOverview(actor: ConsoleActor, search?: string) {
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
  const whereExpr = conditions.length > 0 ? and(...conditions) : undefined;

  const tenantRows = await db
    .select({
      id: schema.tenants.id,
      code: schema.tenants.code,
      name: schema.tenants.name,
      subdomain: schema.tenants.subdomain,
      isActive: schema.tenants.isActive,
      createdAt: schema.tenants.createdAt,
      planName: schema.subscriptionPlans.name,
      subscriptionStatus: schema.tenantSubscriptions.status,
      maxBranches: schema.tenantSubscriptions.maxBranches,
      maxUsers: schema.tenantSubscriptions.maxUsers,
      userQuotaPerBranch: schema.tenantSubscriptions.userQuotaPerBranch,
      branchCount: sql<number>`(SELECT count(*)::int FROM branches b WHERE b.tenant_id = ${schema.tenants.id})`,
      userCount: sql<number>`(SELECT count(*)::int FROM users u WHERE u.tenant_id = ${schema.tenants.id} AND u.is_active = true)`,
      ownerCount: sql<number>`(SELECT count(*)::int FROM users u WHERE u.tenant_id = ${schema.tenants.id} AND u.role = 'OWNER')`,
      productCount: sql<number>`(SELECT count(*)::int FROM products p WHERE p.tenant_id = ${schema.tenants.id})`,
      salesCount: sql<number>`(SELECT count(*)::int FROM sales_transactions s WHERE s.tenant_id = ${schema.tenants.id})`
    })
    .from(schema.tenants)
    .leftJoin(schema.tenantSubscriptions, eq(schema.tenants.id, schema.tenantSubscriptions.tenantId))
    .leftJoin(schema.subscriptionPlans, eq(schema.tenantSubscriptions.planId, schema.subscriptionPlans.id))
    .where(whereExpr)
    .orderBy(desc(schema.tenants.createdAt));

  const subAccountRows = await db
    .select({
      id: schema.users.id,
      tenantId: schema.users.tenantId,
      tenantName: schema.tenants.name,
      fullName: schema.users.fullName,
      username: schema.users.username,
      email: schema.users.email,
      role: schema.users.role,
      isActive: schema.users.isActive,
      branchName: schema.branches.name,
      createdAt: schema.users.createdAt
    })
    .from(schema.users)
    .innerJoin(schema.tenants, eq(schema.users.tenantId, schema.tenants.id))
    .leftJoin(schema.branches, eq(schema.users.branchId, schema.branches.id))
    .where(scopedTenantId ? eq(schema.users.tenantId, scopedTenantId) : undefined)
    .orderBy(desc(schema.users.createdAt))
    .limit(50);

  const items = tenantRows.map((t) => {
    const steps = {
      hasSubdomain: Boolean(t.subdomain),
      hasOwner: Number(t.ownerCount || 0) > 0,
      hasBranch: Number(t.branchCount || 0) > 0,
      hasProducts: Number(t.productCount || 0) > 0,
      hasSales: Number(t.salesCount || 0) > 0
    };
    const progress = computeOnboardingProgress(steps);
    const userQuota = evaluateUserQuota({
      usedUsers: Number(t.userCount || 0),
      branchCount: Number(t.branchCount || 1),
      maxUsers: Number(t.maxUsers ?? 3),
      userQuotaPerBranch: Number(t.userQuotaPerBranch ?? 0)
    });
    return {
      ...t,
      displaySubdomain: t.subdomain ? `${t.subdomain}.apoteku.id` : `${t.code.toLowerCase()}.apoteku.id`,
      steps,
      progress,
      userQuota
    };
  });

  const readyCount = items.filter((i) => i.progress.isReady).length;
  const totalSubAccounts = items.reduce((acc, i) => acc + Number(i.userCount || 0), 0);

  return {
    summary: {
      totalTenants: items.length,
      readyCount,
      inProgressCount: Math.max(0, items.length - readyCount),
      totalSubAccounts
    },
    tenants: items,
    subAccounts: subAccountRows
  };
}

export async function getBillingOverview(
  actor: ConsoleActor,
  params: { search?: string; status?: string }
) {
  await generateDueRenewalInvoices().catch(() => {});

  const superAdmin = isSuperAdmin(actor);
  const scopedTenantId = superAdmin ? null : await resolveActorTenantId(actor);
  const search = (params.search || "").trim();
  const statusFilter = (params.status || "").trim();

  const subRows = await db
    .select({
      tenantId: schema.tenants.id,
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

  const mrrSummary = calculateMrrFromSubscriptions(
    subRows.map((r) => ({
      billingCycle: r.billingCycle || "MONTHLY",
      price: r.price || 0,
      status: r.status || "ACTIVE",
      pricingModel: r.pricingModel || "FLAT",
      branchCount: Number(r.branchCount || 1),
      discountType: r.discountType || "NONE",
      discountValue: r.discountValue || 0
    }))
  );

  const invConditions = [];
  if (scopedTenantId) invConditions.push(eq(schema.billingInvoices.tenantId, scopedTenantId));
  if (statusFilter && statusFilter !== "ALL") {
    invConditions.push(eq(schema.billingInvoices.status, statusFilter));
  }
  if (search) {
    invConditions.push(
      or(ilike(schema.billingInvoices.invoiceNo, `%${search}%`), ilike(schema.tenants.name, `%${search}%`))
    );
  }

  const invoices = await db
    .select({
      id: schema.billingInvoices.id,
      tenantId: schema.billingInvoices.tenantId,
      tenantName: schema.tenants.name,
      subdomain: schema.tenants.subdomain,
      invoiceNo: schema.billingInvoices.invoiceNo,
      baseAmount: schema.billingInvoices.baseAmount,
      discountAmount: schema.billingInvoices.discountAmount,
      voucherCode: schema.billingInvoices.voucherCode,
      amount: schema.billingInvoices.amount,
      status: schema.billingInvoices.status,
      paymentMethod: schema.billingInvoices.paymentMethod,
      gatewayRef: schema.billingInvoices.gatewayRef,
      paidAt: schema.billingInvoices.paidAt,
      notes: schema.billingInvoices.notes,
      createdAt: schema.billingInvoices.createdAt
    })
    .from(schema.billingInvoices)
    .innerJoin(schema.tenants, eq(schema.billingInvoices.tenantId, schema.tenants.id))
    .where(invConditions.length > 0 ? and(...invConditions) : undefined)
    .orderBy(desc(schema.billingInvoices.createdAt))
    .limit(100);

  const pendingVerificationCount = invoices.filter((i) => i.status === "PENDING_VERIFICATION").length;
  const paidTotal = invoices
    .filter((i) => i.status === "PAID")
    .reduce((acc, i) => acc + Number(i.amount || 0), 0);

  const plans = await db
    .select()
    .from(schema.subscriptionPlans)
    .where(eq(schema.subscriptionPlans.isActive, true))
    .orderBy(asc(schema.subscriptionPlans.price), asc(schema.subscriptionPlans.name));

  const tenantOptions = await db
    .select({ id: schema.tenants.id, name: schema.tenants.name, subdomain: schema.tenants.subdomain })
    .from(schema.tenants)
    .where(scopedTenantId ? eq(schema.tenants.id, scopedTenantId) : undefined)
    .orderBy(schema.tenants.name);

  const qrisConfig = await getQrisBillingConfig();

  let currentSubscription: any = null;
  if (scopedTenantId) {
    const [cur] = await db
      .select({
        subscriptionId: schema.tenantSubscriptions.id,
        status: schema.tenantSubscriptions.status,
        maxBranches: schema.tenantSubscriptions.maxBranches,
        maxUsers: schema.tenantSubscriptions.maxUsers,
        userQuotaPerBranch: schema.tenantSubscriptions.userQuotaPerBranch,
        discountType: schema.tenantSubscriptions.discountType,
        discountValue: schema.tenantSubscriptions.discountValue,
        voucherCode: schema.tenantSubscriptions.voucherCode,
        discountNotes: schema.tenantSubscriptions.discountNotes,
        currentPeriodEnd: schema.tenantSubscriptions.currentPeriodEnd,
        planId: schema.subscriptionPlans.id,
        planCode: schema.subscriptionPlans.code,
        planName: schema.subscriptionPlans.name,
        billingCycle: schema.subscriptionPlans.billingCycle,
        pricingModel: schema.subscriptionPlans.pricingModel,
        price: schema.subscriptionPlans.price,
        branchCount: sql<number>`(SELECT count(*)::int FROM branches b WHERE b.tenant_id = ${scopedTenantId})`,
        userCount: sql<number>`(SELECT count(*)::int FROM users u WHERE u.tenant_id = ${scopedTenantId} AND u.is_active = true)`
      })
      .from(schema.tenantSubscriptions)
      .innerJoin(schema.subscriptionPlans, eq(schema.tenantSubscriptions.planId, schema.subscriptionPlans.id))
      .where(eq(schema.tenantSubscriptions.tenantId, scopedTenantId))
      .limit(1);

    if (cur) {
      const effectivePricing = calculateSubscriptionPricing({
        billingCycle: cur.billingCycle,
        unitPrice: cur.price,
        pricingModel: cur.pricingModel,
        branchCount: Number(cur.branchCount || 1),
        discountType: cur.discountType,
        discountValue: cur.discountValue
      });
      const branchQuota = evaluateBranchQuota(Number(cur.branchCount || 0), cur.maxBranches);
      const userQuota = evaluateUserQuota({
        usedUsers: Number(cur.userCount || 0),
        branchCount: Number(cur.branchCount || 1),
        maxUsers: cur.maxUsers,
        userQuotaPerBranch: cur.userQuotaPerBranch
      });
      const trialInfo =
        cur.status === "TRIAL"
          ? getTrialRemainingInfo(cur.currentPeriodEnd)
          : null;
      currentSubscription = {
        ...cur,
        trialEndsAt: cur.status === "TRIAL" ? cur.currentPeriodEnd : null,
        effectivePricing,
        branchQuota,
        userQuota,
        trialInfo
      };
    }
  }

  return {
    summary: {
      mrr: mrrSummary.mrr,
      paidRatioPercent: mrrSummary.paidRatioPercent,
      pendingVerificationCount,
      paidTotal
    },
    invoices,
    plans,
    tenantOptions,
    currentSubscription,
    qrisConfig: superAdmin
      ? qrisConfig
      : {
          qrisConfigured: qrisConfig.qrisConfigured,
          qrisMerchantName: qrisConfig.qrisMerchantName,
          billingAutoGenerateDaysBefore: qrisConfig.billingAutoGenerateDaysBefore,
          qrisStaticPayload: ""
        }
  };
}

export async function createBillingInvoice(
  actor: ConsoleActor,
  body: { tenantId: string; amount: number; paymentMethod?: string; notes?: string }
) {
  const [sub] = await db
    .select({ id: schema.tenantSubscriptions.id })
    .from(schema.tenantSubscriptions)
    .where(eq(schema.tenantSubscriptions.tenantId, body.tenantId))
    .limit(1);

  const amountVal = Math.max(0, Number(body.amount) || 0);
  const invNo = `INV-SAAS-${new Date().toISOString().slice(0, 10).replace(/-/g, "")}-${Math.floor(1000 + Math.random() * 9000)}`;
  const [created] = await db
    .insert(schema.billingInvoices)
    .values({
      tenantId: body.tenantId,
      subscriptionId: sub?.id || null,
      invoiceNo: invNo,
      baseAmount: String(amountVal),
      discountAmount: "0",
      amount: String(amountVal),
      status: "UNPAID",
      paymentMethod: body.paymentMethod || "QRIS",
      notes: body.notes?.trim() || null
    })
    .returning();

  await db.insert(schema.platformAuditLogs).values({
    actorUserId: actor.userId || null,
    actorRole: actor.role,
    action: "BILLING_INVOICE_CREATE",
    targetTenantId: body.tenantId,
    metadata: { invoiceNo: invNo, amount: body.amount }
  });

  return created;
}

export async function submitInvoicePayment(
  actor: ConsoleActor,
  invoiceId: string,
  body: { paymentMethod?: string; gatewayRef?: string; notes?: string }
) {
  const [inv] = await db
    .select()
    .from(schema.billingInvoices)
    .where(eq(schema.billingInvoices.id, invoiceId))
    .limit(1);
  if (!inv) throw new Error("Invoice tidak ditemukan.");

  if (!isSuperAdmin(actor)) {
    const ownTenantId = await resolveActorTenantId(actor);
    if (ownTenantId !== inv.tenantId) {
      throw new Error("FORBIDDEN_TENANT_SCOPE");
    }
  }

  const [updated] = await db
    .update(schema.billingInvoices)
    .set({
      status: "PENDING_VERIFICATION",
      paymentMethod: body.paymentMethod || inv.paymentMethod,
      gatewayRef: body.gatewayRef?.trim() || inv.gatewayRef,
      notes: body.notes?.trim() || inv.notes
    })
    .where(eq(schema.billingInvoices.id, invoiceId))
    .returning();

  if (inv.subscriptionId) {
    const [sub] = await db
      .select({
        id: schema.tenantSubscriptions.id,
        status: schema.tenantSubscriptions.status,
        currentPeriodEnd: schema.tenantSubscriptions.currentPeriodEnd
      })
      .from(schema.tenantSubscriptions)
      .where(eq(schema.tenantSubscriptions.id, inv.subscriptionId))
      .limit(1);

    const subStatus = String(sub?.status || "").toUpperCase();
    const isUnexpiredTrial =
      subStatus === "TRIAL" &&
      !getTrialRemainingInfo(sub?.currentPeriodEnd).isExpired;

    // Hanya pindahkan status langganan ke VERIFICATION_PENDING bila layanan belum aktif (atau trial sudah habis)
    if (sub && subStatus !== "ACTIVE" && !isUnexpiredTrial) {
      await db
        .update(schema.tenantSubscriptions)
        .set({ status: "VERIFICATION_PENDING", updatedAt: new Date() })
        .where(eq(schema.tenantSubscriptions.id, inv.subscriptionId));
      invalidateTenantStatusCache(inv.tenantId);
    }
  }

  return updated;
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
