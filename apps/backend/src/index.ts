import { Elysia } from "elysia";
import { cors } from "@elysiajs/cors";
import { swagger } from "@elysiajs/swagger";
import { staticPlugin } from "@elysiajs/static";
import { existsSync, mkdirSync } from "node:fs";
import { queryClient } from "@apoteku/db/client";
import { posRoutes } from "./modules/pos/pos.routes.js";
import { posQrisRoutes, posPaymentsRoutes } from "./modules/pos/pos-qris.routes.js";
import { mediaRoutes, UPLOADS_ROOT } from "./modules/media/media.routes.js";
import { erpRoutes } from "./modules/erp/erp.routes.js";
import { shiftRoutes } from "./modules/shift/shift.routes.js";
import { branchShiftRoutes } from "./modules/shift/branch-shift.routes.js";
import { prescriptionRoutes } from "./modules/prescription/prescription.routes.js";
import { transferRoutes } from "./modules/inventory/transfer.routes.js";
import { opnameRoutes } from "./modules/inventory/opname.routes.js";
import { reconciliationRoutes } from "./modules/inventory/reconciliation.routes.js";
import { financeRoutes } from "./modules/finance/finance.routes.js";
import { returnsRoutes } from "./modules/returns/returns.routes.js";
import { authRoutes } from "./modules/auth/auth.routes.js";
import { reportsRoutes } from "./modules/reports/reports.routes.js";
import { notificationRoutes } from "./modules/notifications/notification.routes.js";
import { consoleRoutes } from "./modules/console/console.routes.js";
import { rbacGuard } from "./middleware/rbac.guard.js";
import { telemetryMiddleware } from "./middleware/telemetry.js";
import { getMaintenanceState, maintenanceGuard } from "./middleware/maintenance.guard.js";
import { tenantMiddleware } from "./middleware/tenant.js";

const PORT = Number(process.env.PORT || 3001);

const ALLOWED_TLS_BASE_DOMAINS = (process.env.ALLOWED_TLS_BASE_DOMAINS || "apoteku.id")
  .split(",")
  .map((d) => d.trim().toLowerCase())
  .filter(Boolean);

const EXTRA_ALLOWED_TLS_HOSTS = new Set(
  (process.env.EXTRA_ALLOWED_TLS_HOSTS || "139-190-110-21.sslip.io")
    .split(",")
    .map((d) => d.trim().toLowerCase())
    .filter(Boolean)
);

const SUBDOMAIN_LABEL_RE = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;

function isAllowedTlsDomain(rawDomain?: string): boolean {
  const domain = String(rawDomain || "").trim().toLowerCase().replace(/\.$/, "");
  if (!domain || domain.length > 253) return false;
  if (EXTRA_ALLOWED_TLS_HOSTS.has(domain)) return true;

  for (const base of ALLOWED_TLS_BASE_DOMAINS) {
    if (domain === base) return true;
    const suffix = `.${base}`;
    if (domain.endsWith(suffix)) {
      const sub = domain.slice(0, -suffix.length);
      if (SUBDOMAIN_LABEL_RE.test(sub)) return true;
    }
  }
  return false;
}

// Ensure uploads folder exists before staticPlugin mounts
if (!existsSync(UPLOADS_ROOT)) {
  mkdirSync(UPLOADS_ROOT, { recursive: true });
}

export const app = new Elysia()
  .use(
    cors({
      origin: true,
      credentials: true,
      methods: ["GET", "POST", "PUT", "DELETE", "PATCH", "HEAD", "OPTIONS"],
      allowedHeaders: [
        "Content-Type",
        "Authorization",
        "x-tenant-id",
        "x-tenant-host",
        "x-branch-id",
        "x-user-id",
        "x-user-role",
        "x-custom-permissions",
        "x-device-id"
      ]
    })
  )
  .use(
    swagger({
      path: "/swagger",
      documentation: {
        info: {
          title: "Apoteku Backend Engine API",
          version: "1.0.0",
          description:
            "High-Performance Pharmacy ERP & POS Sync Engine (Bun + Elysia + Drizzle PostgreSQL)"
        }
      }
    })
  )
  .use(
    staticPlugin({
      assets: UPLOADS_ROOT,
      prefix: "/uploads",
      alwaysStatic: false
    })
  )
  .get("/health", async () => {
    let dbStatus: "connected" | "disconnected" = "disconnected";
    try {
      await queryClient`SELECT 1`;
      dbStatus = "connected";
    } catch {
      dbStatus = "disconnected";
    }

    const maintenance = await getMaintenanceState();
    const overallStatus =
      dbStatus !== "connected"
        ? "degraded"
        : maintenance.maintenanceMode
          ? "maintenance"
          : "ok";

    return {
      status: overallStatus,
      db: dbStatus,
      maintenance: {
        active: maintenance.maintenanceMode,
        message: maintenance.maintenanceMessage,
        scheduledAt: maintenance.maintenanceScheduledAt
      },
      service: "apoteku-backend",
      engine: "Bun + Elysia.js",
      timestamp: new Date().toISOString()
    };
  })
  .onError({ as: "global" }, ({ code, error, request, set }) => {
    const url = (() => {
      try {
        return new URL(request.url);
      } catch {
        return null;
      }
    })();
    const path = url?.pathname || "/";
    const timestamp = new Date().toISOString();
    const errorId = `ERR-${Date.now().toString(36).toUpperCase()}`;

    if (code === "NOT_FOUND") {
      set.status = 404;
      return {
        success: false,
        error: "NOT_FOUND",
        message: `Endpoint API "${path}" tidak ditemukan di server.`,
        errorId,
        path,
        timestamp
      };
    }

    if (code === "VALIDATION" || code === "PARSE") {
      set.status = 400;
      const errMsg = error instanceof Error ? error.message : "Format data permintaan tidak valid.";
      return {
        success: false,
        error: code,
        message: errMsg.length > 260 ? "Format data atau parameter permintaan tidak valid." : errMsg,
        errorId,
        path,
        timestamp
      };
    }

    const rawStatus = Number((error as any)?.status || set.status || 500);
    const httpStatus = rawStatus >= 400 && rawStatus < 600 ? rawStatus : 500;
    set.status = httpStatus;

    console.error(`[Backend Global Error ${errorId}] ${request.method} ${path}:`, error);

    return {
      success: false,
      error: httpStatus >= 500 ? "INTERNAL_SERVER_ERROR" : String(code || "REQUEST_ERROR"),
      message:
        httpStatus >= 500
          ? "Terjadi kesalahan internal pada server saat memproses permintaan Anda."
          : error instanceof Error && error.message
            ? error.message
            : "Permintaan tidak dapat diproses oleh server.",
      errorId,
      path,
      timestamp
    };
  })
  .get("/internal/caddy-allow", ({ query, set }) => {
    const domain = typeof query?.domain === "string" ? query.domain : "";
    if (isAllowedTlsDomain(domain)) {
      set.status = 200;
      return "allowed";
    }
    set.status = 403;
    return "denied";
  })
  .use(telemetryMiddleware)
  .use(maintenanceGuard)
  .use(rbacGuard)
  .use(tenantMiddleware)
  .use(consoleRoutes)
  .use(posRoutes)
  .use(posQrisRoutes)
  .use(posPaymentsRoutes)
  .use(mediaRoutes)
  .use(erpRoutes)
  .use(shiftRoutes)
  .use(branchShiftRoutes)
  .use(prescriptionRoutes)
  .use(transferRoutes)
  .use(opnameRoutes)
  .use(reconciliationRoutes)
  .use(financeRoutes)
  .use(returnsRoutes)
  .use(authRoutes)
  .use(reportsRoutes)
  .use(notificationRoutes);

if (process.env.APOTEKU_TEST_NO_LISTEN !== "1") {
  app.listen({ port: PORT, idleTimeout: 60 }, ({ hostname, port }) => {
    console.log(`🚀 [Apoteku Backend] Server running at http://${hostname}:${port}`);
    console.log(`📚 [Swagger Docs] Available at http://${hostname}:${port}/swagger`);
  });
}

export type App = typeof app;
// Reload trigger: RBAC strict finance:cashflow:manage audit verification


