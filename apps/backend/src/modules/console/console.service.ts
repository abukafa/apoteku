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
  createSupportImpersonation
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
      let targetMaxUsers: number | undefined;
      let targetUserQuotaPerBranch: number | undefined;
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
          targetMaxUsers = plan.maxUsers;
          targetUserQuotaPerBranch = plan.userQuotaPerBranch;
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
      actorUserId: actor.userId || null,
      actorRole: actor.role,
      action: "BILLING_VERIFY",
      targetTenantId: inv.tenantId,
      metadata: { invoiceId, invoiceNo: inv.invoiceNo }
    });
  });

  invalidateTenantStatusCache(inv.tenantId);
  return { success: true };
}
