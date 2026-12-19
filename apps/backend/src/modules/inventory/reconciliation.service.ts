import { db, schema } from "@apoteku/db";
import { and, desc, eq, inArray, or, sql } from "drizzle-orm";
import { assertBranchBelongsToTenant, requireTenantId } from "../auth/tenant-scope.js";

export { executeStockSwap, type ExecuteStockSwapParams } from "./stock-swap.service.js";

const UUID_REGEX = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;

function isUuid(val?: string | null): val is string {
  return Boolean(val && UUID_REGEX.test(val));
}

function roundQty(val: number): number {
  return Math.round(val * 1000000) / 1000000;
}

export interface InflowReconciliationParams {
  tenantId: string;
  branchId: string;
  locationId: string;
  productId: string;
  inflowQtyBase: number;
  now?: Date;
}

export interface InflowReconciliationResult {
  reconciledOffset: number;
  netBatchAdd: number;
  previousTotalQty: number;
  newTotalQty: number;
  previousUnbatchedQty: number;
  newUnbatchedQty: number;
}

/**
 * Helper terpusat untuk SEMUA pintu stok masuk (Faktur Pembelian, Retur Masuk,
 * Transfer Cabang Masuk, Konsinyasi, dan Tukar Stok):
 *
 * Invarian tiga arah:
 *   Running Balance Kartu Stok === branch_stocks.total_qty_base === sum(batch.qty_base) - unbatched_qty_base
 */
export async function applyStockInflowWithReconciliation(
  tx: any,
  params: InflowReconciliationParams
): Promise<InflowReconciliationResult> {
  const { tenantId, branchId, locationId, productId } = params;
  const inflowQtyBase = Math.max(0, roundQty(Number(params.inflowQtyBase || 0)));
  const now = params.now || new Date();

  const [existingBranchStock] = await tx
    .select({
      id: schema.branchStocks.id,
      totalQtyBase: schema.branchStocks.totalQtyBase,
      unbatchedQtyBase: schema.branchStocks.unbatchedQtyBase
    })
    .from(schema.branchStocks)
    .where(
      and(
        eq(schema.branchStocks.locationId, locationId),
        eq(schema.branchStocks.productId, productId)
      )
    )
    .limit(1);

  if (existingBranchStock) {
    const previousTotalQty = roundQty(Number(existingBranchStock.totalQtyBase || 0));
    const previousUnbatchedQty = Math.max(0, roundQty(Number(existingBranchStock.unbatchedQtyBase || 0)));
    const effectiveDeficit = Math.max(
      previousUnbatchedQty,
      previousTotalQty < 0 ? Math.abs(previousTotalQty) : 0
    );
    const reconciledOffset = roundQty(Math.min(effectiveDeficit, inflowQtyBase));
    const newTotalQty = roundQty(previousTotalQty + inflowQtyBase);
    const newUnbatchedQty = Math.max(0, roundQty(previousUnbatchedQty - reconciledOffset));
    const netBatchAdd = Math.max(0, roundQty(inflowQtyBase - reconciledOffset));

    await tx
      .update(schema.branchStocks)
      .set({
        totalQtyBase: String(newTotalQty),
        unbatchedQtyBase: String(newUnbatchedQty),
        updatedAt: now
      })
      .where(eq(schema.branchStocks.id, existingBranchStock.id));

    return {
      reconciledOffset,
      netBatchAdd,
      previousTotalQty,
      newTotalQty,
      previousUnbatchedQty,
      newUnbatchedQty
    };
  }

  await tx.insert(schema.branchStocks).values({
    id: crypto.randomUUID(),
    tenantId,
    branchId,
    locationId,
    productId,
    totalQtyBase: String(inflowQtyBase),
    unbatchedQtyBase: "0",
    updatedAt: now
  });

  return {
    reconciledOffset: 0,
    netBatchAdd: inflowQtyBase,
    previousTotalQty: 0,
    newTotalQty: inflowQtyBase,
    previousUnbatchedQty: 0,
    newUnbatchedQty: 0
  };
}

/**
 * Helper untuk melunasi `unbatchedQtyBase` ketika dilakukan Opname/Adjust Fisik
 * yang menetapkan saldo fisik riil baru (`newTotalQty >= 0`).
 */
export function resolveUnbatchedAfterPhysicalAdjust(
  currentUnbatched: number,
  currentTotal: number,
  newTotalQty: number
): { newUnbatched: number; reconciledOffset: number } {
  const safeUnbatched = Math.max(0, roundQty(currentUnbatched));
  const diff = roundQty(newTotalQty - currentTotal);
  if (newTotalQty >= 0 && safeUnbatched > 0) {
    return { newUnbatched: 0, reconciledOffset: safeUnbatched };
  }
  if (diff > 0 && safeUnbatched > 0) {
    const offset = Math.min(safeUnbatched, diff);
    return {
      newUnbatched: Math.max(0, roundQty(safeUnbatched - offset)),
      reconciledOffset: roundQty(offset)
    };
  }
  return { newUnbatched: safeUnbatched, reconciledOffset: 0 };
}

/**
 * Daftar semua produk yang memiliki stok minus / defisit (perlu rekonsiliasi)
 * dilengkapi info nota POS / mutasi defisit terbaru.
 */
export async function listDeficitReconciliationItems(params: {
  tenantId?: string;
  branchId?: string;
}) {
  const tenantId = requireTenantId(params.tenantId, "daftar rekonsiliasi defisit");
  const conditions = [
    eq(schema.branchStocks.tenantId, tenantId),
    or(
      sql`CAST(${schema.branchStocks.unbatchedQtyBase} AS numeric) > 0`,
      sql`CAST(${schema.branchStocks.totalQtyBase} AS numeric) < 0`
    )
  ];

  if (params.branchId && isUuid(params.branchId)) {
    await assertBranchBelongsToTenant(db, params.branchId, tenantId);
    conditions.push(eq(schema.branchStocks.branchId, params.branchId));
  }

  const rows = await db
    .select({
      id: schema.branchStocks.id,
      branchId: schema.branchStocks.branchId,
      locationId: schema.branchStocks.locationId,
      productId: schema.branchStocks.productId,
      productName: schema.products.name,
      sku: schema.products.sku,
      barcode: schema.products.barcode,
      drugClass: schema.products.drugClass,
      baseUnit: schema.products.baseUnit,
      totalQtyBase: schema.branchStocks.totalQtyBase,
      unbatchedQtyBase: schema.branchStocks.unbatchedQtyBase,
      updatedAt: schema.branchStocks.updatedAt
    })
    .from(schema.branchStocks)
    .innerJoin(schema.products, eq(schema.branchStocks.productId, schema.products.id))
    .where(and(...conditions))
    .orderBy(desc(schema.branchStocks.updatedAt));

  const productIds = Array.from(new Set(rows.map((r) => r.productId)));
  const lastDeficitByProduct = new Map<string, { notes: string; createdAt: string }>();

  if (productIds.length > 0) {
    const ledgerConditions = [
      eq(schema.stockLedger.tenantId, tenantId),
      inArray(schema.stockLedger.productId, productIds),
      eq(schema.stockLedger.mutationType, "DEFICIT_OVERSELL")
    ];
    if (params.branchId && isUuid(params.branchId)) {
      ledgerConditions.push(eq(schema.stockLedger.branchId, params.branchId));
    }

    const recentDeficits = await db
      .select({
        productId: schema.stockLedger.productId,
        notes: schema.stockLedger.notes,
        createdAt: schema.stockLedger.createdAt
      })
      .from(schema.stockLedger)
      .where(and(...ledgerConditions))
      .orderBy(desc(schema.stockLedger.createdAt))
      .limit(200);

    for (const d of recentDeficits) {
      if (!lastDeficitByProduct.has(d.productId)) {
        lastDeficitByProduct.set(d.productId, {
          notes: d.notes || "Penjualan kasir saat stok 0",
          createdAt: d.createdAt ? new Date(d.createdAt).toISOString() : ""
        });
      }
    }
  }

  return rows.map((r) => {
    const totalStock = roundQty(Number(r.totalQtyBase || 0));
    const unbatchedQty = roundQty(Number(r.unbatchedQtyBase || 0));
    const deficitQty = Math.max(unbatchedQty, totalStock < 0 ? Math.abs(totalStock) : 0);
    const lastDeficit = lastDeficitByProduct.get(r.productId);

    return {
      id: r.id,
      branchId: r.branchId,
      locationId: r.locationId,
      productId: r.productId,
      productName: r.productName,
      sku: r.sku,
      barcode: r.barcode || "",
      drugClass: r.drugClass || "OTC",
      baseUnit: r.baseUnit || "PCS",
      totalStock,
      unbatchedQty,
      deficitQty,
      lastDeficitNote: lastDeficit?.notes || null,
      lastDeficitAt: lastDeficit?.createdAt || null,
      updatedAt: r.updatedAt ? new Date(r.updatedAt).toISOString() : new Date().toISOString()
    };
  });
}
