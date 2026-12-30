import { schema } from "@apoteku/db";
import { and, asc, desc, eq, sql } from "drizzle-orm";
import {
  getOrCreateTransferBatch,
  isTransferUuid,
  roundTransferQty
} from "./transfer-helpers.service.js";

export interface SourceStockAllocation {
  locationId: string;
  batchId: string;
  qtyBase: number;
  costPerUnit: number;
}

/**
 * Memotong stok cabang asal secara atomik (validasi tersedia -> potong batch -> potong branch_stocks).
 */
export async function deductSourceStockForItem(
  tx: any,
  params: {
    tenantId: string;
    sourceBranchId: string;
    defaultSourceLocationId: string;
    product: typeof schema.products.$inferSelect;
    qtyBaseNeeded: number;
    preferredBatchId?: string;
    preferredBatchNo?: string;
    preferredLocationId?: string;
  }
): Promise<SourceStockAllocation[]> {
  const {
    tenantId,
    sourceBranchId,
    defaultSourceLocationId,
    product,
    qtyBaseNeeded,
    preferredBatchId,
    preferredBatchNo,
    preferredLocationId
  } = params;

  const now = new Date();
  const refBuyPrice = Number(product.referenceBuyPriceBase || 0);
  const allocations: SourceStockAllocation[] = [];

  const deductBranchTotal = async (locId: string, deductQty: number, deductUnbatched = false) => {
    const [bs] = await tx
      .select()
      .from(schema.branchStocks)
      .where(
        and(
          eq(schema.branchStocks.branchId, sourceBranchId),
          eq(schema.branchStocks.locationId, locId),
          eq(schema.branchStocks.productId, product.id)
        )
      )
      .limit(1);

    if (bs) {
      const newTotal = roundTransferQty(Math.max(0, Number(bs.totalQtyBase || 0) - deductQty));
      const newUnbatched = deductUnbatched
        ? roundTransferQty(Math.max(0, Number(bs.unbatchedQtyBase || 0) - deductQty))
        : Number(bs.unbatchedQtyBase || 0);
      await tx
        .update(schema.branchStocks)
        .set({
          totalQtyBase: String(newTotal),
          unbatchedQtyBase: String(newUnbatched),
          updatedAt: now
        })
        .where(eq(schema.branchStocks.id, bs.id));
    }
  };

  const consumeBatchCandidates = async (candidates: any[], initialRemaining: number): Promise<number> => {
    let rem = initialRemaining;
    for (const c of candidates) {
      if (rem <= 0) break;
      const avail = roundTransferQty(Number(c.qtyBase || 0));
      if (avail <= 0) continue;
      const take = roundTransferQty(Math.min(avail, rem));
      const newQty = roundTransferQty(avail - take);

      await tx
        .update(schema.branchBatchStocks)
        .set({ qtyBase: String(newQty), updatedAt: now })
        .where(eq(schema.branchBatchStocks.id, c.id));

      await deductBranchTotal(c.locationId, take, false);

      allocations.push({
        locationId: c.locationId,
        batchId: c.batchId,
        qtyBase: take,
        costPerUnit: Number(c.buyPrice || 0) || refBuyPrice
      });
      rem = roundTransferQty(rem - take);
    }
    return rem;
  };

  // Mode 1: Batch spesifik (UUID)
  if (isTransferUuid(preferredBatchId)) {
    const candidates = await tx
      .select({
        id: schema.branchBatchStocks.id,
        locationId: schema.branchBatchStocks.locationId,
        batchId: schema.branchBatchStocks.batchId,
        qtyBase: schema.branchBatchStocks.qtyBase,
        buyPrice: schema.branchBatchStocks.buyPrice,
        batchNo: schema.productBatches.batchNo
      })
      .from(schema.branchBatchStocks)
      .leftJoin(
        schema.productBatches,
        eq(schema.branchBatchStocks.batchId, schema.productBatches.id)
      )
      .where(
        and(
          eq(schema.branchBatchStocks.branchId, sourceBranchId),
          eq(schema.branchBatchStocks.productId, product.id),
          eq(schema.branchBatchStocks.batchId, preferredBatchId),
          sql`${schema.branchBatchStocks.qtyBase} > 0`
        )
      )
      .orderBy(desc(schema.branchBatchStocks.qtyBase));

    const sortedCandidates = isTransferUuid(preferredLocationId)
      ? [...candidates].sort((a, b) =>
          a.locationId === preferredLocationId ? -1 : b.locationId === preferredLocationId ? 1 : 0
        )
      : candidates;

    const totalBatchAvail = roundTransferQty(
      sortedCandidates.reduce((sum: number, c: any) => sum + Number(c.qtyBase || 0), 0)
    );
    if (totalBatchAvail + 1e-6 < qtyBaseNeeded) {
      const batchLabel = sortedCandidates[0]?.batchNo || preferredBatchNo || preferredBatchId;
      throw new Error(
        `Stok ${product.name} (Batch ${batchLabel}) di cabang pengirim tidak mencukupi. Tersedia ${totalBatchAvail} ${product.baseUnit}, diminta ${qtyBaseNeeded} ${product.baseUnit}.`
      );
    }

    await consumeBatchCandidates(sortedCandidates, qtyBaseNeeded);
    return allocations;
  }

  // Mode 2: Stok unbatched eksplisit
  if (preferredBatchId === "UNBATCHED") {
    const unbatchedRows = await tx
      .select()
      .from(schema.branchStocks)
      .where(
        and(
          eq(schema.branchStocks.branchId, sourceBranchId),
          eq(schema.branchStocks.productId, product.id),
          sql`${schema.branchStocks.unbatchedQtyBase} > 0`
        )
      )
      .orderBy(desc(schema.branchStocks.unbatchedQtyBase));

    const totalUnbatched = roundTransferQty(
      unbatchedRows.reduce((sum: number, r: any) => sum + Number(r.unbatchedQtyBase || 0), 0)
    );
    if (totalUnbatched + 1e-6 < qtyBaseNeeded) {
      throw new Error(
        `Stok ${product.name} (STOK-UMUM) di cabang pengirim tidak mencukupi. Tersedia ${totalUnbatched} ${product.baseUnit}, diminta ${qtyBaseNeeded} ${product.baseUnit}.`
      );
    }

    const fallbackBatchId = await getOrCreateTransferBatch(
      tx,
      product.id,
      "NON-BATCH",
      tenantId,
      null
    );

    let rem = qtyBaseNeeded;
    for (const row of unbatchedRows) {
      if (rem <= 0) break;
      const avail = roundTransferQty(Number(row.unbatchedQtyBase || 0));
      if (avail <= 0) continue;
      const take = roundTransferQty(Math.min(avail, rem));
      await deductBranchTotal(row.locationId, take, true);
      allocations.push({
        locationId: row.locationId,
        batchId: fallbackBatchId,
        qtyBase: take,
        costPerUnit: refBuyPrice
      });
      rem = roundTransferQty(rem - take);
    }
    return allocations;
  }

  // Mode 3: AUTO FEFO + fallback stok unbatched bila perlu
  const fefoCandidates = await tx
    .select({
      id: schema.branchBatchStocks.id,
      locationId: schema.branchBatchStocks.locationId,
      batchId: schema.branchBatchStocks.batchId,
      qtyBase: schema.branchBatchStocks.qtyBase,
      buyPrice: schema.branchBatchStocks.buyPrice,
      batchNo: schema.productBatches.batchNo,
      expiredDate: schema.productBatches.expiredDate
    })
    .from(schema.branchBatchStocks)
    .leftJoin(
      schema.productBatches,
      eq(schema.branchBatchStocks.batchId, schema.productBatches.id)
    )
    .where(
      and(
        eq(schema.branchBatchStocks.branchId, sourceBranchId),
        eq(schema.branchBatchStocks.productId, product.id),
        sql`${schema.branchBatchStocks.qtyBase} > 0`
      )
    )
    .orderBy(
      sql`${schema.productBatches.expiredDate} ASC NULLS LAST`,
      asc(schema.branchBatchStocks.updatedAt)
    );

  const prioritizedCandidates = preferredBatchNo
    ? [...fefoCandidates].sort((a, b) => {
        const aMatch = (a.batchNo || "").toUpperCase() === preferredBatchNo.trim().toUpperCase() ? 0 : 1;
        const bMatch = (b.batchNo || "").toUpperCase() === preferredBatchNo.trim().toUpperCase() ? 0 : 1;
        return aMatch - bMatch;
      })
    : fefoCandidates;

  const unbatchedRows = await tx
    .select()
    .from(schema.branchStocks)
    .where(
      and(
        eq(schema.branchStocks.branchId, sourceBranchId),
        eq(schema.branchStocks.productId, product.id),
        sql`${schema.branchStocks.unbatchedQtyBase} > 0`
      )
    );

  const totalBatched = prioritizedCandidates.reduce((sum: number, c: any) => sum + Number(c.qtyBase || 0), 0);
  const totalUnbatched = unbatchedRows.reduce((sum: number, r: any) => sum + Number(r.unbatchedQtyBase || 0), 0);
  const totalAvail = roundTransferQty(totalBatched + totalUnbatched);

  if (totalAvail + 1e-6 < qtyBaseNeeded) {
    throw new Error(
      `Stok ${product.name} di cabang pengirim tidak mencukupi. Tersedia ${totalAvail} ${product.baseUnit}, diminta ${qtyBaseNeeded} ${product.baseUnit}.`
    );
  }

  let rem = await consumeBatchCandidates(prioritizedCandidates, qtyBaseNeeded);

  if (rem > 0) {
    const fallbackBatchId = await getOrCreateTransferBatch(
      tx,
      product.id,
      "NON-BATCH",
      tenantId,
      null
    );
    for (const row of unbatchedRows) {
      if (rem <= 0) break;
      const avail = roundTransferQty(Number(row.unbatchedQtyBase || 0));
      if (avail <= 0) continue;
      const take = roundTransferQty(Math.min(avail, rem));
      await deductBranchTotal(row.locationId || defaultSourceLocationId, take, true);
      allocations.push({
        locationId: row.locationId || defaultSourceLocationId,
        batchId: fallbackBatchId,
        qtyBase: take,
        costPerUnit: refBuyPrice
      });
      rem = roundTransferQty(rem - take);
    }
  }

  return allocations;
}
