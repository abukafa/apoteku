import { db, schema } from "@apoteku/db";
import { and, eq, sql } from "drizzle-orm";
import {
  resolveActorUserIdForTenant,
  resolveBranchInTenant
} from "../auth/tenant-scope.js";

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isConsignmentUuid(val?: string | null): val is string {
  return Boolean(val && UUID_REGEX.test(val));
}

export async function resolveConsignmentBranchId(
  txOrDb: any,
  tenantId: string,
  candidate?: string
): Promise<string> {
  const branch = await resolveBranchInTenant(txOrDb, tenantId, candidate);
  return branch.id;
}

export async function resolveConsignmentLocationId(
  txOrDb: any,
  tenantId: string,
  branchId: string,
  candidate?: string
): Promise<string> {
  if (isConsignmentUuid(candidate)) {
    const [found] = await txOrDb
      .select({ id: schema.inventoryLocations.id })
      .from(schema.inventoryLocations)
      .where(
        and(
          eq(schema.inventoryLocations.id, candidate),
          eq(schema.inventoryLocations.tenantId, tenantId),
          eq(schema.inventoryLocations.branchId, branchId)
        )
      )
      .limit(1);
    if (found) return found.id;
  }

  const [defLoc] = await txOrDb
    .select({ id: schema.inventoryLocations.id })
    .from(schema.inventoryLocations)
    .where(
      and(
        eq(schema.inventoryLocations.tenantId, tenantId),
        eq(schema.inventoryLocations.branchId, branchId),
        eq(schema.inventoryLocations.isDefault, true)
      )
    )
    .limit(1);
  if (defLoc) return defLoc.id;

  const [anyLoc] = await txOrDb
    .select({ id: schema.inventoryLocations.id })
    .from(schema.inventoryLocations)
    .where(and(eq(schema.inventoryLocations.tenantId, tenantId), eq(schema.inventoryLocations.branchId, branchId)))
    .limit(1);
  if (anyLoc) return anyLoc.id;

  const newLocId = crypto.randomUUID();
  await txOrDb.insert(schema.inventoryLocations).values({
    id: newLocId,
    tenantId,
    branchId,
    code: "DEPO-UTAMA",
    name: "Etalase Depo Utama",
    isDefault: true,
    isActive: true
  });
  return newLocId;
}

export async function resolveConsignmentSupplierId(
  txOrDb: any,
  tenantId: string,
  candidateId?: string,
  candidateName?: string
): Promise<string> {
  if (isConsignmentUuid(candidateId)) {
    const [s] = await txOrDb
      .select({ id: schema.suppliers.id })
      .from(schema.suppliers)
      .where(and(eq(schema.suppliers.id, candidateId), eq(schema.suppliers.tenantId, tenantId)))
      .limit(1);
    if (s) return s.id;
    throw new Error("Supplier yang dipilih tidak valid atau bukan milik tenant apotek aktif.");
  }
  if (candidateName) {
    const [s] = await txOrDb
      .select({ id: schema.suppliers.id })
      .from(schema.suppliers)
      .where(and(eq(schema.suppliers.tenantId, tenantId), sql`${schema.suppliers.name} ILIKE ${candidateName}`))
      .limit(1);
    if (s) return s.id;
  }
  const [anySup] = await txOrDb
    .select({ id: schema.suppliers.id })
    .from(schema.suppliers)
    .where(eq(schema.suppliers.tenantId, tenantId))
    .limit(1);
  if (!anySup) throw new Error("Supplier / vendor konsinyasi tidak ditemukan di master");
  return anySup.id;
}

export async function resolveConsignmentUserId(
  txOrDb: any,
  tenantId: string,
  candidate?: string
): Promise<string> {
  return (await resolveActorUserIdForTenant(txOrDb, candidate, tenantId)) || crypto.randomUUID();
}

export async function resolveConsignmentProductAndUnit(
  txOrDb: any,
  tenantId: string,
  productId?: string,
  productName?: string,
  requestedUnitName?: string
) {
  let product: any = null;
  if (isConsignmentUuid(productId)) {
    const [p] = await txOrDb
      .select()
      .from(schema.products)
      .where(and(eq(schema.products.id, productId), eq(schema.products.tenantId, tenantId)))
      .limit(1);
    product = p;
  }
  if (!product && productName) {
    const [p] = await txOrDb
      .select()
      .from(schema.products)
      .where(and(eq(schema.products.tenantId, tenantId), sql`${schema.products.name} ILIKE ${productName}`))
      .limit(1);
    product = p;
  }
  if (!product) {
    throw new Error(`Produk "${productName || productId || "-"}" tidak ditemukan di master obat`);
  }

  const units = await txOrDb
    .select()
    .from(schema.productUnits)
    .where(eq(schema.productUnits.productId, product.id));

  const targetUnitUpper = (requestedUnitName || "").trim().toUpperCase();
  const matchedUnit =
    units.find((u: any) => String(u.unitName || "").trim().toUpperCase() === targetUnitUpper) ||
    units.find((u: any) => u.isBaseUnit) ||
    units[0];

  const unitName = matchedUnit?.unitName || targetUnitUpper || product.baseUnit || "PCS";
  const conversionFactor = Math.max(1, Number(matchedUnit?.conversionFactor || 1));
  const masterSalePrice = Number(matchedUnit?.salePriceGeneral || 0);
  const masterBuyPrice = Number(matchedUnit?.buyPrice || 0);

  return {
    product,
    unitName,
    conversionFactor,
    masterSalePrice,
    masterBuyPrice
  };
}

/**
 * Pastikan setiap baris penerimaan konsinyasi memiliki batch tersendiri agar
 * perhitungan penjualan POS per batch tidak tercampur dengan pembelian reguler.
 */
export async function createIsolatedConsignmentBatch(
  tx: any,
  tenantId: string,
  productId: string,
  requestedBatchNo?: string,
  requestedExpDate?: string
): Promise<{ batchId: string; batchNo: string; expiredDate: string }> {
  const expiredDate =
    requestedExpDate && /^\d{4}-\d{2}-\d{2}$/.test(requestedExpDate)
      ? requestedExpDate
      : "2027-12-31";
  const baseBatchNo =
    (requestedBatchNo || "").trim().toUpperCase() ||
    `KSN-${new Date().toISOString().slice(2, 10).replace(/-/g, "")}-${Math.floor(100 + Math.random() * 900)}`;

  let candidateNo = baseBatchNo;
  let attempt = 0;

  while (attempt < 20) {
    const [existing] = await tx
      .select({ id: schema.productBatches.id })
      .from(schema.productBatches)
      .where(
        and(
          eq(schema.productBatches.tenantId, tenantId),
          eq(schema.productBatches.productId, productId),
          eq(schema.productBatches.batchNo, candidateNo),
          eq(schema.productBatches.expiredDate, expiredDate)
        )
      )
      .limit(1);

    if (!existing) {
      const batchId = crypto.randomUUID();
      await tx.insert(schema.productBatches).values({
        id: batchId,
        tenantId,
        productId,
        batchNo: candidateNo,
        expiredDate
      });
      return { batchId, batchNo: candidateNo, expiredDate };
    }

    attempt++;
    candidateNo = `${baseBatchNo}-${String(attempt).padStart(2, "0")}`;
  }

  const fallbackNo = `${baseBatchNo}-${Date.now().toString().slice(-4)}`;
  const batchId = crypto.randomUUID();
  await tx.insert(schema.productBatches).values({
    id: batchId,
    tenantId,
    productId,
    batchNo: fallbackNo,
    expiredDate
  });
  return { batchId, batchNo: fallbackNo, expiredDate };
}

export async function computeConsignmentBatchMetrics(
  items: Array<{ branchId: string; locationId: string; productId: string; batchId: string }>
) {
  const batchIds = Array.from(new Set(items.map((i) => i.batchId).filter(Boolean)));
  const batchStockMap = new Map<string, number>();
  const posSoldMap = new Map<string, number>();
  const settledMap = new Map<
    string,
    { settledSoldQty: number; returnedQty: number; lostQty: number; totalPaid: number }
  >();

  if (batchIds.length === 0) {
    return { batchStockMap, posSoldMap, settledMap };
  }

  // 1. Sisa stok fisik real-time di branch_batch_stocks
  const stockRows = await db
    .select({
      branchId: schema.branchBatchStocks.branchId,
      locationId: schema.branchBatchStocks.locationId,
      productId: schema.branchBatchStocks.productId,
      batchId: schema.branchBatchStocks.batchId,
      qtyBase: schema.branchBatchStocks.qtyBase
    })
    .from(schema.branchBatchStocks)
    .where(sql`${schema.branchBatchStocks.batchId} IN ${batchIds}`);

  for (const s of stockRows) {
    const key = `${s.branchId}_${s.locationId}_${s.productId}_${s.batchId}`;
    batchStockMap.set(key, Number(s.qtyBase || 0));
  }

  // 2. Total penjualan POS riil per batch & cabang dari sales_transaction_items
  const salesRows = await db
    .select({
      branchId: schema.salesTransactions.branchId,
      batchId: schema.salesTransactionItems.batchId,
      totalSoldBase: sql<number>`COALESCE(SUM(${schema.salesTransactionItems.qtyBase}), 0)::numeric`
    })
    .from(schema.salesTransactionItems)
    .innerJoin(
      schema.salesTransactions,
      eq(schema.salesTransactionItems.transactionId, schema.salesTransactions.id)
    )
    .where(sql`${schema.salesTransactionItems.batchId} IN ${batchIds}`)
    .groupBy(schema.salesTransactions.branchId, schema.salesTransactionItems.batchId);

  for (const sr of salesRows) {
    if (!sr.batchId) continue;
    posSoldMap.set(`${sr.branchId}_${sr.batchId}`, Number(sr.totalSoldBase || 0));
  }

  // 3. Total sudah disetor / diretur / hilang dari consignment_settlement_items
  const settleRows = await db
    .select({
      branchId: schema.consignmentSettlements.branchId,
      batchId: schema.consignmentSettlementItems.batchId,
      soldQty: sql<number>`COALESCE(SUM(${schema.consignmentSettlementItems.soldQty}), 0)::numeric`,
      returnedQty: sql<number>`COALESCE(SUM(${schema.consignmentSettlementItems.returnedQty}), 0)::numeric`,
      lostQty: sql<number>`COALESCE(SUM(${schema.consignmentSettlementItems.lostQty}), 0)::numeric`,
      subtotalPayable: sql<number>`COALESCE(SUM(${schema.consignmentSettlementItems.subtotalPayable}), 0)::numeric`
    })
    .from(schema.consignmentSettlementItems)
    .innerJoin(
      schema.consignmentSettlements,
      eq(schema.consignmentSettlementItems.settlementId, schema.consignmentSettlements.id)
    )
    .where(sql`${schema.consignmentSettlementItems.batchId} IN ${batchIds}`)
    .groupBy(schema.consignmentSettlements.branchId, schema.consignmentSettlementItems.batchId);

  for (const st of settleRows) {
    if (!st.batchId) continue;
    settledMap.set(`${st.branchId}_${st.batchId}`, {
      settledSoldQty: Number(st.soldQty || 0),
      returnedQty: Number(st.returnedQty || 0),
      lostQty: Number(st.lostQty || 0),
      totalPaid: Number(st.subtotalPayable || 0)
    });
  }

  return { batchStockMap, posSoldMap, settledMap };
}
