import { Elysia } from "elysia";
import {
  getFinancialReport,
  getSalesShiftsReport,
  getSipnapReport,
  getParetoReport
} from "./reports.service.js";

export const reportsRoutes = new Elysia({ prefix: "/api/reports" })
  .derive((ctx: any) => {
    const tenantId = ctx.tenant?.tenantId || (ctx.headers?.["x-tenant-id"] as string) || undefined;
    const assignedBranchId = ctx.tenant?.assignedBranchId || null;
    const branchId = assignedBranchId || (ctx.headers?.["x-branch-id"] as string) || undefined;
    return { tenantId, assignedBranchId, branchId };
  })

  // 1. FINANCIAL SUMMARY (LABA RUGI & OMZET)
  .get("/financial", async ({ tenantId }: any) => {
    try {
      const data = await getFinancialReport(tenantId);
      return { success: true, data };
    } catch (err: any) {
      return { success: false, error: err.message };
    }
  })

  // 2. REKAPITULASI OMZET, HPP & LABA KOTOR PER SHIFT KASIR
  .get("/sales-shifts", async ({ query, tenantId, assignedBranchId }: any) => {
    try {
      const data = await getSalesShiftsReport({
        tenantId,
        assignedBranchId,
        branchId: query.branchId,
        period: query.period
      });
      return { success: true, data };
    } catch (err: any) {
      console.error("[Reports] /sales-shifts error:", err);
      return { success: false, error: err.message, data: [] };
    }
  })

  // 3. LAPORAN RESMI SIPNAP KEMENKES (NARKOTIKA, PSIKOTROPIKA & PREKURSOR)
  .get("/sipnap", async ({ query, tenantId, assignedBranchId }: any) => {
    try {
      const data = await getSipnapReport({
        tenantId,
        assignedBranchId,
        branchId: query.branchId,
        category: query.category,
        period: query.period
      });
      return { success: true, data };
    } catch (err: any) {
      console.error("[Reports] /sipnap error:", err);
      return { success: false, error: err.message, data: [] };
    }
  })

  // 4. ANALISIS PARETO ABC (HUKUM 80/20 PENGENDALIAN PERPUTARAN INVENTORI)
  .get("/pareto", async ({ query, tenantId, assignedBranchId }: any) => {
    try {
      const data = await getParetoReport({
        tenantId,
        assignedBranchId,
        branchId: query.branchId,
        period: query.period
      });
      return { success: true, data };
    } catch (err: any) {
      console.error("[Reports] /pareto error:", err);
      return { success: false, error: err.message, data: [] };
    }
  });
