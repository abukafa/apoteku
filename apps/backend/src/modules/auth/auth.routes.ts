import { Elysia } from "elysia";
import { authSessionRoutes } from "./auth-session.routes.js";
import { authAccountRoutes } from "./auth-account.routes.js";
import { usersRoutes } from "./users.routes.js";
import { tenantRoutes } from "./tenant.routes.js";
import { branchesRoutes } from "./branches.routes.js";
import { inventoryLocationsRoutes } from "./inventory-locations.routes.js";

/**
 * Auth, Users, Tenant, Branches, & Inventory Locations API Composer (/api/*).
 * Seluruh sub-domain dipisahkan per file (≤ 500 baris) agar mudah dirawat
 * sembari menjaga kontrak prefix `/api` dan cakupan RBAC tetap identik.
 */
export const authRoutes = new Elysia({ prefix: "/api" })
  .use(authSessionRoutes)
  .use(authAccountRoutes)
  .use(usersRoutes)
  .use(tenantRoutes)
  .use(branchesRoutes)
  .use(inventoryLocationsRoutes);
