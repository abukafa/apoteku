import { db, schema } from "@apoteku/db";
import { and, eq, sql } from "drizzle-orm";
import { emitPosCatalogStockChange } from "../pos/pos-realtime.js";
import { reverseDirectPurchaseCashOnVoid } from "./direct-purchase.service.js";
import { requireTenantId, resolveActorUserIdForTenant } from "../auth/tenant-scope.js";

/**
 * Membatalkan faktur pembelian PBF / langsung, mereversi stok batch, kas, & status PO terkait.
 */
export async function voidPurchaseInvoice(params: { tenantId?: string; userId?: string; invoiceId: string }) {
  const activeTenantId = requireTenantId(params.tenantId, "void faktur pembelian");
  const [invoice] = await db
    .select()
    .from(schema.purchaseInvoices)
    .where(and(eq(schema.purchaseInvoices.id, params.invoiceId), eq(schema.purchaseInvoices.tenantId, activeTenantId)))
    .limit(1);

  if (!invoice) return { success: false, error: "Faktur pembelian tidak ditemukan" };

  const resolvedVoidActorId = invoice.receivedBy || (await resolveActorUserIdForTenant(db, params.userId, activeTenantId));
  if (!resolvedVoidActorId) {
    return { success: false, error: "Identitas petugas pembatalan faktur tidak ditemukan" };
  }

  const [paymentCount] = await db
    .select({ count: sql<number>`COUNT(*)::int` })
    .from(schema.debtPayments)
    .where(eq(schema.debtPayments.purchaseInvoiceId, invoice.id));

  if (invoice.isCredit !== false && (Number(invoice.paidAmount) > 0 || Number(paymentCount?.count || 0) > 0)) {
    return {
      success: false,
      error: "Faktur yang sudah memiliki riwayat pembayaran tidak dapat dihapus langsung. Batalkan pembayaran terlebih dahulu."
    };
  }

  const now = new Date();
  let restoredPoStatus: string | null = null;
  let restoredPoNumber: string | null = null;
  let voidedProductIds: string[] = [];

  await db.transaction(async (tx) => {
    const items = await tx
      .select()
      .from(schema.purchaseInvoiceItems)
      .where(eq(schema.purchaseInvoiceItems.invoiceId, invoice.id));
    voidedProductIds = items.map((it) => it.productId);

    for (const item of items) {
      const qtyBase = Number(item.qtyBase || 0);
      if (qtyBase <= 0 || !item.batchId) continue;

      const [batchStock] = await tx
        .select()
        .from(schema.branchBatchStocks)
        .where(
          and(
            eq(schema.branchBatchStocks.branchId, invoice.branchId),
            eq(schema.branchBatchStocks.locationId, item.locationId),
            eq(schema.branchBatchStocks.productId, item.productId),
            eq(schema.branchBatchStocks.batchId, item.batchId)
          )
        )
        .limit(1);

      const availableBatch = Number(batchStock?.qtyBase || 0);
      if (!batchStock || availableBatch < qtyBase - 0.0001) {
        throw new Error(
          `Faktur ${invoice.invoiceNumber} tidak dapat dibatalkan karena sebagian stok batch dari faktur ini sudah berkurang atau terjual (tersedia ${availableBatch}, dibutuhkan ${qtyBase}).`
        );
      }
    }

    for (const item of items) {
      const qtyBase = Number(item.qtyBase || 0);
      if (item.batchId) {
        const [batchStock] = await tx
          .select()
          .from(schema.branchBatchStocks)
          .where(
            and(
              eq(schema.branchBatchStocks.branchId, invoice.branchId),
              eq(schema.branchBatchStocks.locationId, item.locationId),
              eq(schema.branchBatchStocks.productId, item.productId),
              eq(schema.branchBatchStocks.batchId, item.batchId)
            )
          )
          .limit(1);

        if (batchStock) {
          const newQty = Number(batchStock.qtyBase) - qtyBase;
          if (newQty <= 0.0001) {
            await tx.delete(schema.branchBatchStocks).where(eq(schema.branchBatchStocks.id, batchStock.id));
          } else {
            await tx
              .update(schema.branchBatchStocks)
              .set({ qtyBase: String(newQty), updatedAt: now })
              .where(eq(schema.branchBatchStocks.id, batchStock.id));
          }
        }
      }

      const [branchStock] = await tx
        .select()
        .from(schema.branchStocks)
        .where(and(eq(schema.branchStocks.locationId, item.locationId), eq(schema.branchStocks.productId, item.productId)))
        .limit(1);

      if (branchStock) {
        const newTotal = Math.max(0, Number(branchStock.totalQtyBase) - qtyBase);
        await tx
          .update(schema.branchStocks)
          .set({ totalQtyBase: String(newTotal), updatedAt: now })
          .where(eq(schema.branchStocks.id, branchStock.id));
      }

      const voidFactor = Math.max(1, Number(item.conversionFactor || 1));
      const voidCostPerBase = Number(item.buyPrice || 0) / voidFactor;

      await tx.insert(schema.stockLedger).values({
        id: crypto.randomUUID(),
        tenantId: invoice.tenantId,
        branchId: invoice.branchId,
        locationId: item.locationId,
        productId: item.productId,
        batchId: item.batchId,
        mutationType: "PURCHASE_VOID",
        quantityBase: String(-qtyBase),
        costPerUnit: String(voidCostPerBase),
        referenceId: invoice.id,
        notes: `Pembatalan / Void Faktur Pembelian ${invoice.invoiceNumber}`,
        createdBy: resolvedVoidActorId,
        createdAt: now
      });

      await tx.update(schema.products).set({ updatedAt: now }).where(eq(schema.products.id, item.productId));
    }

    let targetPoId = invoice.purchaseOrderId || null;
    if (!targetPoId) {
      const noteNeedle = `%[Faktur ${invoice.invoiceNumber}:%`;
      const [matchedPoItem] = await tx
        .select({ purchaseOrderId: schema.purchaseOrderItems.purchaseOrderId })
        .from(schema.purchaseOrderItems)
        .where(sql`${schema.purchaseOrderItems.notes} ILIKE ${noteNeedle}`)
        .limit(1);
      if (matchedPoItem) targetPoId = matchedPoItem.purchaseOrderId;
    }

    if (invoice.isCredit === false) {
      await reverseDirectPurchaseCashOnVoid(tx, invoice);
    }
    await tx.delete(schema.purchaseInvoiceItems).where(eq(schema.purchaseInvoiceItems.invoiceId, invoice.id));
    await tx.delete(schema.purchaseInvoices).where(eq(schema.purchaseInvoices.id, invoice.id));

    if (targetPoId) {
      const [poHeader] = await tx.select().from(schema.purchaseOrders).where(eq(schema.purchaseOrders.id, targetPoId)).limit(1);
      if (poHeader) {
        restoredPoNumber = poHeader.poNumber;
        const remainingInvoices = await tx
          .select({ id: schema.purchaseInvoices.id })
          .from(schema.purchaseInvoices)
          .where(eq(schema.purchaseInvoices.purchaseOrderId, targetPoId));

        const remainingQtyByProduct = new Map<string, number>();
        if (remainingInvoices.length > 0) {
          const remInvIds = remainingInvoices.map((r) => r.id);
          const remInvItems = await tx
            .select({ productId: schema.purchaseInvoiceItems.productId, qty: schema.purchaseInvoiceItems.qty })
            .from(schema.purchaseInvoiceItems)
            .where(sql`${schema.purchaseInvoiceItems.invoiceId} IN ${remInvIds}`);
          for (const rit of remInvItems) {
            remainingQtyByProduct.set(rit.productId, (remainingQtyByProduct.get(rit.productId) || 0) + Number(rit.qty || 0));
          }
        }

        const poItems = await tx
          .select()
          .from(schema.purchaseOrderItems)
          .where(eq(schema.purchaseOrderItems.purchaseOrderId, targetPoId))
          .orderBy(schema.purchaseOrderItems.lineNo);

        let allFulfilled = poItems.length > 0;
        let anyReceived = false;

        for (let idx = 0; idx < poItems.length; idx++) {
          const pit = poItems[idx];
          const ordered = Number(pit.qtyOrdered || 0);
          const availForProd = remainingQtyByProduct.get(pit.productId) || 0;
          const isLastRowForProd = !poItems.slice(idx + 1).some((x) => x.productId === pit.productId);
          const newReceived = isLastRowForProd ? availForProd : Math.min(ordered, availForProd);
          remainingQtyByProduct.set(pit.productId, Math.max(0, availForProd - newReceived));

          if (newReceived > 0) anyReceived = true;
          if (newReceived < ordered) allFulfilled = false;

          const cleanedNotes = (pit.notes || "")
            .split(" | ")
            .map((s) => s.trim())
            .filter((s) => s && !s.startsWith(`[Faktur ${invoice.invoiceNumber}:`))
            .join(" | ");

          await tx
            .update(schema.purchaseOrderItems)
            .set({ qtyReceived: String(newReceived), notes: cleanedNotes || null })
            .where(eq(schema.purchaseOrderItems.id, pit.id));
        }

        restoredPoStatus = allFulfilled ? "RECEIVED" : anyReceived ? "PARTIAL" : "ORDERED";
        await tx.update(schema.purchaseOrders).set({ status: restoredPoStatus }).where(eq(schema.purchaseOrders.id, targetPoId));
      }
    }
  });

  const poSuffix = restoredPoNumber ? ` dan status ${restoredPoNumber} dikembalikan ke ${restoredPoStatus}.` : ".";
  emitPosCatalogStockChange({ tenantId: invoice.tenantId, branchId: invoice.branchId, productIds: voidedProductIds, reason: "PURCHASE_VOID" });

  return {
    success: true,
    message: `Faktur Pembelian ${invoice.invoiceNumber} berhasil dibatalkan, stok ditarik kembali${poSuffix}`
  };
}
