import { Elysia, t } from "elysia";
import { requireTenantId } from "../auth/tenant-scope.js";
import { listOpnameHistory, searchQuickCountProducts } from "./opname-read.service.js";
import { executeRecordOpname } from "./opname-write.service.js";
import { approveOpnameDocument, updateOpnameReviewStatus } from "./opname-approval.service.js";
import { getQuickCountNetworkInfo, getStockLedger } from "./opname-ledger.service.js";

export const opnameRoutes = new Elysia({ prefix: "/api/inventory" })
  .derive((ctx: any) => {
    const tenantId = ctx.tenant?.tenantId || (ctx.headers?.["x-tenant-id"] as string) || undefined;
    const assignedBranchId = ctx.tenant?.assignedBranchId || null;
    const branchId = (ctx.headers?.["x-branch-id"] as string) || undefined;
    const userId = ctx.tenant?.userId || (ctx.headers?.["x-user-id"] as string) || undefined;
    return { tenantId, assignedBranchId, branchId, userId };
  })

  // 1. GET OPNAME HISTORY & PENDING QUICK COUNTS
  .get(
    "/opname",
    async ({ query, branchId, tenantId: rawTenantId, assignedBranchId }: any) => {
      try {
        const tenantId = requireTenantId(rawTenantId, "riwayat stok opname");
        const data = await listOpnameHistory({
          tenantId,
          branchId: query.branch_id || branchId,
          assignedBranchId,
          status: query.status,
          limit: query.limit ? Number(query.limit) : 100
        });
        return { success: true, data };
      } catch (err: any) {
        console.error("[Inventory GET /opname error]:", err);
        return { success: false, error: err.message, data: [] };
      }
    },
    {
      query: t.Object({
        branch_id: t.Optional(t.String()),
        status: t.Optional(t.String()),
        limit: t.Optional(t.Numeric())
      })
    }
  )

  // 2. SEARCH PRODUK UNTUK SO KILAT (MOBILE SCANNER)
  .get(
    "/quick-count/search",
    async ({ query, branchId: headerBranchId, tenantId: rawTenantId, assignedBranchId }: any) => {
      try {
        const tenantId = requireTenantId(rawTenantId, "pencarian quick-count");
        const data = await searchQuickCountProducts({
          tenantId,
          q: query.q || "",
          branchId: query.branch_id || headerBranchId,
          assignedBranchId
        });
        return { success: true, data };
      } catch (err: any) {
        console.error("[Quick Count Search error]:", err);
        return { success: false, error: err.message, data: [] };
      }
    },
    {
      query: t.Object({
        q: t.String(),
        branch_id: t.Optional(t.String())
      })
    }
  )

  // 2b. GET SERVER LAN NETWORK INFO (UNTUK QR CODE SCANNER HP)
  .get("/quick-count/network-info", async () => {
    try {
      const data = await getQuickCountNetworkInfo();
      return { success: true, data };
    } catch (err: any) {
      return { success: false, error: err.message, data: { primaryIp: "127.0.0.1", interfaces: [] } };
    }
  })

  // 3a. RECORD STOCK OPNAME (SUPERVISOR / OWNER DENGAN IZIN OPNAME / ADJUST)
  .post(
    "/opname",
    async ({ body, tenantId: headerTenantId, assignedBranchId, branchId: headerBranchId, userId }: any) =>
      executeRecordOpname({ body, headerTenantId, assignedBranchId, headerBranchId, userId, forcePending: false })
  )

  // 3b. SUBMIT LEMBAR PENCACAHAN FISIK OPNAME (PENDING APPROVAL)
  .post(
    "/quick-count/submit",
    async ({ body, tenantId: headerTenantId, assignedBranchId, branchId: headerBranchId, userId }: any) =>
      executeRecordOpname({ body, headerTenantId, assignedBranchId, headerBranchId, userId, forcePending: true })
  )

  // 4. APPROVE SO KILAT DENGAN RUMUS DELTA RECONCILIATION
  .post("/opname/:id/approve", async ({ params, tenantId, userId }: any) =>
    approveOpnameDocument({ adjustmentId: params.id, tenantId, userId })
  )

  // 5. REJECT / BATALKAN SO KILAT
  .post("/opname/:id/reject", async ({ params, body, tenantId, userId }: any) =>
    updateOpnameReviewStatus({
      adjustmentId: params.id,
      tenantId,
      userId,
      targetStatus: "REJECTED",
      notes: body?.notes
    })
  )

  // 6. MINTA HITUNG ULANG (RECOUNT REQUESTED)
  .post("/opname/:id/recount", async ({ params, body, tenantId, userId }: any) =>
    updateOpnameReviewStatus({
      adjustmentId: params.id,
      tenantId,
      userId,
      targetStatus: "RECOUNT_REQUESTED",
      notes: body?.notes
    })
  )

  // 7. GET STOCK LEDGER / KARTU STOK AUDIT
  .get(
    "/ledger",
    async ({ query, branchId, tenantId: rawTenantId, assignedBranchId }: any) => {
      try {
        const tenantId = requireTenantId(rawTenantId, "kartu stok ledger");
        const mapped = await getStockLedger({
          tenantId,
          branchId: query.branch_id || branchId,
          assignedBranchId,
          productId: query.product_id,
          limit: query.limit ? Number(query.limit) : 500
        });
        return { success: true, data: mapped };
      } catch (err: any) {
        console.error("[Inventory GET /ledger error]:", err);
        return { success: false, error: err.message };
      }
    },
    {
      query: t.Object({
        branch_id: t.Optional(t.String()),
        product_id: t.Optional(t.String()),
        limit: t.Optional(t.Numeric())
      })
    }
  );
