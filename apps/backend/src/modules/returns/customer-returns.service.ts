import { db, schema } from "@apoteku/db";
import { and, eq, sql } from "drizzle-orm";
import { generateSalesReturnNumber } from "@apoteku/core";
import { applyStockInflowWithReconciliation } from "../inventory/reconciliation.service.js";
import { emitPosCatalogStockChange } from "../pos/pos-realtime.js";
import { assertBranchBelongsToTenant, requireTenantId } from "../auth/tenant-scope.js";
import {
  getDefaultReturnLocation,
  resolveReturnProductAndBatch,
  resolveReturnQtyBase,
  type CustomerReturnPayload
} from "./returns-helpers.service.js";

async function voidOriginalSaleItemAndRecalculate(params: {
  tenantId: string;
  originalTrx: string;
  validProductId: string | null;
  returnNumber: string;
  stockDisposition: "LAYAK_JUAL" | "KARANTINA";
  now: Date;
}) {
  const { tenantId, originalTrx, validProductId, returnNumber, stockDisposition, now } = params;
  const [saleTrx] = await db
    .select({
      id: schema.salesTransactions.id,
      invoiceNo: schema.salesTransactions.invoiceNo,
      taxPercent: schema.salesTransactions.taxPercent,
      discountPercent: schema.salesTransactions.discountPercent,
      discountAmount: schema.salesTransactions.discountAmount,
      tuslahAmount: schema.salesTransactions.tuslahAmount,
      embalaseAmount: schema.salesTransactions.embalaseAmount
    })
    .from(schema.salesTransactions)
    .where(
      and(
        eq(schema.salesTransactions.tenantId, tenantId),
        eq(schema.salesTransactions.invoiceNo, originalTrx)
      )
    )
    .limit(1);

  if (!saleTrx) return;

  const originalItems = await db
    .select({
      id: schema.salesTransactionItems.id,
      qty: schema.salesTransactionItems.qty,
      productId: schema.salesTransactionItems.productId
    })
    .from(schema.salesTransactionItems)
    .where(
      and(
        eq(schema.salesTransactionItems.transactionId, saleTrx.id),
        eq(schema.salesTransactionItems.isVoided, false),
        validProductId ? eq(schema.salesTransactionItems.productId, validProductId) : sql`true`
      )
    );

  if (originalItems.length === 0) return;

  const targetItem = originalItems[0];
  await db
    .update(schema.salesTransactionItems)
    .set({
      isVoided: true,
      originalQty: targetItem.qty,
      qty: "0",
      qtyBase: "0",
      subtotal: "0",
      voidReason: `[RETUR] Diretur via Nota ${returnNumber} (${stockDisposition})`
    })
    .where(eq(schema.salesTransactionItems.id, targetItem.id));

  const allItems = await db
    .select({
      subtotal: schema.salesTransactionItems.subtotal,
      isVoided: schema.salesTransactionItems.isVoided,
      qty: schema.salesTransactionItems.qty
    })
    .from(schema.salesTransactionItems)
    .where(eq(schema.salesTransactionItems.transactionId, saleTrx.id));

  const activeItems = allItems.filter(
    (it) => !it.isVoided && Number(it.qty) > 0 && Number(it.subtotal) > 0
  );
  const newSubtotal = activeItems.reduce((acc, it) => acc + Number(it.subtotal || 0), 0);

  if (newSubtotal <= 0) {
    await db
      .update(schema.salesTransactions)
      .set({
        status: "VOID",
        subtotal: "0",
        discountPercent: "0",
        discountAmount: "0",
        taxAmount: "0",
        tuslahAmount: "0",
        embalaseAmount: "0",
        grandTotal: "0",
        paidAmount: "0",
        changeAmount: "0",
        voidReason: `[RETUR] Seluruh item telah diretur via Nota ${returnNumber}`,
        voidedAt: now,
        syncedAt: now
      })
      .where(eq(schema.salesTransactions.id, saleTrx.id));
    return;
  }

  const taxRate = Number(saleTrx.taxPercent || 0);
  const discPercent = Number(saleTrx.discountPercent || 0);
  let newDiscount = 0;
  if (discPercent > 0) {
    newDiscount = Math.round((newSubtotal * discPercent) / 100);
  } else if (Number(saleTrx.discountAmount || 0) > 0) {
    newDiscount = Math.min(Number(saleTrx.discountAmount), newSubtotal);
  }

  const taxable = Math.max(0, newSubtotal - newDiscount);
  const newTax = taxRate > 0 ? Math.round((taxable * taxRate) / 100) : 0;
  const tuslah = Number(saleTrx.tuslahAmount || 0);
  const embalase = Number(saleTrx.embalaseAmount || 0);
  const newGrandTotal = Math.round((taxable + newTax + tuslah + embalase) / 100) * 100;

  await db
    .update(schema.salesTransactions)
    .set({
      subtotal: String(newSubtotal),
      discountAmount: String(newDiscount),
      taxAmount: String(newTax),
      grandTotal: String(newGrandTotal),
      paidAmount: String(newGrandTotal),
      changeAmount: "0",
      syncedAt: now
    })
    .where(eq(schema.salesTransactions.id, saleTrx.id));
}

/**
 * Mencatat retur penjualan pelanggan (Layak Jual / Karantina, Refund Tunai / Tukar Barang).
 */
export async function recordCustomerReturn(payload: CustomerReturnPayload) {
  const tenantId = requireTenantId(payload.tenantId, "retur");
  const branch = await assertBranchBelongsToTenant(db, payload.branchId, tenantId);
  const now = new Date();
  const returnNumber = generateSalesReturnNumber(undefined, now);
  const returnId = crypto.randomUUID();

  const [activeShift] = await db
    .select({
      id: schema.cashierShifts.id,
      shiftNumber: schema.cashierShifts.shiftNumber
    })
    .from(schema.cashierShifts)
    .where(
      and(
        eq(schema.cashierShifts.branchId, payload.branchId),
        eq(schema.cashierShifts.isOpen, true)
      )
    )
    .limit(1);

  const { validProductId, validBatchId } = await resolveReturnProductAndBatch(
    tenantId,
    payload.productId,
    payload.productName,
    payload.batchNo
  );

  const locationId = await getDefaultReturnLocation(payload.branchId);
  const { qtyBase } = await resolveReturnQtyBase(validProductId, payload.unit, payload.qty);

  // Update inventory berdasarkan disposisi stok
  if (payload.stockDisposition === "LAYAK_JUAL" && validProductId && locationId) {
    const recon = await applyStockInflowWithReconciliation(db, {
      tenantId,
      branchId: payload.branchId,
      locationId,
      productId: validProductId,
      inflowQtyBase: qtyBase,
      now
    });

    const reconNote =
      recon.reconciledOffset > 0
        ? ` [auto-rekonsiliasi ${recon.reconciledOffset} satuan stok minus]`
        : "";

    await db.insert(schema.stockLedger).values({
      id: crypto.randomUUID(),
      tenantId,
      branchId: payload.branchId,
      productId: validProductId,
      batchId: validBatchId || undefined,
      locationId,
      mutationType: "ADJUSTMENT",
      quantityBase: String(qtyBase),
      costPerUnit: "0",
      referenceId: returnId,
      notes: `Retur Penjualan Pasien (${returnNumber}): ${payload.qty} ${payload.unit || "Satuan"} (${qtyBase} satuan dasar) - ${payload.reason || "Kondisi Layak Jual"}${reconNote}`,
      createdBy: crypto.randomUUID(),
      createdAt: now
    });

    if (validBatchId && recon.netBatchAdd > 0) {
      await db
        .update(schema.branchBatchStocks)
        .set({
          qtyBase: sql`${schema.branchBatchStocks.qtyBase} + ${recon.netBatchAdd}`,
          updatedAt: now
        })
        .where(
          and(
            eq(schema.branchBatchStocks.branchId, payload.branchId),
            eq(schema.branchBatchStocks.productId, validProductId),
            eq(schema.branchBatchStocks.batchId, validBatchId),
            eq(schema.branchBatchStocks.locationId, locationId)
          )
        );
    }
  } else if (payload.stockDisposition === "KARANTINA" && validProductId && locationId) {
    await db.insert(schema.stockLedger).values({
      id: crypto.randomUUID(),
      tenantId,
      branchId: payload.branchId,
      productId: validProductId,
      batchId: validBatchId || undefined,
      locationId,
      mutationType: "ADJUSTMENT",
      quantityBase: "0",
      costPerUnit: "0",
      referenceId: returnId,
      notes: `Retur Penjualan Pasien (${returnNumber}): ${payload.qty} ${payload.unit || "Satuan"} - Dipisahkan ke Rak Karantina (Stok Jual +0)`,
      createdBy: crypto.randomUUID(),
      createdAt: now
    });
  }

  // Update Finance Cash Mutation & penggantian barang
  if (payload.compensationType === "REFUND_TUNAI" && payload.refundAmount > 0) {
    await db.insert(schema.cashMutations).values({
      id: crypto.randomUUID(),
      tenantId,
      branchId: payload.branchId,
      type: "OUT",
      category: "RETUR_PENJUALAN",
      account: "KAS_LACI",
      refNumber: returnNumber,
      amount: String(payload.refundAmount),
      description: `Refund tunai retur penjualan (${returnNumber}) struk ${payload.originalTrx || "PJ-UMUM"}: ${payload.reason || "Pengembalian barang"}`,
      operator: payload.cashier || "Kasir",
      transactionDate: now,
      createdAt: now
    });
  } else if (payload.compensationType === "TUKAR_BARANG") {
    if (Array.isArray(payload.replacementItems) && payload.replacementItems.length > 0 && locationId) {
      for (const item of payload.replacementItems) {
        if (!item.productId) continue;
        const { qtyBase: itemQtyBase } = await resolveReturnQtyBase(
          item.productId,
          item.unit,
          Number(item.qty || 1)
        );

        await db.insert(schema.stockLedger).values({
          id: crypto.randomUUID(),
          tenantId,
          branchId: payload.branchId,
          productId: item.productId,
          locationId,
          mutationType: "SALE",
          quantityBase: String(-itemQtyBase),
          costPerUnit: String(item.unitPrice || 0),
          referenceId: returnId,
          notes: `Barang Pengganti Retur (${returnNumber}): ${item.qty} ${item.unit} (${item.productName})`,
          createdBy: crypto.randomUUID(),
          createdAt: now
        });

        await db
          .update(schema.branchStocks)
          .set({
            totalQtyBase: sql`GREATEST(0, ${schema.branchStocks.totalQtyBase} - ${itemQtyBase})`,
            updatedAt: now
          })
          .where(
            and(
              eq(schema.branchStocks.branchId, payload.branchId),
              eq(schema.branchStocks.productId, item.productId),
              eq(schema.branchStocks.locationId, locationId)
            )
          );
      }
    }

    if (payload.additionalPaid && payload.additionalPaid > 0) {
      await db.insert(schema.cashMutations).values({
        id: crypto.randomUUID(),
        tenantId,
        branchId: payload.branchId,
        type: "IN",
        category: "PENJUALAN",
        account: "KAS_LACI",
        refNumber: returnNumber,
        amount: String(payload.additionalPaid),
        description: `Tambahan bayar tukar barang retur (${returnNumber}): ${payload.reason || "Tukar Barang"}`,
        operator: payload.cashier || "Kasir",
        transactionDate: now,
        createdAt: now
      });
    }
  }

  if (payload.originalTrx && payload.originalTrx !== "RETUR-MANUAL" && payload.originalTrx !== "PJ-UMUM") {
    await voidOriginalSaleItemAndRecalculate({
      tenantId,
      originalTrx: payload.originalTrx,
      validProductId,
      returnNumber,
      stockDisposition: payload.stockDisposition,
      now
    });
  }

  // Terbitkan Transaksi Penjualan Baru Resmi untuk Barang Pengganti jika TUKAR_BARANG
  let newSaleInvoiceNo: string | null = null;
  let newSaleTransactionId: string | null = null;

  if (payload.compensationType === "TUKAR_BARANG" && Array.isArray(payload.replacementItems) && payload.replacementItems.length > 0) {
    const ymd = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, "0")}${String(now.getDate()).padStart(2, "0")}`;
    const rnd = Math.floor(1000 + Math.random() * 9000);
    newSaleInvoiceNo = `INV/${ymd}/${rnd}`;
    newSaleTransactionId = crypto.randomUUID();

    const totalSubtotal = payload.replacementItems.reduce(
      (acc, it) => acc + Number(it.subtotal || Number(it.qty || 1) * Number(it.unitPrice || 0)),
      0
    );

    await db.insert(schema.salesTransactions).values({
      id: newSaleTransactionId,
      tenantId,
      branchId: payload.branchId,
      cashierShiftId: activeShift?.id || null,
      invoiceNo: newSaleInvoiceNo,
      customerType: "UMUM",
      patientName: payload.customerName || "Pelanggan Umum",
      paymentMethod: payload.paymentMethod || "CASH",
      subtotal: String(totalSubtotal),
      discountPercent: "0",
      discountAmount: "0",
      taxPercent: "0",
      taxAmount: "0",
      tuslahAmount: "0",
      embalaseAmount: "0",
      grandTotal: String(totalSubtotal),
      paidAmount: String(totalSubtotal),
      changeAmount: "0",
      status: "COMPLETED",
      notes: `[TUKAR BARANG RETUR] Pengganti retur ${returnNumber} (Struk Asal: ${payload.originalTrx || "-"}). Kredit Retur: Rp ${Number(payload.refundAmount).toLocaleString("id-ID")}${payload.additionalPaid ? `, Tambahan Bayar: Rp ${Number(payload.additionalPaid).toLocaleString("id-ID")}` : ""}.`,
      createdAt: now,
      syncedAt: now
    });

    for (let idx = 0; idx < payload.replacementItems.length; idx++) {
      const repItem = payload.replacementItems[idx];
      if (!repItem.productId) continue;

      const itemQty = Number(repItem.qty || 1);
      const { conversionFactor: factor, qtyBase: itemQtyBase } = await resolveReturnQtyBase(
        repItem.productId,
        repItem.unit,
        itemQty
      );
      const itemPrice = Number(repItem.unitPrice || 0);
      const itemSubtotal = Number(repItem.subtotal || itemQty * itemPrice);

      await db.insert(schema.salesTransactionItems).values({
        id: crypto.randomUUID(),
        transactionId: newSaleTransactionId,
        productId: repItem.productId,
        lineNo: idx + 1,
        locationId: locationId || null,
        unitName: repItem.unit || "PCS",
        conversionFactor: String(factor),
        qty: String(itemQty),
        qtyBase: String(itemQtyBase),
        unitPrice: String(itemPrice),
        discountPercent: "0",
        discountAmount: "0",
        subtotal: String(itemSubtotal),
        isVoided: false,
        originalQty: String(itemQty),
        voidReason: null
      });
    }
  }

  let finalReason = payload.reason || "Retur transaksi konsumen";
  if (payload.compensationType === "TUKAR_BARANG" && Array.isArray(payload.replacementItems) && payload.replacementItems.length > 0) {
    const replSummary = payload.replacementItems.map((i) => `${i.productName} (${i.qty} ${i.unit})`).join(", ");
    const extraPay =
      payload.additionalPaid && payload.additionalPaid > 0
        ? `Tambahan Bayar: Rp ${Number(payload.additionalPaid).toLocaleString("id-ID")} (${payload.paymentMethod || "CASH"})`
        : "Tukar Impas (Rp 0)";
    finalReason = `[Tukar Pengganti: ${replSummary} | ${extraPay}] ${finalReason}`;
  }

  await db.insert(schema.customerReturns).values({
    id: returnId,
    tenantId,
    branchId: payload.branchId,
    returnNumber,
    originalTrx: payload.originalTrx || "PJ-UMUM",
    customerName: payload.customerName,
    productId: validProductId || undefined,
    productName: payload.productName,
    batchNo: payload.batchNo || "BATCH-REG",
    qty: String(payload.qty),
    unit: payload.unit || "STRIP",
    refundAmount: String(payload.refundAmount),
    stockDisposition: payload.stockDisposition,
    compensationType: payload.compensationType,
    reason: finalReason,
    status: "APPROVED",
    cashier: payload.cashier || "apt. Hafidz Nurul",
    cashierShiftId: activeShift?.id || null,
    createdAt: now
  });

  const record = {
    id: returnId,
    returnNumber,
    branchId: payload.branchId,
    branchName: branch?.name || "Apotek Cabang",
    originalTrx: payload.originalTrx || "PJ-UMUM",
    newSaleInvoiceNo,
    newSaleTransactionId,
    customerName: payload.customerName,
    date: now.toISOString().replace("T", " ").substring(0, 16),
    productName: payload.productName,
    batchNo: payload.batchNo || "BATCH-REG",
    qty: Number(payload.qty),
    unit: payload.unit || "STRIP",
    refundAmount: Number(payload.refundAmount),
    stockDisposition: payload.stockDisposition,
    compensationType: payload.compensationType,
    reason: payload.reason || "Retur transaksi konsumen",
    status: "APPROVED" as const,
    cashier: payload.cashier || "apt. Hafidz Nurul",
    shiftNumber: activeShift?.shiftNumber || null
  };

  const affectedProductIds = [
    ...(validProductId ? [validProductId] : []),
    ...(payload.replacementItems || []).map((it) => it.productId).filter(Boolean)
  ];
  if (affectedProductIds.length > 0) {
    emitPosCatalogStockChange({
      tenantId,
      branchId: payload.branchId,
      productIds: affectedProductIds,
      reason: "CUSTOMER_RETURN"
    });
  }

  return {
    success: true,
    message: `Retur penjualan ${returnNumber} berhasil disimpan. ${
      payload.stockDisposition === "LAYAK_JUAL"
        ? "Stok obat telah dikembalikan ke persediaan cabang."
        : "Stok dipisahkan di karantina."
    }${
      payload.compensationType === "REFUND_TUNAI"
        ? ` Kas laci berkurang ${payload.refundAmount.toLocaleString("id-ID")}${
            activeShift ? ` (Tercatat pada Shift #${activeShift.shiftNumber})` : " (Peringatan: Tidak ada shift kasir aktif)"
          }.`
        : ""
    }${
      newSaleInvoiceNo ? ` Struk transaksi penjualan baru (${newSaleInvoiceNo}) telah resmi diterbitkan.` : ""
    }`,
    data: record
  };
}

/**
 * Menyetujui dokumen retur pelanggan berdasarkan ID.
 */
export async function approveCustomerReturnDoc(id: string, tenantIdCandidate?: string) {
  const tenantId = requireTenantId(tenantIdCandidate, "retur");
  const [existing] = await db
    .select()
    .from(schema.customerReturns)
    .where(and(eq(schema.customerReturns.id, id), eq(schema.customerReturns.tenantId, tenantId)))
    .limit(1);

  if (!existing) {
    throw new Error(`Data retur dengan ID ${id} tidak ditemukan`);
  }

  const [updated] = await db
    .update(schema.customerReturns)
    .set({ status: "APPROVED" })
    .where(and(eq(schema.customerReturns.id, id), eq(schema.customerReturns.tenantId, tenantId)))
    .returning();

  return {
    success: true,
    message: `Retur penjualan ${updated.returnNumber} berhasil disetujui`,
    data: updated
  };
}
