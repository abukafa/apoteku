import { Elysia, t } from "elysia";
import { db, schema } from "@apoteku/db";
import { desc } from "drizzle-orm";
import { toConsoleActor } from "./console-health.service.js";
import {
  createConsoleTenant,
  createSupportImpersonation,
  getConsoleOverview,
  getConsoleSystemHealth,
  listConsoleTenants,
  runConsoleQuickAction,
  setMaintenanceMode,
  updateConsoleTenant
} from "./console.service.js";
import { getBranchesQuotaOverview, getOnboardingOverview } from "./console-modules.service.js";
import { updateTenantSubscriptionDiscount } from "./console-billing.service.js";
import { consoleBillingRoutes } from "./console-billing.routes.js";

export const consoleRoutes = new Elysia({ prefix: "/api/console" })
  .get("/overview", async ({ currentUserId, currentUserRole, tenant, set }: any) => {
    try {
      const data = await getConsoleOverview(toConsoleActor({ currentUserId, currentUserRole, tenant }));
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
        const data = await listConsoleTenants(
          toConsoleActor({ currentUserId, currentUserRole, tenant }),
          {
            search: query.search,
            planCode: query.planCode,
            status: query.status,
            page: query.page ? Number(query.page) : 1,
            limit: query.limit ? Number(query.limit) : 10
          }
        );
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
          toConsoleActor({ currentUserId, currentUserRole, tenant }),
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
        phone: t.Optional(t.String()),
        discountType: t.Optional(t.String()),
        discountValue: t.Optional(t.Number()),
        voucherCode: t.Optional(t.String()),
        discountNotes: t.Optional(t.String())
      })
    }
  )

  .patch(
    "/tenants/:id",
    async ({ currentUserId, currentUserRole, tenant, params, body, set }: any) => {
      try {
        const data = await updateConsoleTenant(
          toConsoleActor({ currentUserId, currentUserRole, tenant }),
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
        maxUsers: t.Optional(t.Number()),
        userQuotaPerBranch: t.Optional(t.Number()),
        discountType: t.Optional(t.String()),
        discountValue: t.Optional(t.Number()),
        voucherCode: t.Optional(t.Nullable(t.String())),
        discountNotes: t.Optional(t.Nullable(t.String())),
        isActive: t.Optional(t.Boolean())
      })
    }
  )

  .patch(
    "/tenants/:id/discount",
    async ({ currentUserId, currentUserRole, tenant, params, body, set }: any) => {
      try {
        const data = await updateTenantSubscriptionDiscount(
          toConsoleActor({ currentUserId, currentUserRole, tenant }),
          params.id,
          body
        );
        return { success: true, message: "Diskon langganan tenant diperbarui.", data };
      } catch (err: any) {
        set.status = 400;
        return { success: false, error: err.message };
      }
    },
    {
      body: t.Object({
        discountType: t.String(),
        discountValue: t.Number(),
        voucherCode: t.Optional(t.Nullable(t.String())),
        discountNotes: t.Optional(t.Nullable(t.String()))
      })
    }
  )

  .post("/tenants/:id/impersonate", async ({ currentUserId, currentUserRole, tenant, params, set }: any) => {
    try {
      const data = await createSupportImpersonation(
        toConsoleActor({ currentUserId, currentUserRole, tenant }),
        params.id
      );
      return { success: true, data };
    } catch (err: any) {
      set.status = 400;
      return { success: false, error: err.message };
    }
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
          toConsoleActor({ currentUserId, currentUserRole, tenant }),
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
      toConsoleActor({ currentUserId, currentUserRole, tenant }),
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
          toConsoleActor({ currentUserId, currentUserRole, tenant }),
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
    "/branches",
    async ({ currentUserId, currentUserRole, tenant, query, set }: any) => {
      try {
        const data = await getBranchesQuotaOverview(
          toConsoleActor({ currentUserId, currentUserRole, tenant }),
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

  .use(consoleBillingRoutes);
