import { db, schema } from "@apoteku/db";
import { and, asc, desc, eq, inArray, or, sql } from "drizzle-orm";
import {
  calculateStockSwapValuation,
  generateStockSwapNumber,
  type StockSwapHppMode
} from "@apoteku/core";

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
 *
 * Saat ada defisit sebelumnya (unbatchedQtyBase > 0), stok masuk otomatis melunasi defisit
 * sebesar `reconciledOffset = min(unbatchedQtyBase, inflowQtyBase)`.
 * - `total_qty_base` bertambah penuh sebesar `inflowQtyBase` (misal -2 + 10 = +8).
 * - `unbatched_qty_base` berkurang sebesar `reconciledOffset` (misal 2 - 2 = 0).
 * - Penambahan fisik batch hanya sebesar `netBatchAdd = inflowQtyBase - reconciledOffset` (misal 10 - 2 = 8).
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
    // Fisik telah dihitung ulang hingga saldo non-negatif -> seluruh tunggakan defisit tertutup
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
  branchId?: string;
}) {
  const conditions = [
    or(
      sql`CAST(${schema.branchStocks.unbatchedQtyBase} AS numeric) > 0`,
      sql`CAST(${schema.branchStocks.totalQtyBase} AS numeric) < 0`
    )
  ];

  if (params.branchId && isUuid(params.branchId)) {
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

  // Ambil catatan mutasi DEFICIT_OVERSELL terbaru per produk agar admin mengetahui kronologi nota kasir
  const productIds = Array.from(new Set(rows.map((r) => r.productId)));
  const lastDeficitByProduct = new Map<string, { notes: string; createdAt: string }>();

  if (productIds.length > 0) {
    const ledgerConditions = [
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
 * Memindahkan qty + batch/ED + HPP dari Produk Sumber (yang kelebihan akibat salah pilih SKU)
 * ke Produk Tujuan (yang mengalami stok minus) dalam 1 transaksi atomik.
 * Nilai total persediaan di laporan keuangan tetap seimbang.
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

    // 1. Resolve Branch & Tenant
    const [branch] = await tx
      .select({ id: schema.branches.id, tenantId: schema.branches.tenantId, name: schema.branches.name })
      .from(schema.branches)
      .where(eq(schema.branches.id, branchId))
      .limit(1);
    if (!branch) throw new Error("Cabang tidak ditemukan.");
    const tenantId = branch.tenantId;

    // 2. Resolve Operator User
    let operatorUserId = isUuid(params.operatorId) ? params.operatorId : null;
    if (!operatorUserId) {
      const [u] = await tx
        .select({ id: schema.users.id })
        .from(schema.users)
        .where(eq(schema.users.tenantId, tenantId))
        .limit(1);
      operatorUserId = u?.id || crypto.randomUUID();
    }

    // 3. Resolve Default Location di Cabang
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

    // 4. Validasi Kedua Produk
    const [sourceProduct] = await tx
      .select({
        id: schema.products.id,
        name: schema.products.name,
        sku: schema.products.sku,
        baseUnit: schema.products.baseUnit,
        referenceBuyPriceBase: schema.products.referenceBuyPriceBase
      })
      .from(schema.products)
      .where(eq(schema.products.id, sourceProductId))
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
      .where(eq(schema.products.id, targetProductId))
      .limit(1);

    if (!sourceProduct) throw new Error("Produk sumber tidak ditemukan.");
    if (!targetProduct) throw new Error("Produk tujuan tidak ditemukan.");

    // 5. Cari & Potong Batch Sumber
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

    let chosenBatch = isUuid(sourceBatchId)
      ? sourceBatches.find((b) => b.batchId === sourceBatchId)
      : sourceBatches[0];

    let sourceLocationId = chosenBatch?.locationId || locationId;
    let inheritedBatchNo = chosenBatch?.batchNo || `SWP-${swapNumber.slice(-4)}`;
    let inheritedExpiredDate = chosenBatch?.expiredDate || "2028-12-31";
    let inheritedBuyPrice = Number(chosenBatch?.buyPrice || sourceProduct.referenceBuyPriceBase || 0);
    let sourceUsedBatchId: string | null = chosenBatch?.batchId || null;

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
      // Fallback jika produk sumber hanya punya saldo unbatched di branch_stocks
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

    // Potong branch_stocks produk sumber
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

    // Catat Ledger Sisi Keluar (STOCK_SWAP_OUT)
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

    // 6. Sisi Masuk (Produk Tujuan — melunasi stok minus)
    // Cari lokasi produk tujuan yang sedang defisit agar rekonsiliasi tepat sasaran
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

    // Pastikan product_batches tersedia di produk tujuan (mewarisi batchNo & ED sumber)
    const [existingTargetBatch] = await tx
      .select({ id: schema.productBatches.id })
      .from(schema.productBatches)
      .where(
        and(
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

    // Terapkan Auto-Rekonsiliasi terpusat pada branch_stocks produk tujuan
    const recon = await applyStockInflowWithReconciliation(tx, {
      tenantId,
      branchId,
      locationId: targetLocationId,
      productId: targetProductId,
      inflowQtyBase: qtyBase,
      now
    });

    // Tambahkan sisa fisik batch setelah offset ke branch_batch_stocks tujuan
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

    // Catat Ledger Sisi Masuk (STOCK_SWAP_IN)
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

    // Touch updatedAt kedua produk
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
