import { db, schema } from "@apoteku/db";
import { and, eq, sql } from "drizzle-orm";
import { requireTenantId } from "../auth/tenant-scope.js";
import { resolveConsignmentUserId } from "./consignment-helpers.service.js";

/**
 * Memproses setoran penjualan, retur ke vendor, atau barang hilang atas item titipan konsinyasi.
 */
export async function settleConsignmentItem(tenantIdParam: string, itemId: string, body: any = {}) {
  const validTenantId = requireTenantId(tenantIdParam, "settleConsignment");
  return await db.transaction(async (tx) => {
    const [item] = await tx
      .select()
      .from(schema.consignmentReceiptItems)
      .where(eq(schema.consignmentReceiptItems.id, itemId))
      .limit(1);

    if (!item) {
      throw new Error("Item titipan konsinyasi tidak ditemukan");
    }

    const [receipt] = await tx
      .select()
      .from(schema.consignmentReceipts)
      .where(
        and(
          eq(schema.consignmentReceipts.id, item.receiptId),
          eq(schema.consignmentReceipts.tenantId, validTenantId)
        )
      )
      .limit(1);

    if (!receipt) {
      throw new Error("Dokumen tanda terima konsinyasi tidak ditemukan atau bukan milik tenant aktif");
    }

    const [product] = await tx
      .select({ id: schema.products.id, name: schema.products.name, baseUnit: schema.products.baseUnit })
      .from(schema.products)
      .where(eq(schema.products.id, item.productId))
      .limit(1);

    const [supplier] = await tx
      .select({ id: schema.suppliers.id, name: schema.suppliers.name })
      .from(schema.suppliers)
      .where(eq(schema.suppliers.id, receipt.supplierId))
      .limit(1);

    const factor = Math.max(1, Number(item.conversionFactor || 1));
    const receivedBase =
      Number(item.qtyBase || 0) > 0 ? Number(item.qtyBase) : Number(item.qtyReceived) * factor;
    const costPerBase = Number(item.costPrice || 0) / factor;

    const [posAgg] = await tx
      .select({
        totalSoldBase: sql<number>`COALESCE(SUM(${schema.salesTransactionItems.qtyBase}), 0)::numeric`
      })
      .from(schema.salesTransactionItems)
      .innerJoin(
        schema.salesTransactions,
        eq(schema.salesTransactionItems.transactionId, schema.salesTransactions.id)
      )
      .where(
        and(
          eq(schema.salesTransactions.branchId, receipt.branchId),
          eq(schema.salesTransactionItems.batchId, item.batchId)
        )
      );

    const [settledAgg] = await tx
      .select({
        settledSoldQty: sql<number>`COALESCE(SUM(${schema.consignmentSettlementItems.soldQty}), 0)::numeric`,
        returnedQty: sql<number>`COALESCE(SUM(${schema.consignmentSettlementItems.returnedQty}), 0)::numeric`,
        lostQty: sql<number>`COALESCE(SUM(${schema.consignmentSettlementItems.lostQty}), 0)::numeric`
      })
      .from(schema.consignmentSettlementItems)
      .innerJoin(
        schema.consignmentSettlements,
        eq(schema.consignmentSettlementItems.settlementId, schema.consignmentSettlements.id)
      )
      .where(
        and(
          eq(schema.consignmentSettlements.branchId, receipt.branchId),
          eq(schema.consignmentSettlementItems.batchId, item.batchId)
        )
      );

    const [batchStockRow] = await tx
      .select()
      .from(schema.branchBatchStocks)
      .where(
        and(
          eq(schema.branchBatchStocks.branchId, receipt.branchId),
          eq(schema.branchBatchStocks.locationId, receipt.locationId),
          eq(schema.branchBatchStocks.productId, item.productId),
          eq(schema.branchBatchStocks.batchId, item.batchId)
        )
      )
      .limit(1);

    const realPosSold = Math.min(receivedBase, Number(posAgg?.totalSoldBase || 0));
    const alreadySettledSold = Number(settledAgg?.settledSoldQty || 0);
    const maxUnsettledSold = Math.max(0, realPosSold - alreadySettledSold);
    const currentBatchStock = Number(batchStockRow?.qtyBase || 0);

    const soldQtyToSettle =
      body.soldQty !== undefined ? Math.max(0, Number(body.soldQty)) : maxUnsettledSold;
    const returnedQty = Math.max(0, Number(body.returnedQty || 0));
    const lostQty = Math.max(0, Number(body.lostQty || 0));
    const discountAmount = Math.max(0, Number(body.discountAmount || 0));

    if (soldQtyToSettle > maxUnsettledSold + 0.0001) {
      throw new Error(
        `Qty setor terjual (${soldQtyToSettle}) melebihi penjualan belum disetor (${maxUnsettledSold} ${product?.baseUnit || "unit"})`
      );
    }

    const stockDeduction = returnedQty + lostQty;
    if (stockDeduction > currentBatchStock + 0.0001) {
      throw new Error(
        `Qty retur/hilang (${stockDeduction}) melebihi sisa stok fisik batch saat ini (${currentBatchStock} ${product?.baseUnit || "unit"})`
      );
    }

    if (soldQtyToSettle <= 0 && returnedQty <= 0 && lostQty <= 0) {
      throw new Error(
        "Belum ada item terjual di POS maupun item yang diretur untuk diproses"
      );
    }

    const settledBy = await resolveConsignmentUserId(tx, receipt.tenantId, body.settledBy);
    const now = new Date();
    const dateStr = now.toISOString().slice(0, 10);
    const yyyymmdd = dateStr.replace(/-/g, "");
    const settlementNumber = `STL-${yyyymmdd}-${Math.floor(100 + Math.random() * 900)}`;
    const settlementId = crypto.randomUUID();

    const totalSoldAmount = Math.round((soldQtyToSettle + lostQty) * costPerBase);
    const totalPaidAmount = Math.max(0, totalSoldAmount - discountAmount);
    const paymentMethod = (body.paymentMethod || "KAS_KASIR").trim();

    await tx.insert(schema.consignmentSettlements).values({
      id: settlementId,
      tenantId: receipt.tenantId,
      branchId: receipt.branchId,
      supplierId: receipt.supplierId,
      locationId: receipt.locationId,
      settlementNumber,
      settlementDate: body.settlementDate || dateStr,
      totalSoldAmount: String(totalSoldAmount),
      discountAmount: String(discountAmount),
      totalPaidAmount: String(totalPaidAmount),
      paymentMethod,
      notes:
        body.notes ||
        `Setor & rekonsiliasi titipan ${receipt.receiptNumber} (${product?.name || "Obat"})`,
      settledBy
    });

    await tx.insert(schema.consignmentSettlementItems).values({
      id: crypto.randomUUID(),
      settlementId,
      productId: item.productId,
      batchId: item.batchId,
      lineNo: 1,
      soldQty: String(soldQtyToSettle),
      returnedQty: String(returnedQty),
      lostQty: String(lostQty),
      unitCost: String(costPerBase),
      subtotalPayable: String(totalPaidAmount)
    });

    if (stockDeduction > 0) {
      if (batchStockRow) {
        const newBatchQty = Math.max(0, currentBatchStock - stockDeduction);
        await tx
          .update(schema.branchBatchStocks)
          .set({ qtyBase: String(newBatchQty), updatedAt: now })
          .where(eq(schema.branchBatchStocks.id, batchStockRow.id));
      }

      const [branchStockRow] = await tx
        .select()
        .from(schema.branchStocks)
        .where(
          and(
            eq(schema.branchStocks.locationId, receipt.locationId),
            eq(schema.branchStocks.productId, item.productId)
          )
        )
        .limit(1);

      if (branchStockRow) {
        const newTotalQty = Math.max(0, Number(branchStockRow.totalQtyBase || 0) - stockDeduction);
        await tx
          .update(schema.branchStocks)
          .set({ totalQtyBase: String(newTotalQty), updatedAt: now })
          .where(eq(schema.branchStocks.id, branchStockRow.id));
      }

      if (returnedQty > 0) {
        await tx.insert(schema.stockLedger).values({
          id: crypto.randomUUID(),
          tenantId: receipt.tenantId,
          branchId: receipt.branchId,
          locationId: receipt.locationId,
          productId: item.productId,
          batchId: item.batchId,
          mutationType: "CONSIGNMENT_RETURN",
          quantityBase: String(-returnedQty),
          costPerUnit: String(costPerBase),
          referenceId: settlementId,
          notes: `Retur Sisa Konsinyasi ${settlementNumber} (${receipt.receiptNumber}) ke ${supplier?.name || "Vendor"}`,
          createdBy: settledBy,
          createdAt: now
        });
      }

      if (lostQty > 0) {
        await tx.insert(schema.stockLedger).values({
          id: crypto.randomUUID(),
          tenantId: receipt.tenantId,
          branchId: receipt.branchId,
          locationId: receipt.locationId,
          productId: item.productId,
          batchId: item.batchId,
          mutationType: "ADJUSTMENT",
          quantityBase: String(-lostQty),
          costPerUnit: String(costPerBase),
          referenceId: settlementId,
          notes: `Selisih/Hilang Konsinyasi ${settlementNumber} (${receipt.receiptNumber})`,
          createdBy: settledBy,
          createdAt: now
        });
      }

      await tx
        .update(schema.products)
        .set({ updatedAt: now })
        .where(eq(schema.products.id, item.productId));
    }

    if (totalPaidAmount > 0) {
      const upperMethod = paymentMethod.toUpperCase();
      const account =
        upperMethod.includes("TRANSFER") ||
        upperMethod.includes("BANK") ||
        upperMethod.includes("BCA") ||
        upperMethod.includes("BRI") ||
        upperMethod.includes("MANDIRI")
          ? "BANK_TRANSFER"
          : "KAS_LACI";

      await tx.insert(schema.cashMutations).values({
        id: crypto.randomUUID(),
        tenantId: receipt.tenantId,
        branchId: receipt.branchId,
        type: "OUT",
        category: "Setor Konsinyasi",
        account,
        refNumber: settlementNumber,
        amount: String(totalPaidAmount),
        description: `Setor Konsinyasi ${receipt.receiptNumber} (${supplier?.name || "Vendor"}) - ${product?.name || "Obat"} (${soldQtyToSettle + lostQty} ${product?.baseUnit || "unit"})`,
        operator: body.operator || "Staf Keuangan",
        transactionDate: now
      });
    }

    const remainingAfterSettle = Math.max(0, currentBatchStock - stockDeduction);
    const unsettledAfterSettle = Math.max(0, maxUnsettledSold - soldQtyToSettle);
    if (remainingAfterSettle <= 0 && unsettledAfterSettle <= 0) {
      const currentNotes = receipt.notes || "";
      if (!currentNotes.includes("[SETTLED]")) {
        await tx
          .update(schema.consignmentReceipts)
          .set({
            notes: `${currentNotes} [SETTLED]`.trim()
          })
          .where(eq(schema.consignmentReceipts.id, receipt.id));
      }
    }

    return {
      settlementId,
      settlementNumber,
      tenantId: receipt.tenantId,
      branchId: receipt.branchId,
      productId: item.productId,
      receiptNumber: receipt.receiptNumber,
      soldQtySettled: soldQtyToSettle,
      returnedQty,
      lostQty,
      totalPaidAmount,
      remainingBatchStock: remainingAfterSettle,
      isFullyClosed: remainingAfterSettle <= 0 && unsettledAfterSettle <= 0
    };
  });
}
