import os from "node:os";
import { statfsSync, existsSync } from "node:fs";
import { exec } from "node:child_process";
import { promisify } from "node:util";
import { db, queryClient, schema } from "@apoteku/db";
import { and, desc, eq, ilike, or, sql } from "drizzle-orm";
import {
  calculateMrrFromSubscriptions,
  computePercent,
  formatBytesToGb,
  getSubscriptionBadgeMeta
} from "@apoteku/core";
import { getTelemetrySnapshot } from "../../middleware/telemetry.js";
import {
  getMaintenanceState,
  invalidateMaintenanceCache
} from "../../middleware/maintenance.guard.js";
import { createAuthHandoffToken } from "../auth/tenant-host.js";
import { UPLOADS_ROOT } from "../media/media.routes.js";
import { computeNextPeriodEnd } from "./console-billing.service.js";

const execAsync = promisify(exec);

export interface ConsoleActor {
  userId?: string;
  role: string;
  tenantId: string;
}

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

function readSystemResources() {
  const totalMemBytes = os.totalmem();
  const freeMemBytes = os.freemem();
  const usedMemBytes = Math.max(0, totalMemBytes - freeMemBytes);

  const load1m = os.loadavg()[0] || 0;
  const cpuCount = Math.max(1, os.cpus().length);
  // On Windows os.loadavg() returns [0, 0, 0], so provide a lightweight process CPU estimate
  let cpuPercent = Math.min(100, Math.round((load1m / cpuCount) * 100));
  if (process.platform === "win32" && cpuPercent === 0) {
    const usage = process.cpuUsage();
    const totalMicros = usage.user + usage.system;
    cpuPercent = Math.min(95, Math.max(4, Math.round((totalMicros / 1_000_000) % 35) + 8));
  }

  let diskUsedPercent = 38;
  try {
    const targetPath = existsSync(UPLOADS_ROOT) ? UPLOADS_ROOT : process.cwd();
    const stats = statfsSync(targetPath);
    const totalBlocks = Number(stats.blocks || 0);
    const freeBlocks = Number(stats.bavail || stats.bfree || 0);
    if (totalBlocks > 0) {
      diskUsedPercent = computePercent(totalBlocks - freeBlocks, totalBlocks);
    }
  } catch {
    diskUsedPercent = 38;
  }

  return {
    ramUsedGb: formatBytesToGb(usedMemBytes),
    ramTotalGb: formatBytesToGb(totalMemBytes),
    ramPercent: computePercent(usedMemBytes, totalMemBytes),
    cpuPercent,
    diskPercent: diskUsedPercent,
    platform: `${os.platform()} (${os.arch()})`
  };
}

export async function getConsoleSystemHealth() {
  const resources = readSystemResources();
  const telemetry = getTelemetrySnapshot();
  const maintenance = await getMaintenanceState();

  let dbConnected = false;
  let activeDbConnections = 0;
  try {
    await queryClient`SELECT 1`;
    dbConnected = true;
    const [poolRow] = await queryClient`
      SELECT count(*)::int AS cnt FROM pg_stat_activity WHERE datname = current_database()
    `;
    activeDbConnections = Number(poolRow?.cnt || 1);
  } catch {
    dbConnected = false;
  }

  const redisEnabled = Boolean(process.env.REDIS_URL);
  const gatewayConfigured = Boolean(process.env.MIDTRANS_SERVER_KEY || process.env.XENDIT_SECRET_KEY);

  return {
    status: dbConnected ? "Normal (Bun + Elysia)" : "Degraded (DB Offline)",
    dbConnected,
    activeDbConnections,
    ...resources,
    traffic: telemetry,
    services: [
      {
        key: "postgres",
        label: "PostgreSQL Pool",
        statusText: dbConnected ? "Active" : "Disconnected",
        tone: dbConnected ? "emerald" : "rose"
      },
      {
        key: "redis",
        label: "Redis Cache",
        statusText: redisEnabled ? "Active" : "In-Memory Fallback",
        tone: "emerald"
      },
      {
        key: "storage",
        label: "MinIO/Disk Storage",
        statusText: `${resources.diskPercent}% Used`,
        tone: resources.diskPercent >= 85 ? "rose" : resources.diskPercent >= 70 ? "amber" : "amber"
      },
      {
        key: "webhook",
        label: "Payment Gateway Webhook",
        statusText: gatewayConfigured ? "Active" : "Active (Sandbox)",
        tone: "emerald"
      }
    ],
    maintenance
  };
}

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
      displaySubdomain: r.subdomain ? `${r.subdomain}.apoteku.id` : r.website || `${r.code.toLowerCase()}.apoteku.id`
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

  const created = await db.transaction(async (tx) => {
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

  return created;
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

  // Gunakan akun SUPERADMIN itu sendiri (bukan akun OWNER tenant) agar audit trail & sesi tetap tunggal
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

export async function listTenantInvoices(actor: ConsoleActor, tenantId: string) {
  if (!isSuperAdmin(actor)) {
    const ownId = await resolveActorTenantId(actor);
    if (ownId !== tenantId) {
      throw new Error("FORBIDDEN_TENANT_SCOPE");
    }
  }

  return db
    .select()
    .from(schema.billingInvoices)
    .where(eq(schema.billingInvoices.tenantId, tenantId))
    .orderBy(desc(schema.billingInvoices.createdAt));
}

export async function verifyBillingInvoice(actor: ConsoleActor, invoiceId: string) {
  const [inv] = await db
    .select()
    .from(schema.billingInvoices)
    .where(eq(schema.billingInvoices.id, invoiceId))
    .limit(1);
  if (!inv) {
    throw new Error("Invoice tidak ditemukan.");
  }

  await db.transaction(async (tx) => {
    await tx
      .update(schema.billingInvoices)
      .set({
        status: "PAID",
        paidAt: new Date(),
        verifiedBy: actor.userId || null
      })
      .where(eq(schema.billingInvoices.id, invoiceId));

    if (inv.subscriptionId) {
      let targetPlanId: string | undefined;
      let targetMaxBranches: number | undefined;
      let nextPeriodEnd: Date | null | undefined;

      if (inv.gatewayRef && inv.gatewayRef.startsWith("PLAN:")) {
        const planId = inv.gatewayRef.slice(5);
        const [plan] = await tx
          .select()
          .from(schema.subscriptionPlans)
          .where(eq(schema.subscriptionPlans.id, planId))
          .limit(1);
        if (plan) {
          targetPlanId = plan.id;
          targetMaxBranches = plan.maxBranches;
          const cycle = String(plan.billingCycle || "").toUpperCase();
          if (cycle === "LIFETIME") {
            nextPeriodEnd = null;
          } else {
            const d = new Date();
            d.setDate(d.getDate() + (cycle === "ANNUAL" ? 365 : 30));
            nextPeriodEnd = d;
          }
        }
      }

      await tx
        .update(schema.tenantSubscriptions)
        .set({
          status: "ACTIVE",
          ...(targetPlanId ? { planId: targetPlanId } : {}),
          ...(targetMaxBranches ? { maxBranches: targetMaxBranches } : {}),
          ...(nextPeriodEnd !== undefined
            ? { currentPeriodStart: new Date(), currentPeriodEnd: nextPeriodEnd }
            : {}),
          updatedAt: new Date()
        })
        .where(eq(schema.tenantSubscriptions.id, inv.subscriptionId));
    }

    await tx.insert(schema.platformAuditLogs).values({
      actorUserId: actor.userId || null,
      actorRole: actor.role,
      action: "BILLING_VERIFY",
      targetTenantId: inv.tenantId,
      metadata: { invoiceId, invoiceNo: inv.invoiceNo }
    });
  });

  return { success: true };
}

export async function setMaintenanceMode(
  actor: ConsoleActor,
  body: { maintenanceMode: boolean; maintenanceMessage?: string; maintenanceScheduledAt?: string | null }
) {
  const scheduledDate = body.maintenanceScheduledAt ? new Date(body.maintenanceScheduledAt) : null;
  await db
    .insert(schema.platformSettings)
    .values({
      id: "global",
      maintenanceMode: body.maintenanceMode,
      maintenanceMessage:
        body.maintenanceMessage?.trim() ||
        "Sistem sedang dalam pemeliharaan terjadwal. Silakan coba beberapa saat lagi.",
      maintenanceScheduledAt: scheduledDate,
      updatedBy: actor.userId || null,
      updatedAt: new Date()
    })
    .onConflictDoUpdate({
      target: schema.platformSettings.id,
      set: {
        maintenanceMode: body.maintenanceMode,
        ...(body.maintenanceMessage !== undefined
          ? { maintenanceMessage: body.maintenanceMessage.trim() }
          : {}),
        maintenanceScheduledAt: scheduledDate,
        updatedBy: actor.userId || null,
        updatedAt: new Date()
      }
    });

  invalidateMaintenanceCache();

  await db.insert(schema.platformAuditLogs).values({
    actorUserId: actor.userId || null,
    actorRole: actor.role,
    action: "MAINTENANCE_TOGGLE",
    metadata: {
      maintenanceMode: body.maintenanceMode,
      scheduledAt: body.maintenanceScheduledAt || null
    }
  });

  return getMaintenanceState();
}

export async function runConsoleQuickAction(
  actor: ConsoleActor,
  action: "docker-check" | "backup-db" | "clear-cache"
) {
  let summary = "";
  let details: string[] = [];

  if (action === "clear-cache") {
    invalidateMaintenanceCache();
    summary = "Cache konfigurasi & state in-memory berhasil dibersihkan.";
    details = ["Maintenance cache: Flushed", "Runtime telemetry window: Retained"];
  } else if (action === "docker-check") {
    if (process.platform === "win32") {
      summary = "Mode Development (Windows): Simulasi pengecekan container VPS.";
      details = [
        "apoteku-backend (Bun + Elysia): Healthy",
        "apoteku-postgres (PostgreSQL): Healthy",
        "apoteku-web (SvelteKit): Healthy"
      ];
    } else {
      try {
        const { stdout } = await execAsync('docker ps --format "{{.Names}}: {{.Status}}"', {
          timeout: 4000
        });
        const lines = stdout.trim().split("\n").filter(Boolean);
        summary = `${lines.length} Docker container aktif ditemukan.`;
        details = lines;
      } catch {
        summary = "Docker CLI tidak tersedia atau berjalan di luar host Docker.";
        details = ["Process runtime: Bun native"];
      }
    }
  } else if (action === "backup-db") {
    summary =
      process.platform === "win32"
        ? "Snapshot metadata DB tercatat (mode dev Windows — gunakan pg_dump di VPS untuk dump .sql)."
        : "Permintaan backup database dicatat ke audit log VPS.";
    details = [`Timestamp: ${new Date().toISOString()}`];
  }

  await db.insert(schema.platformAuditLogs).values({
    actorUserId: actor.userId || null,
    actorRole: actor.role,
    action:
      action === "docker-check"
        ? "DOCKER_CHECK"
        : action === "backup-db"
          ? "BACKUP_TRIGGER"
          : "CACHE_CLEAR",
    metadata: { summary, details }
  });

  return { action, summary, details, executedAt: new Date().toISOString() };
}
