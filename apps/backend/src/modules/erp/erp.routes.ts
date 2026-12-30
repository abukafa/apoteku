import { Elysia } from "elysia";
import { erpDashboardRoutes } from "./erp-dashboard.routes.js";
import { erpProductsRoutes } from "./erp-products.routes.js";
import { erpBundlesRoutes } from "./erp-bundles.routes.js";
import { erpSuppliersRoutes } from "./erp-suppliers.routes.js";
import { erpCustomersRoutes } from "./erp-customers.routes.js";
import { erpSalesRoutes } from "./erp-sales.routes.js";
import { erpPurchasesRoutes } from "./erp-purchases.routes.js";
import { erpOrdersRoutes } from "./erp-orders.routes.js";

/**
 * Aggregator router ERP (/api/*) — terpecah per domain agar modular & bebas duplikasi.
 */
export const erpRoutes = new Elysia({ prefix: "/api" })
  .use(erpDashboardRoutes)
  .use(erpProductsRoutes)
  .use(erpBundlesRoutes)
  .use(erpSuppliersRoutes)
  .use(erpCustomersRoutes)
  .use(erpSalesRoutes)
  .use(erpPurchasesRoutes)
  .use(erpOrdersRoutes);
