import { db, schema } from "@apoteku/db";
import { and, asc, desc, eq, inArray, sql } from "drizzle-orm";
import {
  calculateStockSwapValuation,
  generateStockSwapNumber,
  type StockSwapHppMode
} from "@apoteku/core";
import { resolveActorUserIdForTenant } from "../auth/tenant-scope.js";
import { applyStockInflowWithReconciliation } from "./reconciliation.service.js";

const UUID_REGEX = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;

function isUuid(val?: string | null): val is string {
  return Boolean(val && UUID_REGEX.test(val));
}

function roundQty(val: number): number {
  return Math.round(val * 1000000) / 1000000;
}

export interface ExecuteStockSwapParams {
  tenantIdHeader?: string;
  branchId: string;
  sourceProductId: string;
  sourceBatchId?: string | null;
  targetProductId: string;
  qtyBase: number;
  notes: string;
  hppMode?: StockSwapHppMode;
  operatorId?: string;
}

/**
 * Tukar Stok / Reklasifikasi Obat Identik (Atomic Double-Entry):
 * Memindahkan qty + batch/ED + HPP dari Produk Sumber ke Produk Tujuan dalam 1 transaksi atomik.
 */
export async function executeStockSwap(params: ExecuteStockSwapParams) {
  const { branchId, sourceProductId, sourceBatchId, targetProductId } = params;
  const qtyBase = roundQty(Number(params.qtyBase || 0));
  const notes = (params.notes || "").trim();

  if (!isUuid(branchId)) {
    throw new Error("ID cabang tidak valid.");
  }
  if (!isUuid(sourceProductId) || !isUuid(targetProductId)) {
    throw new Error("Produk sumber dan produk tujuan harus berupa produk yang valid.");
  }
  if (sourceProductId === targetProductId) {
    throw new Error("Produk sumber dan produk tujuan tidak boleh sama.");
  }
  if (!Number.isFinite(qtyBase) || qtyBase <= 0) {
    throw new Error("Jumlah tukar stok harus lebih besar dari 0.");
  }
  if (notes.length < 3) {
    throw new Error("Catatan / alasan audit tukar stok wajib diisi (minimal 3 karakter).");
  }

  return await db.transaction(async (tx) => {
    const now = new Date();
    const swapId = crypto.randomUUID();
    const swapNumber = generateStockSwapNumber();

    const expectedTenantId = isUuid(params.tenantIdHeader) ? params.tenantIdHeader : undefined;
    const [branch] = await tx
      .select({ id: schema.branches.id, tenantId: schema.branches.tenantId, name: schema.branches.name })
      .from(schema.branches)
      .where(
        expectedTenantId
          ? and(eq(schema.branches.id, branchId), eq(schema.branches.tenantId, expectedTenantId))
          : eq(schema.branches.id, branchId)
      )
      .limit(1);
    if (!branch) throw new Error("Cabang tidak ditemukan atau bukan milik tenant aktif.");
    const tenantId = branch.tenantId;

    const operatorUserId = await resolveActorUserIdForTenant(tx, params.operatorId, tenantId);
    if (!operatorUserId) {
      throw new Error("Identitas operator tenant tidak valid.");
    }

    const [defaultLoc] = await tx
      .select({ id: schema.inventoryLocations.id })
      .from(schema.inventoryLocations)
      .where(
        and(
          eq(schema.inventoryLocations.branchId, branchId),
          eq(schema.inventoryLocations.isDefault, true)
        )
      )
      .limit(1);
    let locationId = defaultLoc?.id;
    if (!locationId) {
      const [anyLoc] = await tx
        .select({ id: schema.inventoryLocations.id })
        .from(schema.inventoryLocations)
        .where(eq(schema.inventoryLocations.branchId, branchId))
        .limit(1);
      locationId = anyLoc?.id;
    }
    if (!locationId) throw new Error("Lokasi inventori cabang tidak ditemukan.");

    const [sourceProduct] = await tx
      .select({
        id: schema.products.id,
        name: schema.products.name,
        sku: schema.products.sku,
        baseUnit: schema.products.baseUnit,
        referenceBuyPriceBase: schema.products.referenceBuyPriceBase
      })
      .from(schema.products)
      .where(and(eq(schema.products.id, sourceProductId), eq(schema.products.tenantId, tenantId)))
      .limit(1);
    const [targetProduct] = await tx
      .select({
        id: schema.products.id,
        name: schema.products.name,
        sku: schema.products.sku,
        baseUnit: schema.products.baseUnit,
        referenceBuyPriceBase: schema.products.referenceBuyPriceBase
      })
      .from(schema.products)
      .where(and(eq(schema.products.id, targetProductId), eq(schema.products.tenantId, tenantId)))
      .limit(1);

    if (!sourceProduct) throw new Error("Produk sumber tidak ditemukan.");
    if (!targetProduct) throw new Error("Produk tujuan tidak ditemukan.");

    const sourceBatches = await tx
      .select({
        stockRowId: schema.branchBatchStocks.id,
        locationId: schema.branchBatchStocks.locationId,
        batchId: schema.branchBatchStocks.batchId,
        qtyBase: schema.branchBatchStocks.qtyBase,
        buyPrice: schema.branchBatchStocks.buyPrice,
        batchNo: schema.productBatches.batchNo,
        expiredDate: schema.productBatches.expiredDate
      })
      .from(schema.branchBatchStocks)
      .innerJoin(schema.productBatches, eq(schema.branchBatchStocks.batchId, schema.productBatches.id))
      .where(
        and(
          eq(schema.branchBatchStocks.branchId, branchId),
          eq(schema.branchBatchStocks.productId, sourceProductId),
          sql`CAST(${schema.branchBatchStocks.qtyBase} AS numeric) > 0`
        )
      )
      .orderBy(asc(schema.productBatches.expiredDate));

    const chosenBatch = isUuid(sourceBatchId)
      ? sourceBatches.find((b) => b.batchId === sourceBatchId)
      : sourceBatches[0];

    let sourceLocationId = chosenBatch?.locationId || locationId;
    const inheritedBatchNo = chosenBatch?.batchNo || `SWP-${swapNumber.slice(-4)}`;
    const inheritedExpiredDate = chosenBatch?.expiredDate || "2028-12-31";
    const inheritedBuyPrice = Number(chosenBatch?.buyPrice || sourceProduct.referenceBuyPriceBase || 0);
    const sourceUsedBatchId: string | null = chosenBatch?.batchId || null;

    const [targetLatestBatch] = await tx
      .select({ buyPrice: schema.branchBatchStocks.buyPrice })
      .from(schema.branchBatchStocks)
      .where(
        and(
          eq(schema.branchBatchStocks.branchId, branchId),
          eq(schema.branchBatchStocks.productId, targetProductId),
          sql`CAST(${schema.branchBatchStocks.buyPrice} AS numeric) > 0`
        )
      )
      .orderBy(desc(schema.branchBatchStocks.updatedAt))
      .limit(1);

    const targetRefBuyPrice =
      Number(targetProduct.referenceBuyPriceBase || 0) ||
      Number(targetLatestBatch?.buyPrice || 0);

    const valuation = calculateStockSwapValuation({
      qtyBase,
      sourceBuyPrice: inheritedBuyPrice,
      targetBuyPrice: targetRefBuyPrice,
      hppMode: params.hppMode
    });

    if (chosenBatch) {
      const availBatchQty = roundQty(Number(chosenBatch.qtyBase || 0));
      if (availBatchQty < qtyBase) {
        throw new Error(
          `Stok batch ${chosenBatch.batchNo} pada ${sourceProduct.name} tidak mencukupi (tersedia ${availBatchQty} ${sourceProduct.baseUnit}, diminta ${qtyBase}).`
        );
      }
      const remainingSourceBatch = roundQty(availBatchQty - qtyBase);
      await tx
        .update(schema.branchBatchStocks)
        .set({ qtyBase: String(remainingSourceBatch), updatedAt: now })
        .where(eq(schema.branchBatchStocks.id, chosenBatch.stockRowId));
    } else {
      const [srcBranchStock] = await tx
        .select({
          id: schema.branchStocks.id,
          locationId: schema.branchStocks.locationId,
          totalQtyBase: schema.branchStocks.totalQtyBase
        })
        .from(schema.branchStocks)
        .where(
          and(
            eq(schema.branchStocks.branchId, branchId),
            eq(schema.branchStocks.productId, sourceProductId)
          )
        )
        .limit(1);

      const availTotal = roundQty(Number(srcBranchStock?.totalQtyBase || 0));
      if (!srcBranchStock || availTotal < qtyBase) {
        throw new Error(
          `Stok ${sourceProduct.name} tidak mencukupi untuk ditukar (tersedia ${availTotal} ${sourceProduct.baseUnit}, diminta ${qtyBase}).`
        );
      }
      sourceLocationId = srcBranchStock.locationId;
    }

    const [srcStockRow] = await tx
      .select({
        id: schema.branchStocks.id,
        totalQtyBase: schema.branchStocks.totalQtyBase
      })
      .from(schema.branchStocks)
      .where(
        and(
          eq(schema.branchStocks.locationId, sourceLocationId),
          eq(schema.branchStocks.productId, sourceProductId)
        )
      )
      .limit(1);

    let sourceNewStock = 0;
    if (srcStockRow) {
      const curSrcTotal = roundQty(Number(srcStockRow.totalQtyBase || 0));
      if (curSrcTotal < qtyBase) {
        throw new Error(
          `Saldo sistem ${sourceProduct.name} (${curSrcTotal}) kurang dari jumlah yang ditukar (${qtyBase}).`
        );
      }
      sourceNewStock = roundQty(curSrcTotal - qtyBase);
      await tx
        .update(schema.branchStocks)
        .set({ totalQtyBase: String(sourceNewStock), updatedAt: now })
        .where(eq(schema.branchStocks.id, srcStockRow.id));
    } else {
      throw new Error(`Data stok cabang untuk ${sourceProduct.name} tidak ditemukan.`);
    }

    await tx.insert(schema.stockLedger).values({
      id: crypto.randomUUID(),
      tenantId,
      branchId,
      locationId: sourceLocationId,
      productId: sourceProductId,
      batchId: sourceUsedBatchId,
      mutationType: "STOCK_SWAP_OUT",
      quantityBase: String(-qtyBase),
      costPerUnit: String(valuation.sourceCostPerUnit),
      referenceId: swapId,
      notes: `Tukar Stok (${swapNumber}) keluar ke ${targetProduct.name} [${targetProduct.sku}]: ${notes}`,
      createdBy: operatorUserId,
      createdAt: now
    });

    const [targetDeficitRow] = await tx
      .select({ locationId: schema.branchStocks.locationId })
      .from(schema.branchStocks)
      .where(
        and(
          eq(schema.branchStocks.branchId, branchId),
          eq(schema.branchStocks.productId, targetProductId)
        )
      )
      .orderBy(desc(schema.branchStocks.unbatchedQtyBase))
      .limit(1);

    const targetLocationId = targetDeficitRow?.locationId || locationId;

    const [existingTargetBatch] = await tx
      .select({ id: schema.productBatches.id })
      .from(schema.productBatches)
      .where(
        and(
          eq(schema.productBatches.tenantId, tenantId),
          eq(schema.productBatches.productId, targetProductId),
          eq(schema.productBatches.batchNo, inheritedBatchNo)
        )
      )
      .limit(1);

    let targetBatchId = existingTargetBatch?.id;
    if (!targetBatchId) {
      targetBatchId = crypto.randomUUID();
      await tx.insert(schema.productBatches).values({
        id: targetBatchId,
        tenantId,
        productId: targetProductId,
        batchNo: inheritedBatchNo,
        expiredDate: inheritedExpiredDate
      });
    }

    const recon = await applyStockInflowWithReconciliation(tx, {
      tenantId,
      branchId,
      locationId: targetLocationId,
      productId: targetProductId,
      inflowQtyBase: qtyBase,
      now
    });

    if (recon.netBatchAdd > 0 && targetBatchId) {
      const [existingTargetBatchStock] = await tx
        .select({
          id: schema.branchBatchStocks.id,
          qtyBase: schema.branchBatchStocks.qtyBase,
          buyPrice: schema.branchBatchStocks.buyPrice
        })
        .from(schema.branchBatchStocks)
        .where(
          and(
            eq(schema.branchBatchStocks.locationId, targetLocationId),
            eq(schema.branchBatchStocks.productId, targetProductId),
            eq(schema.branchBatchStocks.batchId, targetBatchId)
          )
        )
        .limit(1);

      if (existingTargetBatchStock) {
        const nextQty = roundQty(Number(existingTargetBatchStock.qtyBase || 0) + recon.netBatchAdd);
        await tx
          .update(schema.branchBatchStocks)
          .set({
            qtyBase: String(nextQty),
            buyPrice:
              valuation.effectiveInflowCostPerUnit > 0
                ? String(valuation.effectiveInflowCostPerUnit)
                : existingTargetBatchStock.buyPrice,
            updatedAt: now
          })
          .where(eq(schema.branchBatchStocks.id, existingTargetBatchStock.id));
      } else {
        await tx.insert(schema.branchBatchStocks).values({
          id: crypto.randomUUID(),
          tenantId,
          branchId,
          locationId: targetLocationId,
          productId: targetProductId,
          batchId: targetBatchId,
          qtyBase: String(recon.netBatchAdd),
          buyPrice: String(valuation.effectiveInflowCostPerUnit),
          updatedAt: now
        });
      }
    }

    const reconSuffix =
      recon.reconciledOffset > 0
        ? ` [rekonsiliasi ${recon.reconciledOffset} ${targetProduct.baseUnit} stok minus]`
        : "";
    const varianceSuffix =
      valuation.varianceValue !== 0
        ? ` [varian HPP ${valuation.varianceValue > 0 ? "+" : ""}${valuation.varianceValue}: ${valuation.sourceCostPerUnit} -> ${valuation.effectiveInflowCostPerUnit}]`
        : "";

    await tx.insert(schema.stockLedger).values({
      id: crypto.randomUUID(),
      tenantId,
      branchId,
      locationId: targetLocationId,
      productId: targetProductId,
      batchId: targetBatchId,
      mutationType: "STOCK_SWAP_IN",
      quantityBase: String(qtyBase),
      costPerUnit: String(valuation.effectiveInflowCostPerUnit),
      referenceId: swapId,
      notes: `Tukar Stok (${swapNumber}) masuk dari ${sourceProduct.name} [${sourceProduct.sku}] batch ${inheritedBatchNo}${reconSuffix}${varianceSuffix}: ${notes}`,
      createdBy: operatorUserId,
      createdAt: now
    });

    await tx
      .update(schema.products)
      .set({ updatedAt: now })
      .where(inArray(schema.products.id, [sourceProductId, targetProductId]));

    return {
      tenantId,
      swapId,
      swapNumber,
      sourceProductId,
      sourceProductName: sourceProduct.name,
      sourceNewStock,
      targetProductId,
      targetProductName: targetProduct.name,
      targetNewStock: recon.newTotalQty,
      reconciledOffset: recon.reconciledOffset,
      remainingDeficit: recon.newUnbatchedQty,
      batchNo: inheritedBatchNo,
      expiredDate: inheritedExpiredDate,
      qtyBase,
      hppMode: valuation.hppMode,
      sourceBuyPrice: valuation.sourceCostPerUnit,
      targetBuyPrice: valuation.effectiveInflowCostPerUnit,
      hppVarianceTotal: valuation.varianceValue
    };
  });
}
