import { db, schema } from "@apoteku/db";
import { and, desc, eq, sql } from "drizzle-orm";
import { normalizeSubscriptionDiscount, validateUsername } from "@apoteku/core";
import { createAuthHandoffToken } from "../auth/tenant-host.js";
import { computeNextPeriodEnd } from "./console-billing.service.js";
import type { ConsoleActor } from "./console-health.service.js";

const RESERVED_SUBDOMAINS = new Set([
  "www",
  "api",
  "admin",
  "console",
  "app",
  "mail",
  "smtp",
  "root",
  "support",
  "billing",
  "apoteku",
  "localhost",
  "staging",
  "dev"
]);

/**
 * Shared atomic workspace provisioning (tenant + main branch + default warehouse + OWNER + subscription).
 */
async function insertProvisionedTenant(params: {
  cleanSub: string;
  name: string;
  branchName?: string;
  phone?: string;
  ownerName: string;
  ownerEmail: string;
  ownerUsername: string;
  hashedPassword: string;
  plan: typeof schema.subscriptionPlans.$inferSelect;
  subStatus: "ACTIVE" | "TRIAL" | "PENDING_PAYMENT";
  trialDays: number;
  maxBranches: number;
  maxUsers: number;
  userQuotaPerBranch: number;
  discount: ReturnType<typeof normalizeSubscriptionDiscount>;
  auditAction: "TENANT_CREATE" | "TENANT_SELF_REGISTER";
  actorUserId?: string | null;
  actorRole: string;
}) {
  const tenantCode = `APT-${params.cleanSub.toUpperCase().slice(0, 12)}-${Math.floor(100 + Math.random() * 900)}`;

  return db.transaction(async (tx) => {
    const [tenant] = await tx
      .insert(schema.tenants)
      .values({
        code: tenantCode,
        subdomain: params.cleanSub,
        name: params.name.trim(),
        email: params.ownerEmail.trim().toLowerCase(),
        phone: params.phone?.trim() || null,
        website: `https://${params.cleanSub}.apoteku.id`,
        isActive: true
      })
      .returning();

    const [branch] = await tx
      .insert(schema.branches)
      .values({
        tenantId: tenant.id,
        code: "PST",
        name: params.branchName?.trim() || `${params.name.trim()} - Pusat`,
        phone: params.phone?.trim() || null
      })
      .returning();

    await tx.insert(schema.inventoryLocations).values({
      tenantId: tenant.id,
      branchId: branch.id,
      code: "PST-UTAMA",
      name: `Etalase & Gudang ${branch.name}`,
      isDefault: true,
      isActive: true
    });

    const [owner] = await tx
      .insert(schema.users)
      .values({
        tenantId: tenant.id,
        branchId: null,
        username: params.ownerUsername.trim().toLowerCase(),
        email: params.ownerEmail.trim().toLowerCase(),
        passwordHash: params.hashedPassword,
        fullName: params.ownerName.trim(),
        phone: params.phone?.trim() || null,
        role: "OWNER",
        isActive: true
      })
      .returning();

    const periodStart = new Date();
    const isTrial = params.subStatus === "TRIAL";
    const trialEndsAt = isTrial
      ? new Date(periodStart.getTime() + Math.max(1, params.trialDays || 3) * 24 * 60 * 60 * 1000)
      : null;

    const [sub] = await tx
      .insert(schema.tenantSubscriptions)
      .values({
        tenantId: tenant.id,
        planId: params.plan.id,
        status: params.subStatus,
        paymentGateway: "MANUAL_QRIS",
        maxBranches: params.maxBranches,
        maxUsers: params.maxUsers,
        userQuotaPerBranch: params.userQuotaPerBranch,
        discountType: params.discount.discountType,
        discountValue: String(params.discount.discountValue),
        voucherCode: params.discount.voucherCode,
        discountNotes: params.discount.discountNotes,
        currentPeriodStart: periodStart,
        currentPeriodEnd:
          trialEndsAt || computeNextPeriodEnd(params.plan.billingCycle, periodStart, params.trialDays)
      })
      .returning();

    await tx.insert(schema.platformAuditLogs).values({
      actorUserId: params.actorUserId ?? owner.id,
      actorRole: params.actorRole,
      action: params.auditAction,
      targetTenantId: tenant.id,
      metadata: {
        subdomain: params.cleanSub,
        planCode: params.plan.code,
        status: params.subStatus,
        discount: params.discount
      }
    });

    return { tenant, branch, owner, sub };
  });
}

/**
 * Provision a new tenant from Superadmin Console.
 */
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
    discountType?: string;
    discountValue?: number;
    voucherCode?: string;
    discountNotes?: string;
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
    .where(eq(schema.subscriptionPlans.code, body.planCode || "STARTER_MONTHLY"))
    .limit(1);
  if (!plan) {
    throw new Error("Paket langganan tidak ditemukan.");
  }

  const discount = normalizeSubscriptionDiscount({
    discountType: body.discountType,
    discountValue: body.discountValue,
    voucherCode: body.voucherCode,
    discountNotes: body.discountNotes
  });

  const hashedPassword = await Bun.password.hash(body.ownerPassword || "apoteku123", {
    algorithm: "bcrypt",
    cost: 10
  });

  const isTrialPlan = plan.billingCycle === "TRIAL";
  const result = await insertProvisionedTenant({
    cleanSub,
    name: body.name,
    branchName: body.branchName,
    phone: body.phone,
    ownerName: body.ownerName,
    ownerEmail: body.ownerEmail,
    ownerUsername: body.ownerUsername,
    hashedPassword,
    plan,
    subStatus: isTrialPlan ? "TRIAL" : "ACTIVE",
    trialDays: plan.trialDays || 3,
    maxBranches: plan.maxBranches,
    maxUsers: plan.maxUsers,
    userQuotaPerBranch: plan.userQuotaPerBranch,
    discount,
    auditAction: "TENANT_CREATE",
    actorUserId: actor.userId || null,
    actorRole: actor.role
  });

  return { tenant: result.tenant, branch: result.branch, sub: result.sub };
}

/**
 * Self-service registration from root domain: provisions a new pharmacy tenant with 3-day free trial
 * (safe 1-branch / 3-user sandbox quota until the chosen paid plan invoice is verified).
 */
export async function selfRegisterTenant(body: {
  pharmacyName: string;
  subdomain: string;
  planCode?: string;
  ownerName: string;
  ownerEmail: string;
  ownerUsername: string;
  ownerPassword: string;
  phone?: string;
}) {
  const cleanName = body.pharmacyName.trim();
  if (cleanName.length < 3) {
    throw new Error("Nama apotek minimal 3 karakter.");
  }

  const cleanSub = body.subdomain
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]/g, "");
  if (!cleanSub || cleanSub.length < 3 || cleanSub.length > 40) {
    throw new Error("Subdomain minimal 3 karakter huruf kecil, angka, atau strip.");
  }
  if (RESERVED_SUBDOMAINS.has(cleanSub)) {
    throw new Error(`Subdomain "${cleanSub}" dicadangkan oleh sistem. Gunakan nama apotek lain.`);
  }

  const cleanEmail = body.ownerEmail.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    throw new Error("Format email pemilik apotek tidak valid.");
  }

  const usernameCheck = validateUsername(body.ownerUsername);
  if (!usernameCheck.valid) {
    throw new Error(usernameCheck.error || "Format username tidak valid.");
  }

  const password = body.ownerPassword.trim();
  if (password.length < 6) {
    throw new Error("Password minimal 6 karakter.");
  }

  const [dupTenant] = await db
    .select({ id: schema.tenants.id })
    .from(schema.tenants)
    .where(sql`LOWER(${schema.tenants.subdomain}) = ${cleanSub}`)
    .limit(1);
  if (dupTenant) {
    throw new Error(`Subdomain "${cleanSub}.apoteku.id" sudah terdaftar. Silakan pilih nama lain.`);
  }

  const [dupEmail] = await db
    .select({ id: schema.users.id })
    .from(schema.users)
    .where(sql`LOWER(${schema.users.email}) = ${cleanEmail}`)
    .limit(1);
  if (dupEmail) {
    throw new Error(`Email "${cleanEmail}" sudah terdaftar. Silakan masuk melalui halaman Login.`);
  }

  const [platformCfg] = await db
    .select({
      allowPublicRegistration: schema.platformSettings.allowPublicRegistration,
      defaultTrialDays: schema.platformSettings.defaultTrialDays
    })
    .from(schema.platformSettings)
    .where(eq(schema.platformSettings.id, "global"))
    .limit(1);

  if (platformCfg && platformCfg.allowPublicRegistration === false) {
    throw new Error("Pendaftaran apotek baru secara mandiri sedang ditutup oleh administrator.");
  }

  const configuredTrialDays = Math.max(1, Number(platformCfg?.defaultTrialDays ?? 3));

  const targetCode = (body.planCode || "TRIAL_3D").trim().toUpperCase();
  const [matchedPlan] = await db
    .select()
    .from(schema.subscriptionPlans)
    .where(and(eq(schema.subscriptionPlans.code, targetCode), eq(schema.subscriptionPlans.isActive, true)))
    .limit(1);

  const [fallbackPlan] = matchedPlan
    ? [matchedPlan]
    : await db
        .select()
        .from(schema.subscriptionPlans)
        .where(eq(schema.subscriptionPlans.isActive, true))
        .limit(1);

  if (!fallbackPlan) {
    throw new Error("Paket langganan belum tersedia di sistem.");
  }

  const hashedPassword = await Bun.password.hash(password, {
    algorithm: "bcrypt",
    cost: 10
  });

  // Selama Uji Coba Gratis (default 3 hari dari platform_settings), akses penuh /store/* dibuka namun kuota dibatasi aman (1 cabang, 3 user) sampai paket dibayar.
  const result = await insertProvisionedTenant({
    cleanSub,
    name: cleanName,
    phone: body.phone,
    ownerName: body.ownerName.trim() || usernameCheck.cleanUsername,
    ownerEmail: cleanEmail,
    ownerUsername: usernameCheck.cleanUsername,
    hashedPassword,
    plan: fallbackPlan,
    subStatus: "TRIAL",
    trialDays: configuredTrialDays,
    maxBranches: 1,
    maxUsers: 3,
    userQuotaPerBranch: 0,
    discount: normalizeSubscriptionDiscount({ discountType: "NONE", discountValue: 0 }),
    auditAction: "TENANT_SELF_REGISTER",
    actorUserId: null,
    actorRole: "OWNER"
  });

  const handoffCode = createAuthHandoffToken({
    userId: result.owner.id,
    tenantId: result.tenant.id,
    targetSubdomain: cleanSub,
    activeBranchId: "ALL"
  });

  return {
    tenant: result.tenant,
    branch: result.branch,
    sub: result.sub,
    selectedPlanCode: fallbackPlan.code,
    redirectSubdomain: cleanSub,
    handoffCode
  };
}

/**
 * Create a short-lived support handoff token for Superadmin access into a tenant storefront.
 */
export async function createSupportImpersonation(
  actor: ConsoleActor,
  tenantId: string,
  reason?: string
) {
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
      subdomain: targetSubdomain,
      reason: reason?.trim() || "Bantuan teknis Superadmin"
    }
  });

  return {
    handoffCode,
    targetSubdomain,
    tenantName: tenant.name
  };
}

export async function listSupportImpersonations(limit = 50) {
  const rows = await db
    .select({
      id: schema.platformAuditLogs.id,
      createdAt: schema.platformAuditLogs.createdAt,
      actorRole: schema.platformAuditLogs.actorRole,
      actorName: schema.users.fullName,
      actorUsername: schema.users.username,
      targetTenantId: schema.platformAuditLogs.targetTenantId,
      tenantName: schema.tenants.name,
      tenantSubdomain: schema.tenants.subdomain,
      metadata: schema.platformAuditLogs.metadata
    })
    .from(schema.platformAuditLogs)
    .leftJoin(schema.users, eq(schema.platformAuditLogs.actorUserId, schema.users.id))
    .leftJoin(schema.tenants, eq(schema.platformAuditLogs.targetTenantId, schema.tenants.id))
    .where(eq(schema.platformAuditLogs.action, "IMPERSONATE_ENTER"))
    .orderBy(desc(schema.platformAuditLogs.createdAt))
    .limit(limit);

  return rows;
}
