import { Elysia } from "elysia";
import { cors } from "@elysiajs/cors";
import { swagger } from "@elysiajs/swagger";
import { staticPlugin } from "@elysiajs/static";
import { existsSync, mkdirSync } from "node:fs";
import { queryClient } from "@apoteku/db/client";
import { posRoutes } from "./modules/pos/pos.routes.js";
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
import { maintenanceGuard } from "./middleware/maintenance.guard.js";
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
        "x-custom-permissions"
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

    return {
      status: "ok",
      db: dbStatus,
      service: "apoteku-backend",
      engine: "Bun + Elysia.js",
      timestamp: new Date().toISOString()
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


