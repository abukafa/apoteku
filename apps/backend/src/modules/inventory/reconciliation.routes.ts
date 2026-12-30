import { Elysia, t } from "elysia";
import {
  listDeficitReconciliationItems,
  executeStockSwap
} from "./reconciliation.service.js";
import { emitPosCatalogStockChange } from "../pos/pos-realtime.js";

export const reconciliationRoutes = new Elysia({ prefix: "/api/inventory" })
  // 1. DAFTAR REKONSILIASI STOK MINUS
  .get(
    "/deficit-reconciliation",
    async (ctx: any) => {
      try {
        const tenantId = ctx.tenant?.tenantId || (ctx.headers?.["x-tenant-id"] as string | undefined);
        const data = await listDeficitReconciliationItems({
          tenantId,
          branchId: ctx.query.branchId || ctx.query.branch_id
        });
        return { success: true, data };
      } catch (err: any) {
        console.error("[Reconciliation GET /deficit-reconciliation error]:", err);
        return { success: false, error: err.message, data: [] };
      }
    },
    {
      query: t.Object({
        branchId: t.Optional(t.String()),
        branch_id: t.Optional(t.String())
      }),
      detail: {
        tags: ["Inventory & Reconciliation"],
        summary: "Daftar Produk Stok Minus & Defisit yang Memerlukan Rekonsiliasi"
      }
    }
  )

  // 2. TUKAR STOK / REKLASIFIKASI OBAT IDENTIK (ATOMIC)
  .post(
    "/stock-swap",
    async (ctx: any) => {
      const { body, headers, set } = ctx;
      try {
        const operatorId = ctx.tenant?.userId || (headers?.["x-user-id"] as string | undefined) || undefined;
        const tenantIdHeader = ctx.tenant?.tenantId || (headers?.["x-tenant-id"] as string | undefined) || undefined;

        const result = await executeStockSwap({
          tenantIdHeader,
          branchId: body.branchId,
          sourceProductId: body.sourceProductId,
          sourceBatchId: body.sourceBatchId,
          targetProductId: body.targetProductId,
          qtyBase: body.qtyBase,
          notes: body.notes,
          hppMode: body.hppMode,
          operatorId
        });

        emitPosCatalogStockChange({
          tenantId: result.tenantId || tenantIdHeader || null,
          branchId: body.branchId,
          productIds: [result.sourceProductId, result.targetProductId],
          reason: "STOCK_SWAP"
        });

        return {
          success: true,
          message:
            result.hppVarianceTotal !== 0
              ? `Tukar stok ${result.swapNumber} berhasil: ${result.qtyBase} unit dipindahkan dari ${result.sourceProductName} ke ${result.targetProductName} (varian HPP: ${result.hppVarianceTotal > 0 ? "+" : ""}Rp ${Math.round(result.hppVarianceTotal).toLocaleString("id-ID")}).`
              : `Tukar stok ${result.swapNumber} berhasil: ${result.qtyBase} unit dipindahkan dari ${result.sourceProductName} ke ${result.targetProductName}.`,
          data: result
        };
      } catch (err: any) {
        console.error("[Reconciliation POST /stock-swap error]:", err);
        set.status = 400;
        return {
          success: false,
          error: err.message || "Gagal memproses tukar stok."
        };
      }
    },
    {
      body: t.Object({
        branchId: t.String(),
        sourceProductId: t.String(),
        sourceBatchId: t.Optional(t.Nullable(t.String())),
        targetProductId: t.String(),
        qtyBase: t.Number({ minimum: 0.000001 }),
        notes: t.String({ minLength: 3 }),
        hppMode: t.Optional(t.Union([t.Literal("TARGET"), t.Literal("SOURCE")]))
      }),
      detail: {
        tags: ["Inventory & Reconciliation"],
        summary: "Tukar Stok / Reklasifikasi Antar Obat Identik (Atomik)"
      }
    }
  );
