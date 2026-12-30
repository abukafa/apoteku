import { db, schema } from "@apoteku/db";
import { desc, eq } from "drizzle-orm";
import { invalidateTenantStatusCache } from "../../middleware/tenant.js";
import {
  isSuperAdmin,
  resolveActorTenantId,
  type ConsoleActor
} from "./console-health.service.js";

export type { ConsoleActor } from "./console-health.service.js";
export {
  getConsoleSystemHealth,
  getConsoleTrafficLogs,
  runConsoleQuickAction,
  setMaintenanceMode
} from "./console-health.service.js";
export {
  getConsoleOverview,
  listConsoleTenants,
  updateConsoleTenant
} from "./console-tenant.service.js";
export {
  createConsoleTenant,
  createSupportImpersonation,
  listSupportImpersonations
} from "./console-provisioning.service.js";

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

export async function activatePaidBillingInvoice(
  invoiceId: string,
  opts?: {
    verifiedBy?: string | null;
    actorRole?: string;
    auditAction?: string;
    metadata?: Record<string, unknown>;
  }
) {
  const [inv] = await db
    .select()
    .from(schema.billingInvoices)
    .where(eq(schema.billingInvoices.id, invoiceId))
    .limit(1);
  if (!inv) {
    throw new Error("Invoice tidak ditemukan.");
  }

  if (inv.status === "PAID") {
    return { success: true, alreadyPaid: true, invoice: inv };
  }

  await db.transaction(async (tx) => {
    await tx
      .update(schema.billingInvoices)
      .set({
        status: "PAID",
        paidAt: new Date(),
        verifiedBy: opts?.verifiedBy || null
      })
      .where(eq(schema.billingInvoices.id, invoiceId));

    if (inv.subscriptionId) {
      let targetPlanId: string | undefined;
      let targetMaxBranches: number | undefined;
      let targetMaxUsers: number | undefined;
      let targetUserQuotaPerBranch: number | undefined;
      let nextPeriodEnd: Date | null | undefined;

      if (inv.gatewayRef && (inv.gatewayRef.startsWith("PLAN:") || inv.gatewayRef.startsWith("RENEW:"))) {
        const isEarlyRenewal = inv.gatewayRef.startsWith("RENEW:");
        const planId = inv.gatewayRef.slice(isEarlyRenewal ? 6 : 5);
        const [plan] = await tx
          .select()
          .from(schema.subscriptionPlans)
          .where(eq(schema.subscriptionPlans.id, planId))
          .limit(1);
        if (plan) {
          targetPlanId = plan.id;
          targetMaxBranches = plan.maxBranches;
          targetMaxUsers = plan.maxUsers;
          targetUserQuotaPerBranch = plan.userQuotaPerBranch;
          const cycle = String(plan.billingCycle || "").toUpperCase();
          if (cycle === "LIFETIME") {
            nextPeriodEnd = null;
          } else {
            const [curSub] = await tx
              .select({ currentPeriodEnd: schema.tenantSubscriptions.currentPeriodEnd })
              .from(schema.tenantSubscriptions)
              .where(eq(schema.tenantSubscriptions.id, inv.subscriptionId))
              .limit(1);
            const now = new Date();
            const baseDate =
              isEarlyRenewal && curSub?.currentPeriodEnd && new Date(curSub.currentPeriodEnd).getTime() > now.getTime()
                ? new Date(curSub.currentPeriodEnd)
                : now;
            baseDate.setDate(baseDate.getDate() + (cycle === "ANNUAL" ? 365 : 30));
            nextPeriodEnd = baseDate;
          }
        }
      }

      await tx
        .update(schema.tenantSubscriptions)
        .set({
          status: "ACTIVE",
          scheduledPlanId: null,
          scheduledAt: null,
          ...(targetPlanId ? { planId: targetPlanId } : {}),
          ...(targetMaxBranches !== undefined ? { maxBranches: targetMaxBranches } : {}),
          ...(targetMaxUsers !== undefined ? { maxUsers: targetMaxUsers } : {}),
          ...(targetUserQuotaPerBranch !== undefined
            ? { userQuotaPerBranch: targetUserQuotaPerBranch }
            : {}),
          ...(nextPeriodEnd !== undefined
            ? { currentPeriodStart: new Date(), currentPeriodEnd: nextPeriodEnd }
            : {}),
          updatedAt: new Date()
        })
        .where(eq(schema.tenantSubscriptions.id, inv.subscriptionId));
    }

    await tx.insert(schema.platformAuditLogs).values({
      actorUserId: opts?.verifiedBy || null,
      actorRole: opts?.actorRole || "SYSTEM",
      action: opts?.auditAction || "BILLING_VERIFY",
      targetTenantId: inv.tenantId,
      metadata: {
        invoiceId,
        invoiceNo: inv.invoiceNo,
        ...(opts?.metadata || {})
      }
    });
  });

  invalidateTenantStatusCache(inv.tenantId);
  return { success: true, alreadyPaid: false };
}

export async function verifyBillingInvoice(actor: ConsoleActor, invoiceId: string) {
  if (!isSuperAdmin(actor)) {
    throw new Error("FORBIDDEN_SUPERADMIN_ONLY");
  }
  return activatePaidBillingInvoice(invoiceId, {
    verifiedBy: actor.userId || null,
    actorRole: actor.role,
    auditAction: "BILLING_VERIFY"
  });
}
