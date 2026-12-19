import { Elysia, t } from "elysia";
import { db, schema } from "@apoteku/db";
import { eq } from "drizzle-orm";
import { returnsService } from "./returns.service.js";
import { requireTenantId } from "../auth/tenant-scope.js";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const returnsRoutes = new Elysia({ prefix: "/api/returns" })
  .derive((ctx: any) => {
    const tenantId = ctx.tenant?.tenantId || (ctx.headers?.["x-tenant-id"] as string) || undefined;
    const assignedBranchId = ctx.tenant?.assignedBranchId || null;
    const branchId = assignedBranchId || (ctx.headers?.["x-branch-id"] as string) || undefined;
    const userId = ctx.tenant?.userId || (ctx.headers?.["x-user-id"] as string) || undefined;
    const userRole = ctx.tenant?.role || (ctx.headers?.["x-user-role"] as string) || undefined;
    return { tenantId, assignedBranchId, branchId, userId, userRole };
  })
  // 1. GET CUSTOMER RETURNS
  .get(
    "/customer",
    async ({ query, tenantId, assignedBranchId, branchId, userRole }) => {
      try {
        const resolvedTenantId = requireTenantId(tenantId, "daftar retur pelanggan");
        const isMultiBranchUser = !assignedBranchId && (userRole === "OWNER" || userRole === "SUPERADMIN" || !branchId || branchId === "ALL");
        const rawBranch = query.branch_id || (query as any).branchId;
        const targetBranch = isMultiBranchUser ? (rawBranch || "ALL") : (assignedBranchId || branchId);
        const limit = query.limit ? Number(query.limit) : 50;
        const data = await returnsService.getCustomerReturns(targetBranch, limit, resolvedTenantId);
        return { success: true, data };
      } catch (err: any) {
        return { success: false, error: err.message };
      }
    },
    {
      query: t.Object({
        branch_id: t.Optional(t.String()),
        limit: t.Optional(t.Numeric())
      }),
      detail: {
        tags: ["Retur"],
        summary: "Daftar Retur Penjualan Pasien / Konsumen"
      }
    }
  )

  // 2. CREATE CUSTOMER RETURN
  .post(
    "/customer",
    async ({ body, tenantId, branchId, userId }) => {
      try {
        const targetBranch = body.branchId || branchId;
        if (!targetBranch) throw new Error("branchId is required");
        let cashierName = body.cashier;
        if (!cashierName && userId && UUID_RE.test(userId)) {
          const [u] = await db
            .select({ fullName: schema.users.fullName })
            .from(schema.users)
            .where(eq(schema.users.id, userId))
            .limit(1);
          if (u) cashierName = u.fullName;
        }

        const res = await returnsService.recordCustomerReturn({
          ...body,
          cashier: cashierName,
          tenantId,
          branchId: targetBranch
        });
        return res;
      } catch (err: any) {
        return { success: false, error: err.message };
      }
    },
    {
      body: t.Object({
        branchId: t.Optional(t.String()),
        customerName: t.String(),
        originalTrx: t.Optional(t.String()),
        productId: t.Optional(t.String()),
        productName: t.String(),
        batchNo: t.Optional(t.String()),
        qty: t.Number({ minimum: 1 }),
        unit: t.Optional(t.String()),
        refundAmount: t.Number({ minimum: 0 }),
        stockDisposition: t.Union([t.Literal("LAYAK_JUAL"), t.Literal("KARANTINA")]),
        compensationType: t.Union([t.Literal("REFUND_TUNAI"), t.Literal("TUKAR_BARANG")]),
        reason: t.Optional(t.String()),
        cashier: t.Optional(t.String()),
        replacementItems: t.Optional(
          t.Array(
            t.Object({
              productId: t.String(),
              productName: t.String(),
              batchNo: t.Optional(t.String()),
              qty: t.Number({ minimum: 1 }),
              unit: t.String(),
              unitPrice: t.Number({ minimum: 0 }),
              subtotal: t.Number({ minimum: 0 })
            })
          )
        ),
        additionalPaid: t.Optional(t.Number({ minimum: 0 })),
        paymentMethod: t.Optional(t.String())
      }),
      detail: {
        tags: ["Retur"],
        summary: "Input Retur Penjualan Pasien"
      }
    }
  )

  // 2b. APPROVE CUSTOMER RETURN
  .post(
    "/customer/:id/approve",
    async ({ params, tenantId }) => {
      try {
        const res = await returnsService.approveCustomerReturn(params.id, tenantId);
        return res;
      } catch (err: any) {
        return { success: false, error: err.message };
      }
    },
    {
      params: t.Object({
        id: t.String()
      }),
      detail: {
        tags: ["Retur"],
        summary: "Setujui Status Retur Penjualan Pasien"
      }
    }
  )

  // 3. GET SUPPLIER RETURNS
  .get(
    "/supplier",
    async ({ query, tenantId, assignedBranchId, branchId, userRole }) => {
      try {
        const resolvedTenantId = requireTenantId(tenantId, "daftar retur PBF");
        const isMultiBranchUser = !assignedBranchId && (userRole === "OWNER" || userRole === "SUPERADMIN" || !branchId || branchId === "ALL");
        const rawBranch = query.branch_id || (query as any).branchId;
        const targetBranch = isMultiBranchUser ? (rawBranch || "ALL") : (assignedBranchId || branchId);
        const limit = query.limit ? Number(query.limit) : 50;
        const data = await returnsService.getSupplierReturns(targetBranch, limit, resolvedTenantId);
        return { success: true, data };
      } catch (err: any) {
        return { success: false, error: err.message };
      }
    },
    {
      query: t.Object({
        branch_id: t.Optional(t.String()),
        limit: t.Optional(t.Numeric())
      }),
      detail: {
        tags: ["Retur"],
        summary: "Daftar Retur Pembelian ke Distributor PBF"
      }
    }
  )

  // 4. CREATE SUPPLIER RETURN
  .post(
    "/supplier",
    async ({ body, tenantId, branchId, userId }) => {
      try {
        const targetBranch = body.branchId || branchId;
        if (!targetBranch) throw new Error("branchId is required");
        let picName = body.pic;
        if (!picName && userId && UUID_RE.test(userId)) {
          const [u] = await db
            .select({ fullName: schema.users.fullName })
            .from(schema.users)
            .where(eq(schema.users.id, userId))
            .limit(1);
          if (u) picName = u.fullName;
        }

        const res = await returnsService.recordSupplierReturn({
          ...body,
          pic: picName,
          tenantId,
          branchId: targetBranch
        });
        return res;
      } catch (err: any) {
        return { success: false, error: err.message };
      }
    },
    {
      body: t.Object({
        branchId: t.Optional(t.String()),
        supplierName: t.String(),
        invoiceRef: t.Optional(t.String()),
        productId: t.Optional(t.String()),
        productName: t.String(),
        batchNo: t.Optional(t.String()),
        qty: t.Number({ minimum: 1 }),
        unit: t.Optional(t.String()),
        totalValue: t.Number({ minimum: 0 }),
        settlementType: t.Union([t.Literal("NOTA_KREDIT"), t.Literal("TUKAR_BATCH")]),
        reason: t.Optional(t.String()),
        pic: t.Optional(t.String())
      }),
      detail: {
        tags: ["Retur"],
        summary: "Input Retur Pembelian ke Distributor PBF"
      }
    }
  )

  // 5. RESOLVE SUPPLIER RETURN
  .post(
    "/supplier/:id/resolve",
    async ({ params, body, tenantId }) => {
      try {
        const res = await returnsService.resolveSupplierReturn(
          params.id,
          body?.settlementType,
          body?.creditNoteNo,
          tenantId
        );
        return res;
      } catch (err: any) {
        return { success: false, error: err.message };
      }
    },
    {
      params: t.Object({
        id: t.String()
      }),
      body: t.Optional(
        t.Object({
          settlementType: t.Optional(t.String()),
          creditNoteNo: t.Optional(t.String())
        })
      ),
      detail: {
        tags: ["Retur"],
        summary: "Selesaikan Klaim Retur PBF (Nota Kredit / Tukar Batch)"
      }
    }
  );
