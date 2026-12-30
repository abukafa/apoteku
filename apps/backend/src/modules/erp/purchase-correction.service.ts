import { db, schema } from "@apoteku/db";
import { and, eq, inArray } from "drizzle-orm";
import { applyStockInflowWithReconciliation } from "../inventory/reconciliation.service.js";

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const isUuid = (val?: string | null): val is string => Boolean(val && UUID_REGEX.test(val.trim()));
const roundQty = (val: number) => Math.round(val * 1000000) / 1000000;

export interface CorrectInvoiceItemSkuParams {
  tenantId: string;
  invoiceId: string;
  itemId: string;
  newProductId: string;
  newBatchNo?: string | null;
  newExpiredDate?: string | null;
  notes: string;
  operatorId?: string;
}

/**
 * Koreksi SKU / Batch / ED pada baris item Faktur Pembelian tanpa mengubah
 * qty, harga beli, subtotal, maupun grandTotal tagihan hutang PBF.
 * Menarik stok SKU lama dan memasukkan stok + auto-rekonsiliasi minus ke SKU baru secara atomik.
 */
export async function correctPurchaseInvoiceItemSku(params: CorrectInvoiceItemSkuParams) {
  const { tenantId, invoiceId, itemId, newProductId } = params;
  const notes = (params.notes || "").trim();

  if (!isUuid(tenantId) || !isUuid(invoiceId) || !isUuid(itemId) || !isUuid(newProductId)) {
    throw new Error("ID tenant, faktur, item faktur, dan produk tujuan harus valid.");
  }
  if (notes.length < 3) {
    throw new Error("Alasan koreksi SKU faktur wajib diisi (minimal 3 karakter).");
  }

  return await db.transaction(async (tx) => {
    const now = new Date();

    const [invoice] = await tx
      .select()
      .from(schema.purchaseInvoices)
      .where(
        and(
          eq(schema.purchaseInvoices.id, invoiceId),
          eq(schema.purchaseInvoices.tenantId, tenantId)
        )
      )
      .limit(1);
    if (!invoice) {
      throw new Error("Faktur pembelian tidak ditemukan atau bukan milik tenant aktif.");
    }

    const [item] = await tx
      .select()
      .from(schema.purchaseInvoiceItems)
      .where(
        and(
          eq(schema.purchaseInvoiceItems.id, itemId),
          eq(schema.purchaseInvoiceItems.invoiceId, invoiceId)
        )
      )
      .limit(1);
    if (!item) {
      throw new Error("Baris item faktur pembelian tidak ditemukan.");
    }
    if (Number(item.qtyBase || 0) <= 0) {
      throw new Error("Item faktur ber-qty 0 tidak dapat dikoreksi.");
    }

    const oldProductId = item.productId;
    const qtyBase = roundQty(Number(item.qtyBase || 0));
    const conversionFactor = Math.max(1, Number(item.conversionFactor || 1));
    const costPerBase = Number(item.buyPrice || 0) / conversionFactor;

    const [oldProduct] = await tx
      .select({
        id: schema.products.id,
        name: schema.products.name,
        sku: schema.products.sku,
        baseUnit: schema.products.baseUnit
      })
      .from(schema.products)
      .where(eq(schema.products.id, oldProductId))
      .limit(1);

    const [newProduct] = await tx
      .select({
        id: schema.products.id,
        name: schema.products.name,
        sku: schema.products.sku,
        baseUnit: schema.products.baseUnit,
        productType: schema.products.productType
      })
      .from(schema.products)
      .where(and(eq(schema.products.id, newProductId), eq(schema.products.tenantId, invoice.tenantId)))
      .limit(1);

    if (!newProduct) {
      throw new Error("Produk tujuan koreksi tidak ditemukan pada tenant apotek ini.");
    }
    if (newProduct.productType === "SERVICE" || newProduct.productType === "BUNDLE") {
      throw new Error("Produk tujuan harus berupa produk fisik reguler (bukan Jasa/Paket).");
    }

    const oldBatch = item.batchId
      ? (
          await tx
            .select()
            .from(schema.productBatches)
            .where(eq(schema.productBatches.id, item.batchId))
            .limit(1)
        )[0]
      : null;

    const oldBatchNo = oldBatch?.batchNo || "NON-BATCH";
    const oldExpiredDate = oldBatch?.expiredDate || null;
    const targetBatchNo =
      (params.newBatchNo !== undefined ? String(params.newBatchNo || "").trim().toUpperCase() : "") ||
      oldBatchNo;
    const rawExp =
      params.newExpiredDate !== undefined
        ? String(params.newExpiredDate || "").trim()
        : oldExpiredDate || "";
    const targetExpiredDate = /^\d{4}-\d{2}-\d{2}$/.test(rawExp) ? rawExp : oldExpiredDate;

    if (
      newProductId === oldProductId &&
      targetBatchNo === oldBatchNo &&
      (targetExpiredDate || null) === (oldExpiredDate || null)
    ) {
      throw new Error("Tidak ada perubahan Produk (SKU), Batch, maupun Tanggal Kedaluwarsa.");
    }

    let operatorUserId = isUuid(params.operatorId) ? params.operatorId : invoice.receivedBy;
    if (!isUuid(operatorUserId)) {
      const [u] = await tx
        .select({ id: schema.users.id })
        .from(schema.users)
        .where(eq(schema.users.tenantId, invoice.tenantId))
        .limit(1);
      operatorUserId = u?.id || invoice.tenantId;
    }

    // 1. Tarik stok dari SKU lama & jaga invarian 3 arah:
    // totalQtyBase === sum(batch.qtyBase) - unbatchedQtyBase
    let batchShortfall = qtyBase;
    if (item.batchId) {
      const [oldBatchStock] = await tx
        .select()
        .from(schema.branchBatchStocks)
        .where(
          and(
            eq(schema.branchBatchStocks.branchId, invoice.branchId),
            eq(schema.branchBatchStocks.locationId, item.locationId),
            eq(schema.branchBatchStocks.productId, oldProductId),
            eq(schema.branchBatchStocks.batchId, item.batchId)
          )
        )
        .limit(1);

      if (oldBatchStock) {
        const availBatch = Math.max(0, roundQty(Number(oldBatchStock.qtyBase || 0)));
        const deductFromBatch = Math.min(availBatch, qtyBase);
        batchShortfall = roundQty(qtyBase - deductFromBatch);
        const remainingBatch = roundQty(availBatch - deductFromBatch);

        if (remainingBatch <= 0.0001) {
          await tx
            .delete(schema.branchBatchStocks)
            .where(eq(schema.branchBatchStocks.id, oldBatchStock.id));
        } else {
          await tx
            .update(schema.branchBatchStocks)
            .set({ qtyBase: String(remainingBatch), updatedAt: now })
            .where(eq(schema.branchBatchStocks.id, oldBatchStock.id));
        }
      }
    }

    const [oldBranchStock] = await tx
      .select()
      .from(schema.branchStocks)
      .where(
        and(
          eq(schema.branchStocks.locationId, item.locationId),
          eq(schema.branchStocks.productId, oldProductId)
        )
      )
      .limit(1);

    if (oldBranchStock) {
      const nextTotal = roundQty(Number(oldBranchStock.totalQtyBase || 0) - qtyBase);
      const nextUnbatched = Math.max(
        0,
        roundQty(Number(oldBranchStock.unbatchedQtyBase || 0) + batchShortfall)
      );
      await tx
        .update(schema.branchStocks)
        .set({
          totalQtyBase: String(nextTotal),
          unbatchedQtyBase: String(nextUnbatched),
          updatedAt: now
        })
        .where(eq(schema.branchStocks.id, oldBranchStock.id));
    }

    await tx.insert(schema.stockLedger).values({
      id: crypto.randomUUID(),
      tenantId: invoice.tenantId,
      branchId: invoice.branchId,
      locationId: item.locationId,
      productId: oldProductId,
      batchId: item.batchId,
      mutationType: "PURCHASE_CORRECTION_OUT",
      quantityBase: String(-qtyBase),
      costPerUnit: String(costPerBase),
      referenceId: invoice.id,
      notes: `Koreksi SKU Faktur ${invoice.invoiceNumber}: pindah ke ${newProduct.name} [${newProduct.sku}] (${notes})`,
      createdBy: operatorUserId,
      createdAt: now
    });

    // 2. Pastikan product_batches tersedia pada SKU baru
    const [existingNewBatch] = await tx
      .select()
      .from(schema.productBatches)
      .where(
        and(
          eq(schema.productBatches.tenantId, invoice.tenantId),
          eq(schema.productBatches.productId, newProductId),
          eq(schema.productBatches.batchNo, targetBatchNo)
        )
      )
      .limit(1);

    let targetBatchId = existingNewBatch?.id;
    if (!targetBatchId) {
      targetBatchId = crypto.randomUUID();
      await tx.insert(schema.productBatches).values({
        id: targetBatchId,
        tenantId: invoice.tenantId,
        productId: newProductId,
        batchNo: targetBatchNo,
        expiredDate: targetExpiredDate
      });
    } else if (targetExpiredDate && existingNewBatch.expiredDate !== targetExpiredDate) {
      await tx
        .update(schema.productBatches)
        .set({ expiredDate: targetExpiredDate })
        .where(eq(schema.productBatches.id, targetBatchId));
    }

    // 3. Perbarui productId & batchId baris item faktur (tanpa ubah qty, buyPrice, atau grandTotal)
    await tx
      .update(schema.purchaseInvoiceItems)
      .set({
        productId: newProductId,
        batchId: targetBatchId
      })
      .where(eq(schema.purchaseInvoiceItems.id, item.id));

    // 4. Masukkan stok + auto-rekonsiliasi stok minus pada SKU baru
    const recon = await applyStockInflowWithReconciliation(tx, {
      tenantId: invoice.tenantId,
      branchId: invoice.branchId,
      locationId: item.locationId,
      productId: newProductId,
      inflowQtyBase: qtyBase,
      now
    });

    if (recon.netBatchAdd > 0 && targetBatchId) {
      const [existingNewBatchStock] = await tx
        .select()
        .from(schema.branchBatchStocks)
        .where(
          and(
            eq(schema.branchBatchStocks.branchId, invoice.branchId),
            eq(schema.branchBatchStocks.locationId, item.locationId),
            eq(schema.branchBatchStocks.productId, newProductId),
            eq(schema.branchBatchStocks.batchId, targetBatchId)
          )
        )
        .limit(1);

      if (existingNewBatchStock) {
        const nextBatchQty = roundQty(
          Number(existingNewBatchStock.qtyBase || 0) + recon.netBatchAdd
        );
        await tx
          .update(schema.branchBatchStocks)
          .set({
            qtyBase: String(nextBatchQty),
            buyPrice: costPerBase > 0 ? String(costPerBase) : existingNewBatchStock.buyPrice,
            updatedAt: now
          })
          .where(eq(schema.branchBatchStocks.id, existingNewBatchStock.id));
      } else {
        await tx.insert(schema.branchBatchStocks).values({
          id: crypto.randomUUID(),
          tenantId: invoice.tenantId,
          branchId: invoice.branchId,
          locationId: item.locationId,
          productId: newProductId,
          batchId: targetBatchId,
          qtyBase: String(recon.netBatchAdd),
          buyPrice: String(costPerBase),
          updatedAt: now
        });
      }
    }

    const reconNote =
      recon.reconciledOffset > 0
        ? ` [rekonsiliasi ${recon.reconciledOffset} ${newProduct.baseUnit} stok minus]`
        : "";

    await tx.insert(schema.stockLedger).values({
      id: crypto.randomUUID(),
      tenantId: invoice.tenantId,
      branchId: invoice.branchId,
      locationId: item.locationId,
      productId: newProductId,
      batchId: targetBatchId,
      mutationType: "PURCHASE_CORRECTION_IN",
      quantityBase: String(qtyBase),
      costPerUnit: String(costPerBase),
      referenceId: invoice.id,
      notes: `Koreksi SKU Faktur ${invoice.invoiceNumber}: masuk dari ${oldProduct?.name || oldProductId} [${oldProduct?.sku || "-"}] batch ${targetBatchNo}${reconNote} (${notes})`,
      createdBy: operatorUserId,
      createdAt: now
    });

    await tx
      .update(schema.products)
      .set({ updatedAt: now })
      .where(inArray(schema.products.id, Array.from(new Set([oldProductId, newProductId]))));

    return {
      tenantId: invoice.tenantId,
      branchId: invoice.branchId,
      invoiceId: invoice.id,
      invoiceNumber: invoice.invoiceNumber,
      itemId: item.id,
      oldProductId,
      oldProductName: oldProduct?.name || oldProductId,
      newProductId,
      newProductName: newProduct.name,
      batchNo: targetBatchNo,
      expiredDate: targetExpiredDate,
      qtyBase,
      reconciledOffset: recon.reconciledOffset
    };
  });
}
