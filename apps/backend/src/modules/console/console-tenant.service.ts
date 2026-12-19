import { db, schema } from "@apoteku/db";
import { and, desc, eq, ilike, or, sql } from "drizzle-orm";
import { calculateMrrFromSubscriptions, getSubscriptionBadgeMeta } from "@apoteku/core";
import { invalidateTenantStatusCache } from "../../middleware/tenant.js";
import { createAuthHandoffToken } from "../auth/tenant-host.js";
import { computeNextPeriodEnd } from "./console-billing.service.js";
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
      price: schema.subscriptionPlans.price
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
      status: r.status || (r.isActive ? "ACTIVE" : "SUSPENDED")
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
      planPrice: schema.subscriptionPlans.price,
      subscriptionId: schema.tenantSubscriptions.id,
      subscriptionStatus: schema.tenantSubscriptions.status,
      maxBranches: schema.tenantSubscriptions.maxBranches,
      currentPeriodStart: schema.tenantSubscriptions.currentPeriodStart,
      currentPeriodEnd: schema.tenantSubscriptions.currentPeriodEnd,
      paymentGateway: schema.tenantSubscriptions.paymentGateway,
      branchCount: sql<number>`(SELECT count(*)::int FROM branches b WHERE b.tenant_id = ${schema.tenants.id})`,
      userCount: sql<number>`(SELECT count(*)::int FROM users u WHERE u.tenant_id = ${schema.tenants.id})`,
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
    return {
      ...r,
      subscriptionStatus: subStatus,
      badge: getSubscriptionBadgeMeta(subStatus),
      displaySubdomain: r.subdomain
        ? `${r.subdomain}.apoteku.id`
        : r.website || `${r.code.toLowerCase()}.apoteku.id`
    };
  });

  const plans = await db
    .select()
    .from(schema.subscriptionPlans)
    .where(eq(schema.subscriptionPlans.isActive, true));

  return {
    items,
    total,
    page,
    limit,
    totalPages: Math.max(1, Math.ceil(total / limit)),
    plans
  };
}

export async function createConsoleTenant(
  actor: ConsoleActor,
  body: {
    name: string;
    subdomain: string;
    planCode: string;
    ownerName: string;
    ownerEmail: string;
    ownerUsername: string;
    ownerPassword: string;
    branchName?: string;
    phone?: string;
  }
) {
  const cleanSub = body.subdomain
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]/g, "");
  if (!cleanSub || cleanSub.length < 3) {
    throw new Error("Subdomain minimal 3 karakter alfanumerik/dash.");
  }

  const [dup] = await db
    .select({ id: schema.tenants.id })
    .from(schema.tenants)
    .where(sql`LOWER(${schema.tenants.subdomain}) = ${cleanSub}`)
    .limit(1);
  if (dup) {
    throw new Error(`Subdomain "${cleanSub}.apoteku.id" sudah digunakan.`);
  }

  const [plan] = await db
    .select()
    .from(schema.subscriptionPlans)
    .where(eq(schema.subscriptionPlans.code, body.planCode || "BASIC_MONTHLY"))
    .limit(1);
  if (!plan) {
    throw new Error("Paket langganan tidak ditemukan.");
  }

  const tenantCode = `APT-${cleanSub.toUpperCase().slice(0, 12)}-${Math.floor(100 + Math.random() * 900)}`;
  const hashedPassword = await Bun.password.hash(body.ownerPassword || "apoteku123", {
    algorithm: "bcrypt",
    cost: 10
  });

  return await db.transaction(async (tx) => {
    const [tenant] = await tx
      .insert(schema.tenants)
      .values({
        code: tenantCode,
        subdomain: cleanSub,
        name: body.name.trim(),
        email: body.ownerEmail.trim().toLowerCase(),
        phone: body.phone?.trim() || null,
        website: `https://${cleanSub}.apoteku.id`,
        isActive: true
      })
      .returning();

    const [branch] = await tx
      .insert(schema.branches)
      .values({
        tenantId: tenant.id,
        code: "PST",
        name: body.branchName?.trim() || `${body.name.trim()} - Pusat`,
        phone: body.phone?.trim() || null
      })
      .returning();

    await tx.insert(schema.users).values({
      tenantId: tenant.id,
      branchId: branch.id,
      username: body.ownerUsername.trim().toLowerCase(),
      email: body.ownerEmail.trim().toLowerCase(),
      passwordHash: hashedPassword,
      fullName: body.ownerName.trim(),
      role: "OWNER",
      isActive: true
    });

    const subStatus = plan.billingCycle === "TRIAL" ? "TRIAL" : "ACTIVE";
    const periodStart = new Date();
    const [sub] = await tx
      .insert(schema.tenantSubscriptions)
      .values({
        tenantId: tenant.id,
        planId: plan.id,
        status: subStatus,
        paymentGateway: "MANUAL_QRIS",
        maxBranches: plan.maxBranches,
        currentPeriodStart: periodStart,
        currentPeriodEnd: computeNextPeriodEnd(plan.billingCycle, periodStart)
      })
      .returning();

    await tx.insert(schema.platformAuditLogs).values({
      actorUserId: actor.userId || null,
      actorRole: actor.role,
      action: "TENANT_CREATE",
      targetTenantId: tenant.id,
      metadata: { subdomain: cleanSub, planCode: plan.code }
    });

    return { tenant, branch, sub };
  });
}

export async function updateConsoleTenant(
  actor: ConsoleActor,
  tenantId: string,
  body: {
    name?: string;
    planCode?: string;
    subscriptionStatus?: string;
    maxBranches?: number;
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

    let planId: string | undefined;
    if (body.planCode) {
      const [plan] = await tx
        .select()
        .from(schema.subscriptionPlans)
        .where(eq(schema.subscriptionPlans.code, body.planCode))
        .limit(1);
      if (plan) planId = plan.id;
    }

    const [sub] = await tx
      .select()
      .from(schema.tenantSubscriptions)
      .where(eq(schema.tenantSubscriptions.tenantId, tenantId))
      .limit(1);

    if (sub) {
      await tx
        .update(schema.tenantSubscriptions)
        .set({
          ...(planId ? { planId } : {}),
          ...(body.subscriptionStatus ? { status: body.subscriptionStatus } : {}),
          ...(body.maxBranches ? { maxBranches: body.maxBranches } : {}),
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

export async function createSupportImpersonation(actor: ConsoleActor, tenantId: string) {
  const [tenant] = await db
    .select()
    .from(schema.tenants)
    .where(eq(schema.tenants.id, tenantId))
    .limit(1);
  if (!tenant) {
    throw new Error("Tenant tidak ditemukan.");
  }

  let superAdminUser: { id: string; fullName: string; username: string } | undefined;
  if (actor.userId) {
    const [act] = await db
      .select({
        id: schema.users.id,
        fullName: schema.users.fullName,
        username: schema.users.username
      })
      .from(schema.users)
      .where(and(eq(schema.users.id, actor.userId), eq(schema.users.isActive, true)))
      .limit(1);
    superAdminUser = act;
  }

  if (!superAdminUser) {
    const [fallbackSuper] = await db
      .select({
        id: schema.users.id,
        fullName: schema.users.fullName,
        username: schema.users.username
      })
      .from(schema.users)
      .where(and(eq(schema.users.role, "SUPERADMIN"), eq(schema.users.isActive, true)))
      .limit(1);
    superAdminUser = fallbackSuper;
  }

  if (!superAdminUser) {
    throw new Error("Akun Superadmin aktif tidak ditemukan.");
  }

  const targetSubdomain = tenant.subdomain || tenant.code.toLowerCase();
  const handoffCode = createAuthHandoffToken({
    userId: superAdminUser.id,
    tenantId: tenant.id,
    targetSubdomain,
    activeBranchId: "ALL",
    supportMode: {
      actorUserId: superAdminUser.id,
      actorName: superAdminUser.fullName,
      tenantName: tenant.name,
      returnUrl: "/console"
    }
  });

  await db.insert(schema.platformAuditLogs).values({
    actorUserId: superAdminUser.id,
    actorRole: actor.role,
    action: "IMPERSONATE_ENTER",
    targetTenantId: tenant.id,
    metadata: {
      mode: "SUPERADMIN_OWN_ACCOUNT",
      actorUsername: superAdminUser.username,
      subdomain: targetSubdomain
    }
  });

  return {
    handoffCode,
    targetSubdomain,
    tenantName: tenant.name
  };
}
