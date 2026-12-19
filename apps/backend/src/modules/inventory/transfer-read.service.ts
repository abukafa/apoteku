import { db, schema } from "@apoteku/db";
import { and, asc, eq, inArray, sql } from "drizzle-orm";
import {
  formatTransferDocs,
  queryTransferHeaders,
  resolveOptionalTransferBranchId,
  resolveTransferTenantId,
  roundTransferQty
} from "./transfer-helpers.service.js";

/**
 * Ambil daftar obat yang benar-benar tersedia (stok > 0) pada cabang tertentu,
 * lengkap dengan rincian batch (urut FEFO) dan daftar satuan resmi produk.
 */
export async function getBranchTransferProducts(branchKey: string, tenantCandidate?: string) {
  const tenantId = await resolveTransferTenantId(db, tenantCandidate);
  const branchId = await resolveOptionalTransferBranchId(db, tenantId, branchKey);
  if (!branchId) return [];

  // 1. Ambil seluruh batch dengan stok > 0 di cabang ini (urut FEFO)
  const batchRows = await db
    .select({
      productId: schema.branchBatchStocks.productId,
      locationId: schema.branchBatchStocks.locationId,
      locationName: schema.inventoryLocations.name,
      batchId: schema.branchBatchStocks.batchId,
      batchNo: schema.productBatches.batchNo,
      expiredDate: schema.productBatches.expiredDate,
      qtyBase: schema.branchBatchStocks.qtyBase,
      buyPrice: schema.branchBatchStocks.buyPrice
    })
    .from(schema.branchBatchStocks)
    .leftJoin(
      schema.productBatches,
      eq(schema.branchBatchStocks.batchId, schema.productBatches.id)
    )
    .leftJoin(
      schema.inventoryLocations,
      eq(schema.branchBatchStocks.locationId, schema.inventoryLocations.id)
    )
    .where(
      and(
        eq(schema.branchBatchStocks.branchId, branchId),
        sql`${schema.branchBatchStocks.qtyBase} > 0`
      )
    )
    .orderBy(sql`${schema.productBatches.expiredDate} ASC NULLS LAST`, asc(schema.productBatches.batchNo));

  // 2. Cek jika ada stok unbatched (mis. hasil migrasi awal di branch_stocks)
  const unbatchedRows = await db
    .select({
      productId: schema.branchStocks.productId,
      locationId: schema.branchStocks.locationId,
      locationName: schema.inventoryLocations.name,
      unbatchedQtyBase: schema.branchStocks.unbatchedQtyBase,
      totalQtyBase: schema.branchStocks.totalQtyBase
    })
    .from(schema.branchStocks)
    .leftJoin(
      schema.inventoryLocations,
      eq(schema.branchStocks.locationId, schema.inventoryLocations.id)
    )
    .where(
      and(
        eq(schema.branchStocks.branchId, branchId),
        sql`${schema.branchStocks.unbatchedQtyBase} > 0`
      )
    );

  const batchesByProduct = new Map<string, any[]>();
  for (const b of batchRows) {
    const stockBase = roundTransferQty(Number(b.qtyBase || 0));
    if (stockBase <= 0) continue;
    const list = batchesByProduct.get(b.productId) || [];
    list.push({
      batchId: b.batchId,
      locationId: b.locationId,
      locationName: b.locationName || "Gudang Cabang",
      batchNumber: b.batchNo || "BATCH-REG",
      expiryDate: b.expiredDate || null,
      stockBase,
      buyPrice: Number(b.buyPrice || 0),
      isUnbatched: false
    });
    batchesByProduct.set(b.productId, list);
  }

  for (const u of unbatchedRows) {
    const unbatched = roundTransferQty(Number(u.unbatchedQtyBase || 0));
    if (unbatched <= 0) continue;
    const list = batchesByProduct.get(u.productId) || [];
    list.push({
      batchId: "UNBATCHED",
      locationId: u.locationId,
      locationName: u.locationName || "Gudang Cabang",
      batchNumber: "STOK-UMUM",
      expiryDate: null,
      stockBase: unbatched,
      buyPrice: 0,
      isUnbatched: true
    });
    batchesByProduct.set(u.productId, list);
  }

  const productIds = Array.from(batchesByProduct.keys());
  if (productIds.length === 0) return [];

  const [prodRows, unitRows] = await Promise.all([
    db
      .select()
      .from(schema.products)
      .where(and(inArray(schema.products.id, productIds), eq(schema.products.isActive, true)))
      .orderBy(asc(schema.products.name)),
    db
      .select()
      .from(schema.productUnits)
      .where(inArray(schema.productUnits.productId, productIds))
      .orderBy(asc(schema.productUnits.conversionFactor))
  ]);

  const unitsByProduct = new Map<string, any[]>();
  for (const u of unitRows) {
    const list = unitsByProduct.get(u.productId) || [];
    list.push({
      id: u.id,
      unitName: String(u.unitName || "").trim().toUpperCase(),
      conversionFactor: Math.max(1, Number(u.conversionFactor || 1)),
      isBaseUnit: Boolean(u.isBaseUnit),
      isSellable: u.isSellable !== false,
      isPurchaseUnit: Boolean(u.isPurchaseUnit),
      buyPrice: Number(u.buyPrice || 0),
      salePriceGeneral: Number(u.salePriceGeneral || 0),
      salePriceResep: Number(u.salePriceResep || 0)
    });
    unitsByProduct.set(u.productId, list);
  }

  return prodRows
    .map((p) => {
      const batches = batchesByProduct.get(p.id) || [];
      const totalStockBase = roundTransferQty(
        batches.reduce((sum, b) => sum + Number(b.stockBase || 0), 0)
      );
      if (totalStockBase <= 0) return null;

      const baseUnit = String(p.baseUnit || "PCS").trim().toUpperCase();
      const rawUnits = unitsByProduct.get(p.id) || [];
      const units =
        rawUnits.length > 0
          ? rawUnits
          : [
              {
                id: undefined,
                unitName: baseUnit,
                conversionFactor: 1,
                isBaseUnit: true,
                isSellable: true,
                isPurchaseUnit: true,
                buyPrice: Number(p.referenceBuyPriceBase || 0),
                salePriceGeneral: 0,
                salePriceResep: 0
              }
            ];

      if (!units.some((u) => u.unitName === baseUnit)) {
        units.unshift({
          id: undefined,
          unitName: baseUnit,
          conversionFactor: 1,
          isBaseUnit: true,
          isSellable: true,
          isPurchaseUnit: false,
          buyPrice: Number(p.referenceBuyPriceBase || 0),
          salePriceGeneral: 0,
          salePriceResep: 0
        });
      }

      return {
        id: p.id,
        sku: p.sku,
        barcode: p.barcode || "",
        name: p.name,
        activeSubstance: p.activeSubstance || "",
        baseUnit,
        defaultPurchaseUnit: p.defaultPurchaseUnit || baseUnit,
        referenceBuyPriceBase: Number(p.referenceBuyPriceBase || 0),
        totalStockBase,
        units,
        batches
      };
    })
    .filter(Boolean);
}

/**
 * Mengambil daftar dokumen transfer stok antar cabang pada tenant aktif.
 */
export async function getTransfersList(branchId?: string, limit = 50, tenantCandidate?: string) {
  const tenantId = await resolveTransferTenantId(db, tenantCandidate);
  const resolvedBranchId = await resolveOptionalTransferBranchId(db, tenantId, branchId);

  const conditions = [eq(schema.stockTransfers.tenantId, tenantId)];
  if (resolvedBranchId) {
    conditions.push(
      sql`(${schema.stockTransfers.sourceBranchId} = ${resolvedBranchId} OR ${schema.stockTransfers.destBranchId} = ${resolvedBranchId})`
    );
  }

  const transfers = await queryTransferHeaders(conditions, limit);
  return formatTransferDocs(transfers);
}
