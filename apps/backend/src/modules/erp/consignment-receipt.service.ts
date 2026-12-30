import { db, schema } from "@apoteku/db";
import { and, eq, sql } from "drizzle-orm";
import { applyStockInflowWithReconciliation } from "../inventory/reconciliation.service.js";
import { requireTenantId } from "../auth/tenant-scope.js";
import {
  createIsolatedConsignmentBatch,
  isConsignmentUuid,
  resolveConsignmentBranchId,
  resolveConsignmentLocationId,
  resolveConsignmentProductAndUnit,
  resolveConsignmentSupplierId,
  resolveConsignmentUserId
} from "./consignment-helpers.service.js";

/**
 * Mencatat penerimaan barang titipan konsinyasi & membuka batch terisolasi + stok cabang.
 */
export async function createConsignmentReceipt(tenantIdParam: string, body: any) {
  const tenantId = requireTenantId(tenantIdParam, "createConsignment");
  const rawItems =
    Array.isArray(body.items) && body.items.length > 0
      ? body.items
      : [
          {
            poItemId: body.poItemId,
            productId: body.productId,
            productName: body.productName,
            unitName: body.unitName || body.unit,
            receivedQty: body.receivedQty ?? body.qty ?? 1,
            unitPrice: body.unitPrice ?? body.costPrice ?? 0,
            sellingPrice: body.sellingPrice ?? 0,
            batchNo: body.batchNo || body.batchNumber,
            expiredDate: body.expiredDate || body.expiryDate
          }
        ];

  if (rawItems.length === 0) {
    throw new Error("Minimal 1 item produk titipan konsinyasi wajib diisi");
  }

  return await db.transaction(async (tx) => {
    const branchId = await resolveConsignmentBranchId(tx, tenantId, body.branchId);
    const locationId = await resolveConsignmentLocationId(tx, tenantId, branchId, body.locationId);
    const supplierId = await resolveConsignmentSupplierId(tx, tenantId, body.supplierId, body.supplierName);
    const receivedBy = await resolveConsignmentUserId(tx, tenantId, body.receivedBy);

    // Resolve optional Purchase Order (SP Konsinyasi) milik tenant ini
    let targetPoId: string | null = null;
    if (isConsignmentUuid(body.purchaseOrderId)) {
      const [ownedPo] = await tx
        .select({ id: schema.purchaseOrders.id })
        .from(schema.purchaseOrders)
        .where(and(eq(schema.purchaseOrders.id, body.purchaseOrderId), eq(schema.purchaseOrders.tenantId, tenantId)))
        .limit(1);
      if (!ownedPo) {
        throw new Error("Surat Pesanan (PO) konsinyasi tidak ditemukan atau bukan milik tenant aktif.");
      }
      targetPoId = ownedPo.id;
    } else if (body.poNumber && body.poNumber !== "NONE") {
      const [foundPo] = await tx
        .select({ id: schema.purchaseOrders.id })
        .from(schema.purchaseOrders)
        .where(
          and(
            eq(schema.purchaseOrders.tenantId, tenantId),
            eq(schema.purchaseOrders.poNumber, body.poNumber)
          )
        )
        .limit(1);
      if (foundPo) targetPoId = foundPo.id;
    }

    const now = new Date();
    const dateStr = now.toISOString().slice(0, 10);
    const receiptDate = body.date || dateStr;
    let receiptNumber =
      (body.receiptNumber || "").trim().toUpperCase() ||
      `KSN-${dateStr.slice(2).replace(/-/g, "")}-${Math.floor(1000 + Math.random() * 9000)}`;

    const [dupReceipt] = await tx
      .select({ id: schema.consignmentReceipts.id })
      .from(schema.consignmentReceipts)
      .where(
        and(
          eq(schema.consignmentReceipts.tenantId, tenantId),
          eq(schema.consignmentReceipts.receiptNumber, receiptNumber)
        )
      )
      .limit(1);
    if (dupReceipt) {
      receiptNumber = `${receiptNumber}-${Date.now().toString().slice(-3)}`;
    }

    const receiptId = crypto.randomUUID();
    await tx.insert(schema.consignmentReceipts).values({
      id: receiptId,
      tenantId,
      branchId,
      supplierId,
      locationId,
      purchaseOrderId: targetPoId,
      receiptNumber,
      receiptDate,
      notes: body.notes || "Penerimaan barang titipan konsinyasi",
      receivedBy
    });

    const createdItems: any[] = [];
    let lineNo = 1;

    for (const rawItem of rawItems) {
      const qtyReceived = Number(rawItem.receivedQty ?? rawItem.qty ?? 0);
      if (qtyReceived <= 0) continue;

      const { product, unitName, conversionFactor, masterSalePrice } =
        await resolveConsignmentProductAndUnit(
          tx,
          tenantId,
          rawItem.productId,
          rawItem.productName,
          rawItem.unitName || rawItem.unit
        );

      const qtyBase = qtyReceived * conversionFactor;
      const unitCost = Number(rawItem.unitPrice ?? rawItem.costPrice ?? 0);
      const costPerBase = unitCost / conversionFactor;
      const sellingPrice =
        Number(rawItem.sellingPrice || 0) > 0
          ? Number(rawItem.sellingPrice)
          : masterSalePrice > 0
            ? masterSalePrice
            : Math.round(unitCost * 1.3);

      const { batchId, batchNo, expiredDate } = await createIsolatedConsignmentBatch(
        tx,
        tenantId,
        product.id,
        rawItem.batchNo || rawItem.batchNumber,
        rawItem.expiredDate || rawItem.expiryDate
      );

      const itemId = crypto.randomUUID();
      await tx.insert(schema.consignmentReceiptItems).values({
        id: itemId,
        receiptId,
        productId: product.id,
        batchId,
        lineNo: lineNo++,
        unitName,
        conversionFactor: String(conversionFactor),
        qtyReceived: String(qtyReceived),
        qtyBase: String(qtyBase),
        costPrice: String(unitCost),
        sellingPrice: String(sellingPrice),
        subtotalCost: String(qtyReceived * unitCost)
      });

      const recon = await applyStockInflowWithReconciliation(tx, {
        tenantId,
        branchId,
        locationId,
        productId: product.id,
        inflowQtyBase: qtyBase,
        now
      });

      if (recon.netBatchAdd > 0) {
        await tx.insert(schema.branchBatchStocks).values({
          id: crypto.randomUUID(),
          tenantId,
          branchId,
          locationId,
          productId: product.id,
          batchId,
          qtyBase: String(recon.netBatchAdd),
          buyPrice: String(costPerBase),
          updatedAt: now
        });
      }

      const reconNote =
        recon.reconciledOffset > 0
          ? ` [auto-rekonsiliasi ${recon.reconciledOffset} satuan stok minus]`
          : "";

      await tx.insert(schema.stockLedger).values({
        id: crypto.randomUUID(),
        tenantId,
        branchId,
        locationId,
        productId: product.id,
        batchId,
        mutationType: "CONSIGNMENT_IN",
        quantityBase: String(qtyBase),
        costPerUnit: String(costPerBase),
        referenceId: receiptId,
        notes: `Penerimaan Konsinyasi ${receiptNumber} (${qtyReceived} ${unitName} = ${qtyBase} ${product.baseUnit})${reconNote}`,
        createdBy: receivedBy,
        createdAt: now
      });

      await tx
        .update(schema.products)
        .set({ updatedAt: now })
        .where(eq(schema.products.id, product.id));

      createdItems.push({
        id: itemId,
        productId: product.id,
        productName: product.name,
        unitName,
        conversionFactor,
        batchId,
        batchNo,
        expiredDate,
        receivedUnitQty: qtyReceived,
        receivedQty: qtyBase,
        unitPrice: costPerBase,
        sellingPrice: sellingPrice / conversionFactor
      });
    }

    if (createdItems.length === 0) {
      throw new Error("Tidak ada item konsinyasi valid dengan jumlah > 0");
    }

    if (targetPoId) {
      const poItems = await tx
        .select()
        .from(schema.purchaseOrderItems)
        .where(eq(schema.purchaseOrderItems.purchaseOrderId, targetPoId));

      for (const cItem of createdItems) {
        const matchPoItem = poItems.find((p: any) => p.productId === cItem.productId);
        if (matchPoItem) {
          const newRec = Number(matchPoItem.qtyReceived || 0) + Number(cItem.receivedUnitQty || 0);
          await tx
            .update(schema.purchaseOrderItems)
            .set({ qtyReceived: String(newRec) })
            .where(eq(schema.purchaseOrderItems.id, matchPoItem.id));
        }
      }

      await tx
        .update(schema.purchaseOrders)
        .set({ status: "RECEIVED" })
        .where(eq(schema.purchaseOrders.id, targetPoId));
    }

    return {
      receiptId,
      receiptNumber,
      tenantId,
      branchId,
      itemsCount: createdItems.length,
      items: createdItems
    };
  });
}

/**
 * Membatalkan & menghapus dokumen penerimaan konsinyasi yang belum terjual/disetor.
 */
export async function deleteConsignmentReceipt(tenantIdParam: string, idOrItemId: string) {
  const validTenantId = requireTenantId(tenantIdParam, "deleteConsignment");
  return await db.transaction(async (tx) => {
    let receiptId = idOrItemId;
    const [directReceipt] = await tx
      .select()
      .from(schema.consignmentReceipts)
      .where(
        and(
          eq(schema.consignmentReceipts.id, idOrItemId),
          eq(schema.consignmentReceipts.tenantId, validTenantId)
        )
      )
      .limit(1);

    let receipt = directReceipt;
    if (!receipt) {
      const [itemRow] = await tx
        .select()
        .from(schema.consignmentReceiptItems)
        .where(eq(schema.consignmentReceiptItems.id, idOrItemId))
        .limit(1);
      if (itemRow) {
        receiptId = itemRow.receiptId;
        const [parent] = await tx
          .select()
          .from(schema.consignmentReceipts)
          .where(
            and(
              eq(schema.consignmentReceipts.id, receiptId),
              eq(schema.consignmentReceipts.tenantId, validTenantId)
            )
          )
          .limit(1);
        receipt = parent;
      }
    }

    if (!receipt) {
      throw new Error("Dokumen penerimaan konsinyasi tidak ditemukan atau bukan milik tenant aktif");
    }

    const items = await tx
      .select()
      .from(schema.consignmentReceiptItems)
      .where(eq(schema.consignmentReceiptItems.receiptId, receipt.id));

    const batchIds = items.map((i) => i.batchId).filter(Boolean);
    if (batchIds.length > 0) {
      const [salesCount] = await tx
        .select({ count: sql<number>`COUNT(*)::int` })
        .from(schema.salesTransactionItems)
        .where(sql`${schema.salesTransactionItems.batchId} IN ${batchIds}`);

      if (Number(salesCount?.count || 0) > 0) {
        throw new Error(
          "Titipan konsinyasi tidak dapat dihapus karena barang sudah memiliki riwayat penjualan di kasir POS."
        );
      }

      const [settleCount] = await tx
        .select({ count: sql<number>`COUNT(*)::int` })
        .from(schema.consignmentSettlementItems)
        .where(sql`${schema.consignmentSettlementItems.batchId} IN ${batchIds}`);

      if (Number(settleCount?.count || 0) > 0) {
        throw new Error(
          "Titipan konsinyasi tidak dapat dihapus karena sudah memiliki riwayat setoran atau retur konsinyasi."
        );
      }
    }

    const userId = await resolveConsignmentUserId(tx, receipt.tenantId);
    const now = new Date();

    for (const it of items) {
      const factor = Math.max(1, Number(it.conversionFactor || 1));
      const qtyBase = Number(it.qtyBase || 0) > 0 ? Number(it.qtyBase) : Number(it.qtyReceived) * factor;
      const costPerBase = Number(it.costPrice || 0) / factor;

      const [bbs] = await tx
        .select()
        .from(schema.branchBatchStocks)
        .where(
          and(
            eq(schema.branchBatchStocks.branchId, receipt.branchId),
            eq(schema.branchBatchStocks.locationId, receipt.locationId),
            eq(schema.branchBatchStocks.productId, it.productId),
            eq(schema.branchBatchStocks.batchId, it.batchId)
          )
        )
        .limit(1);

      if (bbs) {
        const remaining = Number(bbs.qtyBase || 0);
        if (remaining < qtyBase - 0.0001) {
          throw new Error(
            "Stok fisik batch konsinyasi ini sudah berkurang akibat mutasi/opname sehingga tidak dapat dibatalkan."
          );
        }
        await tx
          .delete(schema.branchBatchStocks)
          .where(eq(schema.branchBatchStocks.id, bbs.id));
      }

      const [bs] = await tx
        .select()
        .from(schema.branchStocks)
        .where(
          and(
            eq(schema.branchStocks.branchId, receipt.branchId),
            eq(schema.branchStocks.locationId, receipt.locationId),
            eq(schema.branchStocks.productId, it.productId)
          )
        )
        .limit(1);

      if (bs) {
        const newTotal = Math.max(0, Number(bs.totalQtyBase || 0) - qtyBase);
        await tx
          .update(schema.branchStocks)
          .set({ totalQtyBase: String(newTotal), updatedAt: now })
          .where(eq(schema.branchStocks.id, bs.id));
      }

      await tx.insert(schema.stockLedger).values({
        id: crypto.randomUUID(),
        tenantId: receipt.tenantId,
        branchId: receipt.branchId,
        locationId: receipt.locationId,
        productId: it.productId,
        batchId: it.batchId,
        mutationType: "ADJUSTMENT",
        quantityBase: String(-qtyBase),
        costPerUnit: String(costPerBase),
        referenceId: receipt.id,
        notes: `Pembatalan Penerimaan Konsinyasi ${receipt.receiptNumber}`,
        createdBy: userId,
        createdAt: now
      });

      await tx
        .update(schema.products)
        .set({ updatedAt: now })
        .where(eq(schema.products.id, it.productId));
    }

    if (receipt.purchaseOrderId) {
      await tx
        .update(schema.purchaseOrders)
        .set({ status: "ORDERED" })
        .where(eq(schema.purchaseOrders.id, receipt.purchaseOrderId));
      await tx
        .update(schema.purchaseOrderItems)
        .set({ qtyReceived: "0" })
        .where(eq(schema.purchaseOrderItems.purchaseOrderId, receipt.purchaseOrderId));
    }

    await tx
      .delete(schema.consignmentReceipts)
      .where(eq(schema.consignmentReceipts.id, receipt.id));

    return {
      receiptNumber: receipt.receiptNumber,
      tenantId: receipt.tenantId,
      branchId: receipt.branchId,
      productIds: items.map((i) => i.productId)
    };
  });
}
