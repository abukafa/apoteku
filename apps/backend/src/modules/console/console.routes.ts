import { Elysia, t } from "elysia";
import {
  createConsoleTenant,
  createSupportImpersonation,
  getConsoleOverview,
  getConsoleSystemHealth,
  listConsoleTenants,
  listTenantInvoices,
  runConsoleQuickAction,
  setMaintenanceMode,
  updateConsoleTenant,
  verifyBillingInvoice,
  type ConsoleActor
} from "./console.service.js";
import {
  createBillingInvoice,
  getBillingOverview,
  getBranchesQuotaOverview,
  getOnboardingOverview,
  submitInvoicePayment
} from "./console-modules.service.js";
import {
  createSubscriptionPlan,
  generateDueRenewalInvoices,
  getInvoiceDynamicQris,
  requestPlanUpgrade,
  updateQrisBillingConfig,
  updateSubscriptionPlan
} from "./console-billing.service.js";
import { db, schema } from "@apoteku/db";
import { desc } from "drizzle-orm";

function getActor(ctx: {
  currentUserId?: string;
  currentUserRole?: string;
  tenant?: { tenantId?: string };
}): ConsoleActor {
  return {
    userId: ctx.currentUserId,
    role: String(ctx.currentUserRole || "GUEST").toUpperCase(),
    tenantId: ctx.tenant?.tenantId || ""
  };
}

export const consoleRoutes = new Elysia({ prefix: "/api/console" })
  .get("/overview", async ({ currentUserId, currentUserRole, tenant, set }: any) => {
    try {
      const data = await getConsoleOverview(getActor({ currentUserId, currentUserRole, tenant }));
      return { success: true, data };
    } catch (err: any) {
      set.status = 500;
      return { success: false, error: err.message };
    }
  })

  .get(
    "/tenants",
    async ({ currentUserId, currentUserRole, tenant, query, set }: any) => {
      try {
        const data = await listConsoleTenants(getActor({ currentUserId, currentUserRole, tenant }), {
          search: query.search,
          planCode: query.planCode,
          status: query.status,
          page: query.page ? Number(query.page) : 1,
          limit: query.limit ? Number(query.limit) : 10
        });
        return { success: true, data };
      } catch (err: any) {
        set.status = 500;
        return { success: false, error: err.message };
      }
    },
    {
      query: t.Object({
        search: t.Optional(t.String()),
        planCode: t.Optional(t.String()),
        status: t.Optional(t.String()),
        page: t.Optional(t.String()),
        limit: t.Optional(t.String())
      })
    }
  )

  .post(
    "/tenants",
    async ({ currentUserId, currentUserRole, tenant, body, set }: any) => {
      try {
        const data = await createConsoleTenant(
          getActor({ currentUserId, currentUserRole, tenant }),
          body
        );
        return { success: true, message: "Tenant apotek baru berhasil dibuat.", data };
      } catch (err: any) {
        set.status = 400;
        return { success: false, error: err.message };
      }
    },
    {
      body: t.Object({
        name: t.String(),
        subdomain: t.String(),
        planCode: t.String(),
        ownerName: t.String(),
        ownerEmail: t.String(),
        ownerUsername: t.String(),
        ownerPassword: t.String(),
        branchName: t.Optional(t.String()),
        phone: t.Optional(t.String())
      })
    }
  )

  .patch(
    "/tenants/:id",
    async ({ currentUserId, currentUserRole, tenant, params, body, set }: any) => {
      try {
        const data = await updateConsoleTenant(
          getActor({ currentUserId, currentUserRole, tenant }),
          params.id,
          body
        );
        return { success: true, message: "Data tenant berhasil diperbarui.", data };
      } catch (err: any) {
        set.status = 400;
        return { success: false, error: err.message };
      }
    },
    {
      body: t.Object({
        name: t.Optional(t.String()),
        planCode: t.Optional(t.String()),
        subscriptionStatus: t.Optional(t.String()),
        maxBranches: t.Optional(t.Number()),
        isActive: t.Optional(t.Boolean())
      })
    }
  )

  .post("/tenants/:id/impersonate", async ({ currentUserId, currentUserRole, tenant, params, set }: any) => {
    try {
      const data = await createSupportImpersonation(
        getActor({ currentUserId, currentUserRole, tenant }),
        params.id
      );
      return { success: true, data };
    } catch (err: any) {
      set.status = 400;
      return { success: false, error: err.message };
    }
  })

  .get("/billing/tenants/:id/invoices", async ({ currentUserId, currentUserRole, tenant, params, set }: any) => {
    try {
      const data = await listTenantInvoices(
        getActor({ currentUserId, currentUserRole, tenant }),
        params.id
      );
      return { success: true, data };
    } catch (err: any) {
      set.status = err.message === "FORBIDDEN_TENANT_SCOPE" ? 403 : 400;
      return { success: false, error: err.message };
    }
  })

  .post("/billing/invoices/:id/verify", async ({ currentUserId, currentUserRole, tenant, params, set }: any) => {
    try {
      const data = await verifyBillingInvoice(
        getActor({ currentUserId, currentUserRole, tenant }),
        params.id
      );
      return { success: true, message: "Pembayaran invoice berhasil diverifikasi.", data };
    } catch (err: any) {
      set.status = 400;
      return { success: false, error: err.message };
    }
  })

  // Webhook stub untuk Midtrans / Xendit (public endpoint)
  .post("/billing/webhook/:gateway", async ({ params, body }) => {
    return {
      success: true,
      received: true,
      gateway: String(params.gateway || "").toUpperCase(),
      payloadKeys: body && typeof body === "object" ? Object.keys(body) : []
    };
  })

  .get("/system/health", async () => {
    const data = await getConsoleSystemHealth();
    return { success: true, data };
  })

  .post(
    "/system/maintenance",
    async ({ currentUserId, currentUserRole, tenant, body, set }: any) => {
      try {
        const data = await setMaintenanceMode(
          getActor({ currentUserId, currentUserRole, tenant }),
          body
        );
        return { success: true, data };
      } catch (err: any) {
        set.status = 400;
        return { success: false, error: err.message };
      }
    },
    {
      body: t.Object({
        maintenanceMode: t.Boolean(),
        maintenanceMessage: t.Optional(t.String()),
        maintenanceScheduledAt: t.Optional(t.Nullable(t.String()))
      })
    }
  )

  .post("/system/action/:action", async ({ currentUserId, currentUserRole, tenant, params, set }: any) => {
    const action = params.action as "docker-check" | "backup-db" | "clear-cache";
    if (!["docker-check", "backup-db", "clear-cache"].includes(action)) {
      set.status = 400;
      return { success: false, error: "Aksi sistem tidak dikenal." };
    }
    const data = await runConsoleQuickAction(
      getActor({ currentUserId, currentUserRole, tenant }),
      action
    );
    return { success: true, data };
  })

  .get("/system/audit-logs", async () => {
    const logs = await db
      .select()
      .from(schema.platformAuditLogs)
      .orderBy(desc(schema.platformAuditLogs.createdAt))
      .limit(100);
    return { success: true, data: logs };
  })

  .get(
    "/onboarding",
    async ({ currentUserId, currentUserRole, tenant, query, set }: any) => {
      try {
        const data = await getOnboardingOverview(
          getActor({ currentUserId, currentUserRole, tenant }),
          query.search
        );
        return { success: true, data };
      } catch (err: any) {
        set.status = 500;
        return { success: false, error: err.message };
      }
    },
    { query: t.Object({ search: t.Optional(t.String()) }) }
  )

  .get(
    "/billing/overview",
    async ({ currentUserId, currentUserRole, tenant, query, set }: any) => {
      try {
        const data = await getBillingOverview(
          getActor({ currentUserId, currentUserRole, tenant }),
          { search: query.search, status: query.status }
        );
        return { success: true, data };
      } catch (err: any) {
        set.status = 500;
        return { success: false, error: err.message };
      }
    },
    { query: t.Object({ search: t.Optional(t.String()), status: t.Optional(t.String()) }) }
  )

  .post(
    "/billing/invoices",
    async ({ currentUserId, currentUserRole, tenant, body, set }: any) => {
      try {
        const data = await createBillingInvoice(
          getActor({ currentUserId, currentUserRole, tenant }),
          body
        );
        return { success: true, message: "Invoice baru berhasil dibuat.", data };
      } catch (err: any) {
        set.status = 400;
        return { success: false, error: err.message };
      }
    },
    {
      body: t.Object({
        tenantId: t.String(),
        amount: t.Number(),
        paymentMethod: t.Optional(t.String()),
        notes: t.Optional(t.String())
      })
    }
  )

  .post(
    "/billing/invoices/:id/submit-payment",
    async ({ currentUserId, currentUserRole, tenant, params, body, set }: any) => {
      try {
        const data = await submitInvoicePayment(
          getActor({ currentUserId, currentUserRole, tenant }),
          params.id,
          body
        );
        return { success: true, message: "Konfirmasi pembayaran QRIS dikirim untuk verifikasi.", data };
      } catch (err: any) {
        set.status = err.message === "FORBIDDEN_TENANT_SCOPE" ? 403 : 400;
        return { success: false, error: err.message };
      }
    },
    {
      body: t.Object({
        paymentMethod: t.Optional(t.String()),
        gatewayRef: t.Optional(t.String()),
        notes: t.Optional(t.String())
      })
    }
  )

  .get(
    "/branches",
    async ({ currentUserId, currentUserRole, tenant, query, set }: any) => {
      try {
        const data = await getBranchesQuotaOverview(
          getActor({ currentUserId, currentUserRole, tenant }),
          query.search
        );
        return { success: true, data };
      } catch (err: any) {
        set.status = 500;
        return { success: false, error: err.message };
      }
    },
    { query: t.Object({ search: t.Optional(t.String()) }) }
  )

  .post(
    "/billing/plans",
    async ({ currentUserId, currentUserRole, tenant, body, set }: any) => {
      try {
        const data = await createSubscriptionPlan(
          getActor({ currentUserId, currentUserRole, tenant }),
          body
        );
        return { success: true, message: "Paket subscription berhasil dibuat.", data };
      } catch (err: any) {
        set.status = 400;
        return { success: false, error: err.message };
      }
    },
    {
      body: t.Object({
        code: t.String(),
        name: t.String(),
        billingCycle: t.String(),
        price: t.Number(),
        maxBranches: t.Number(),
        trialDays: t.Optional(t.Number())
      })
    }
  )

  .patch(
    "/billing/plans/:id",
    async ({ currentUserId, currentUserRole, tenant, params, body, set }: any) => {
      try {
        const data = await updateSubscriptionPlan(
          getActor({ currentUserId, currentUserRole, tenant }),
          params.id,
          body
        );
        return { success: true, message: "Paket subscription berhasil diperbarui.", data };
      } catch (err: any) {
        set.status = 400;
        return { success: false, error: err.message };
      }
    },
    {
      body: t.Object({
        name: t.Optional(t.String()),
        price: t.Optional(t.Number()),
        maxBranches: t.Optional(t.Number()),
        trialDays: t.Optional(t.Number()),
        isActive: t.Optional(t.Boolean())
      })
    }
  )

  .post(
    "/billing/qris-config",
    async ({ currentUserId, currentUserRole, tenant, body, set }: any) => {
      try {
        const data = await updateQrisBillingConfig(
          getActor({ currentUserId, currentUserRole, tenant }),
          body
        );
        return { success: true, message: "Konfigurasi QRIS Dinamis & Auto-Billing disimpan.", data };
      } catch (err: any) {
        set.status = 400;
        return { success: false, error: err.message };
      }
    },
    {
      body: t.Object({
        qrisStaticPayload: t.String(),
        qrisMerchantName: t.Optional(t.String()),
        billingAutoGenerateDaysBefore: t.Optional(t.Number())
      })
    }
  )

  .post("/billing/auto-generate", async ({ currentUserId, currentUserRole, tenant, set }: any) => {
    try {
      const data = await generateDueRenewalInvoices(
        getActor({ currentUserId, currentUserRole, tenant })
      );
      return {
        success: true,
        message: `${data.generatedCount} tagihan perpanjangan otomatis diterbitkan.`,
        data
      };
    } catch (err: any) {
      set.status = 400;
      return { success: false, error: err.message };
    }
  })

  .post(
    "/billing/upgrade",
    async ({ currentUserId, currentUserRole, tenant, body, set }: any) => {
      try {
        const data = await requestPlanUpgrade(
          getActor({ currentUserId, currentUserRole, tenant }),
          body
        );
        return { success: true, data };
      } catch (err: any) {
        set.status = 400;
        return { success: false, error: err.message };
      }
    },
    {
      body: t.Object({
        tenantId: t.Optional(t.String()),
        planId: t.String(),
        paymentMethod: t.Optional(t.String())
      })
    }
  )

  .get("/billing/invoices/:id/qris", async ({ currentUserId, currentUserRole, tenant, params, set }: any) => {
    try {
      const data = await getInvoiceDynamicQris(
        getActor({ currentUserId, currentUserRole, tenant }),
        params.id
      );
      return { success: true, data };
    } catch (err: any) {
      set.status = err.message === "FORBIDDEN_TENANT_SCOPE" ? 403 : 400;
      return { success: false, error: err.message };
    }
  });
