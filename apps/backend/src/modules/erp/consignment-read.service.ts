import { db, schema } from "@apoteku/db";
import { and, desc, eq, sql } from "drizzle-orm";
import { assertBranchBelongsToTenant, requireTenantId } from "../auth/tenant-scope.js";
import { computeConsignmentBatchMetrics, isConsignmentUuid } from "./consignment-helpers.service.js";

/**
 * Mengambil daftar item penerimaan konsinyasi beserta status stok & penjualan POS-nya.
 */
export async function listConsignmentReceipts(tenantId: string, branchId?: string) {
  const validTenantId = requireTenantId(tenantId, "listConsignments");
  const conditions = [eq(schema.consignmentReceipts.tenantId, validTenantId)];
  if (branchId && branchId !== "ALL" && isConsignmentUuid(branchId)) {
    await assertBranchBelongsToTenant(db, branchId, validTenantId);
    conditions.push(eq(schema.consignmentReceipts.branchId, branchId));
  }
  const receipts = await db
    .select({
      id: schema.consignmentReceipts.id,
      receiptNumber: schema.consignmentReceipts.receiptNumber,
      branchId: schema.consignmentReceipts.branchId,
      branchName: schema.branches.name,
      locationId: schema.consignmentReceipts.locationId,
      supplierId: schema.consignmentReceipts.supplierId,
      supplierName: schema.suppliers.name,
      purchaseOrderId: schema.consignmentReceipts.purchaseOrderId,
      poNumber: schema.purchaseOrders.poNumber,
      receiptDate: schema.consignmentReceipts.receiptDate,
      notes: schema.consignmentReceipts.notes
    })
    .from(schema.consignmentReceipts)
    .leftJoin(schema.suppliers, eq(schema.consignmentReceipts.supplierId, schema.suppliers.id))
    .leftJoin(schema.branches, eq(schema.consignmentReceipts.branchId, schema.branches.id))
    .leftJoin(
      schema.purchaseOrders,
      eq(schema.consignmentReceipts.purchaseOrderId, schema.purchaseOrders.id)
    )
    .where(and(...conditions))
    .orderBy(desc(schema.consignmentReceipts.receiptDate), desc(schema.consignmentReceipts.createdAt));

  const receiptIds = receipts.map((r) => r.id);
  if (receiptIds.length === 0) return [];

  const items = await db
    .select({
      id: schema.consignmentReceiptItems.id,
      receiptId: schema.consignmentReceiptItems.receiptId,
      productId: schema.consignmentReceiptItems.productId,
      productName: schema.products.name,
      baseUnit: schema.products.baseUnit,
      batchId: schema.consignmentReceiptItems.batchId,
      batchNo: schema.productBatches.batchNo,
      expiredDate: schema.productBatches.expiredDate,
      unitName: schema.consignmentReceiptItems.unitName,
      conversionFactor: schema.consignmentReceiptItems.conversionFactor,
      qtyReceived: schema.consignmentReceiptItems.qtyReceived,
      qtyBase: schema.consignmentReceiptItems.qtyBase,
      costPrice: schema.consignmentReceiptItems.costPrice,
      sellingPrice: schema.consignmentReceiptItems.sellingPrice,
      subtotalCost: schema.consignmentReceiptItems.subtotalCost
    })
    .from(schema.consignmentReceiptItems)
    .leftJoin(schema.products, eq(schema.consignmentReceiptItems.productId, schema.products.id))
    .leftJoin(
      schema.productBatches,
      eq(schema.consignmentReceiptItems.batchId, schema.productBatches.id)
    )
    .where(sql`${schema.consignmentReceiptItems.receiptId} IN ${receiptIds}`);

  const receiptMap = new Map<string, (typeof receipts)[number]>();
  for (const r of receipts) receiptMap.set(r.id, r);

  const metricInputs = items
    .map((it) => {
      const rec = receiptMap.get(it.receiptId);
      if (!rec) return null;
      return {
        branchId: rec.branchId,
        locationId: rec.locationId,
        productId: it.productId,
        batchId: it.batchId
      };
    })
    .filter((x): x is NonNullable<typeof x> => Boolean(x));

  const { batchStockMap, posSoldMap, settledMap } = await computeConsignmentBatchMetrics(metricInputs);

  const list: any[] = [];
  for (const r of receipts) {
    const rItems = items.filter((it) => it.receiptId === r.id);
    for (const it of rItems) {
      const factor = Math.max(1, Number(it.conversionFactor || 1));
      const receivedUnitQty = Number(it.qtyReceived || 0);
      const receivedBase =
        Number(it.qtyBase || 0) > 0 ? Number(it.qtyBase) : receivedUnitQty * factor;
      const unitCost = Number(it.costPrice || 0);
      const costPerBase = unitCost / factor;
      const sellingUnit =
        Number(it.sellingPrice || 0) > 0 ? Number(it.sellingPrice) : Math.round(unitCost * 1.3);
      const sellingPerBase = sellingUnit / factor;

      const stockKey = `${r.branchId}_${r.locationId}_${it.productId}_${it.batchId}`;
      const posKey = `${r.branchId}_${it.batchId}`;

      const rawPosSold = posSoldMap.get(posKey) || 0;
      const settledInfo = settledMap.get(posKey) || {
        settledSoldQty: 0,
        returnedQty: 0,
        lostQty: 0,
        totalPaid: 0
      };

      const batchRemainingBase = batchStockMap.has(stockKey)
        ? Number(batchStockMap.get(stockKey) || 0)
        : Math.max(
            0,
            receivedBase - rawPosSold - settledInfo.returnedQty - settledInfo.lostQty
          );

      const soldBase = Math.min(receivedBase, rawPosSold);
      const unsettledSoldBase = Math.max(0, soldBase - settledInfo.settledSoldQty);
      const unsettledAmount = Math.round(unsettledSoldBase * costPerBase);
      const legacyMarkedSettled = (r.notes || "").includes("[SETTLED]");

      const isFullyClosed =
        legacyMarkedSettled ||
        (batchRemainingBase <= 0 &&
          unsettledSoldBase <= 0 &&
          (settledInfo.settledSoldQty > 0 || settledInfo.returnedQty > 0 || settledInfo.lostQty > 0));

      const status = isFullyClosed
        ? "SETTLED"
        : unsettledSoldBase > 0
          ? "READY_TO_SETTLE"
          : "ACTIVE";

      list.push({
        id: it.id,
        receiptId: r.id,
        receiptNumber: r.receiptNumber,
        purchaseOrderId: r.purchaseOrderId || null,
        poNumber: r.poNumber || null,
        branchId: r.branchId,
        branchName: r.branchName || "Apotek Hafidz Farma",
        locationId: r.locationId,
        supplierId: r.supplierId,
        supplierName: r.supplierName || "Vendor Titipan",
        date: r.receiptDate,
        productId: it.productId,
        productName: it.productName || "Obat Titipan",
        baseUnit: it.baseUnit || "PCS",
        unitName: it.unitName || it.baseUnit || "PCS",
        conversionFactor: factor,
        batchId: it.batchId,
        batchNo: it.batchNo || "KSN-BATCH",
        expiredDate: it.expiredDate || "2027-12-31",
        receivedUnitQty,
        receivedQty: receivedBase,
        soldQty: soldBase,
        settledQty: settledInfo.settledSoldQty,
        unsettledSoldQty: unsettledSoldBase,
        returnedQty: settledInfo.returnedQty,
        lostQty: settledInfo.lostQty,
        remainingQty: batchRemainingBase,
        unitPrice: costPerBase,
        unitCostInput: unitCost,
        sellingPrice: sellingPerBase,
        sellingPriceInput: sellingUnit,
        unsettledAmount: legacyMarkedSettled ? 0 : unsettledAmount,
        totalPaidAmount: settledInfo.totalPaid,
        status
      });
    }
  }

  return list;
}

/**
 * Mengambil riwayat setoran & rekonsiliasi konsinyasi.
 */
export async function listConsignmentSettlements(tenantId: string, branchId?: string) {
  const validTenantId = requireTenantId(tenantId, "listSettlements");
  const conditions = [eq(schema.consignmentSettlements.tenantId, validTenantId)];
  if (branchId && branchId !== "ALL" && isConsignmentUuid(branchId)) {
    await assertBranchBelongsToTenant(db, branchId, validTenantId);
    conditions.push(eq(schema.consignmentSettlements.branchId, branchId));
  }
  const settlements = await db
    .select({
      id: schema.consignmentSettlements.id,
      settlementNumber: schema.consignmentSettlements.settlementNumber,
      settlementDate: schema.consignmentSettlements.settlementDate,
      branchId: schema.consignmentSettlements.branchId,
      branchName: schema.branches.name,
      supplierId: schema.consignmentSettlements.supplierId,
      supplierName: schema.suppliers.name,
      totalSoldAmount: schema.consignmentSettlements.totalSoldAmount,
      discountAmount: schema.consignmentSettlements.discountAmount,
      totalPaidAmount: schema.consignmentSettlements.totalPaidAmount,
      paymentMethod: schema.consignmentSettlements.paymentMethod,
      notes: schema.consignmentSettlements.notes,
      createdAt: schema.consignmentSettlements.createdAt
    })
    .from(schema.consignmentSettlements)
    .leftJoin(schema.suppliers, eq(schema.consignmentSettlements.supplierId, schema.suppliers.id))
    .leftJoin(schema.branches, eq(schema.consignmentSettlements.branchId, schema.branches.id))
    .where(and(...conditions))
    .orderBy(desc(schema.consignmentSettlements.settlementDate), desc(schema.consignmentSettlements.createdAt))
    .limit(100);

  const ids = settlements.map((s) => s.id);
  if (ids.length === 0) return [];

  const sItems = await db
    .select({
      id: schema.consignmentSettlementItems.id,
      settlementId: schema.consignmentSettlementItems.settlementId,
      productId: schema.consignmentSettlementItems.productId,
      productName: schema.products.name,
      baseUnit: schema.products.baseUnit,
      batchNo: schema.productBatches.batchNo,
      soldQty: schema.consignmentSettlementItems.soldQty,
      returnedQty: schema.consignmentSettlementItems.returnedQty,
      lostQty: schema.consignmentSettlementItems.lostQty,
      unitCost: schema.consignmentSettlementItems.unitCost,
      subtotalPayable: schema.consignmentSettlementItems.subtotalPayable
    })
    .from(schema.consignmentSettlementItems)
    .leftJoin(schema.products, eq(schema.consignmentSettlementItems.productId, schema.products.id))
    .leftJoin(schema.productBatches, eq(schema.consignmentSettlementItems.batchId, schema.productBatches.id))
    .where(sql`${schema.consignmentSettlementItems.settlementId} IN ${ids}`);

  const itemsBySettlement = new Map<string, any[]>();
  for (const it of sItems) {
    const arr = itemsBySettlement.get(it.settlementId) || [];
    arr.push({
      id: it.id,
      productId: it.productId,
      productName: it.productName || "Obat Konsinyasi",
      baseUnit: it.baseUnit || "PCS",
      batchNo: it.batchNo || "-",
      soldQty: Number(it.soldQty || 0),
      returnedQty: Number(it.returnedQty || 0),
      lostQty: Number(it.lostQty || 0),
      unitCost: Number(it.unitCost || 0),
      subtotalPayable: Number(it.subtotalPayable || 0)
    });
    itemsBySettlement.set(it.settlementId, arr);
  }

  return settlements.map((s) => ({
    id: s.id,
    settlementNumber: s.settlementNumber,
    settlementDate: s.settlementDate,
    branchId: s.branchId,
    branchName: s.branchName || "Apotek Hafidz Farma",
    supplierId: s.supplierId,
    supplierName: s.supplierName || "Vendor Konsinyasi",
    totalSoldAmount: Number(s.totalSoldAmount || 0),
    discountAmount: Number(s.discountAmount || 0),
    totalPaidAmount: Number(s.totalPaidAmount || 0),
    paymentMethod: s.paymentMethod,
    notes: s.notes || "",
    items: itemsBySettlement.get(s.id) || []
  }));
}
