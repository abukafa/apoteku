import { db, schema } from "@apoteku/db";
import { eq, and, desc, sql } from "drizzle-orm";
import { generateSalesReturnNumber, generatePurchaseReturnNumber } from "@apoteku/core";
import { applyStockInflowWithReconciliation } from "../inventory/reconciliation.service.js";
import { emitPosCatalogStockChange } from "../pos/pos-realtime.js";

export interface ReplacementItem {
  productId: string;
  productName: string;
  batchNo?: string;
  qty: number;
  unit: string;
  unitPrice: number;
  subtotal: number;
}

export interface CustomerReturnPayload {
  tenantId?: string;
  branchId: string;
  customerName: string;
  originalTrx?: string;
  productId?: string;
  productName: string;
  batchNo?: string;
  qty: number;
  unit?: string;
  refundAmount: number;
  stockDisposition: "LAYAK_JUAL" | "KARANTINA";
  compensationType: "REFUND_TUNAI" | "TUKAR_BARANG";
  reason?: string;
  cashier?: string;
  replacementItems?: ReplacementItem[];
  additionalPaid?: number;
  paymentMethod?: string;
}

export interface SupplierReturnPayload {
  tenantId?: string;
  branchId: string;
  supplierName: string;
  invoiceRef?: string;
  productId?: string;
  productName: string;
  batchNo?: string;
  qty: number;
  unit?: string;
  totalValue: number;
  settlementType: "NOTA_KREDIT" | "TUKAR_BATCH";
  reason?: string;
  pic?: string;
}

class ReturnsService {
  private async getTenantId(candidate?: string): Promise<string> {
    if (candidate) return candidate;
    const [t] = await db.select({ id: schema.tenants.id }).from(schema.tenants).limit(1);
    if (!t) throw new Error("No active tenant found in database");
    return t.id;
  }

  private async getDefaultLocation(branchId: string): Promise<string | null> {
    const [loc] = await db
      .select({ id: schema.inventoryLocations.id })
      .from(schema.inventoryLocations)
      .where(
        and(
          eq(schema.inventoryLocations.branchId, branchId),
          eq(schema.inventoryLocations.isDefault, true)
        )
      )
      .limit(1);
    if (loc) return loc.id;

    // Fallback to any location for that branch
    const [anyLoc] = await db
      .select({ id: schema.inventoryLocations.id })
      .from(schema.inventoryLocations)
      .where(eq(schema.inventoryLocations.branchId, branchId))
      .limit(1);
    return anyLoc ? anyLoc.id : null;
  }

  async recordCustomerReturn(payload: CustomerReturnPayload) {
    const tenantId = await this.getTenantId(payload.tenantId);
    const now = new Date();
    const returnNumber = generateSalesReturnNumber(undefined, now);
    const returnId = crypto.randomUUID();

    // 1. Fetch branch info
    const [branch] = await db
      .select({ name: schema.branches.name })
      .from(schema.branches)
      .where(eq(schema.branches.id, payload.branchId))
      .limit(1);

    // 2. Check active cashier shift for this branch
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

    // 3. Resolve product ID & Batch ID
    const isUuid = (val?: string) =>
      Boolean(val && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(val));

    let validProductId: string | null = null;
    if (isUuid(payload.productId)) {
      const [p] = await db
        .select({ id: schema.products.id })
        .from(schema.products)
        .where(eq(schema.products.id, payload.productId!))
        .limit(1);
      if (p) validProductId = p.id;
    }
    if (!validProductId && payload.productName) {
      const [p] = await db
        .select({ id: schema.products.id })
        .from(schema.products)
        .where(sql`${schema.products.name} ILIKE ${payload.productName}`)
        .limit(1);
      if (p) validProductId = p.id;
    }

    let validBatchId: string | null = null;
    if (validProductId && payload.batchNo) {
      const [b] = await db
        .select({ id: schema.productBatches.id })
        .from(schema.productBatches)
        .where(
          and(
            eq(schema.productBatches.productId, validProductId),
            eq(schema.productBatches.batchNo, payload.batchNo)
          )
        )
        .limit(1);
      if (b) validBatchId = b.id;
    }

    const locationId = await this.getDefaultLocation(payload.branchId);

    // Hitung konversi ke satuan dasar produk
    let conversionFactor = 1;
    if (validProductId && payload.unit) {
      const [unitRow] = await db
        .select({ conversionFactor: schema.productUnits.conversionFactor })
        .from(schema.productUnits)
        .where(
          and(
            eq(schema.productUnits.productId, validProductId),
            sql`LOWER(${schema.productUnits.unitName}) = LOWER(${payload.unit})`
          )
        )
        .limit(1);

      if (unitRow && unitRow.conversionFactor) {
        conversionFactor = Math.max(1, Number(unitRow.conversionFactor));
      }
    }
    const qtyBase = Math.round(Number(payload.qty) * conversionFactor * 1000000) / 1000000;

    // 4. Update Inventory: if LAYAK_JUAL, restore stock via stock_ledger & branch_stocks (+ auto-rekonsiliasi stok minus)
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

      // Update batch stock if batch is mapped (hanya tambah sisa fisik setelah offset defisit)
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
      // Audit trail BPOM: Catat penerimaan retur karantina di buku besar tanpa menambah stok jual aktif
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

    // 5. Update Finance Cash Mutation if REFUND_TUNAI or TUKAR_BARANG with additionalPaid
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
      // Deduct stock for replacement items
      if (Array.isArray(payload.replacementItems) && payload.replacementItems.length > 0 && locationId) {
        for (const item of payload.replacementItems) {
          if (!item.productId) continue;
          let factor = 1;
          if (item.unit) {
            const [uRow] = await db
              .select({ conversionFactor: schema.productUnits.conversionFactor })
              .from(schema.productUnits)
              .where(
                and(
                  eq(schema.productUnits.productId, item.productId),
                  sql`LOWER(${schema.productUnits.unitName}) = LOWER(${item.unit})`
                )
              )
              .limit(1);
            if (uRow?.conversionFactor) factor = Math.max(1, Number(uRow.conversionFactor));
          }
          const itemQtyBase = Math.round(Number(item.qty || 1) * factor * 1000000) / 1000000;

          // Record stock ledger (pengeluaran barang pengganti)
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

          // Decrement branch_stocks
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

      // If additional payment received from customer (Y > X)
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

    // 5a. Void / Nolkan baris item pada struk transaksi asal jika nomor invoice disertakan
    let originalSaleId: string | null = null;
    if (payload.originalTrx && payload.originalTrx !== "RETUR-MANUAL" && payload.originalTrx !== "PJ-UMUM") {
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
            eq(schema.salesTransactions.invoiceNo, payload.originalTrx)
          )
        )
        .limit(1);

      if (saleTrx) {
        originalSaleId = saleTrx.id;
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

        if (originalItems.length > 0) {
          const targetItem = originalItems[0];
          await db
            .update(schema.salesTransactionItems)
            .set({
              isVoided: true,
              originalQty: targetItem.qty,
              qty: "0",
              qtyBase: "0",
              subtotal: "0",
              voidReason: `[RETUR] Diretur via Nota ${returnNumber} (${payload.stockDisposition})`
            })
            .where(eq(schema.salesTransactionItems.id, targetItem.id));

          // Hitung ulang dan perbarui total struk transaksi penjualan asal di database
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
            // Semua item telah diretur / dinolkan -> Transaksi asal menjadi VOID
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
          } else {
            // Masih ada item aktif yang tersisa -> Hitung ulang subtotal, pajak, diskon & grand total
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
            const rawTotal = taxable + newTax + tuslah + embalase;
            const newGrandTotal = Math.round(rawTotal / 100) * 100;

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
        }
      }
    }

    // 5b. Terbitkan Transaksi Penjualan Baru Resmi untuk Barang Pengganti jika TUKAR_BARANG
    let newSaleInvoiceNo: string | null = null;
    let newSaleTransactionId: string | null = null;

    if (payload.compensationType === "TUKAR_BARANG" && Array.isArray(payload.replacementItems) && payload.replacementItems.length > 0) {
      const d = now;
      const ymd = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, "0")}${String(d.getDate()).padStart(2, "0")}`;
      const rnd = Math.floor(1000 + Math.random() * 9000);
      newSaleInvoiceNo = `INV/${ymd}/${rnd}`;
      newSaleTransactionId = crypto.randomUUID();

      const totalSubtotal = payload.replacementItems.reduce(
        (acc, it) => acc + Number(it.subtotal || (Number(it.qty || 1) * Number(it.unitPrice || 0))),
        0
      );

      // Simpan transaksi penjualan baru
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

      // Simpan baris-baris item pengganti ke sales_transaction_items
      for (let idx = 0; idx < payload.replacementItems.length; idx++) {
        const repItem = payload.replacementItems[idx];
        if (!repItem.productId) continue;

        let factor = 1;
        if (repItem.unit) {
          const [uRow] = await db
            .select({ conversionFactor: schema.productUnits.conversionFactor })
            .from(schema.productUnits)
            .where(
              and(
                eq(schema.productUnits.productId, repItem.productId),
                sql`LOWER(${schema.productUnits.unitName}) = LOWER(${repItem.unit})`
              )
            )
            .limit(1);
          if (uRow?.conversionFactor) factor = Math.max(1, Number(uRow.conversionFactor));
        }

        const itemQty = Number(repItem.qty || 1);
        const itemQtyBase = Math.round(itemQty * factor * 1000000) / 1000000;
        const itemPrice = Number(repItem.unitPrice || 0);
        const itemSubtotal = Number(repItem.subtotal || (itemQty * itemPrice));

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

    // Construct detailed summary reason if TUKAR_BARANG
    let finalReason = payload.reason || "Retur transaksi konsumen";
    if (payload.compensationType === "TUKAR_BARANG" && Array.isArray(payload.replacementItems) && payload.replacementItems.length > 0) {
      const replSummary = payload.replacementItems.map((i) => `${i.productName} (${i.qty} ${i.unit})`).join(", ");
      const extraPay = payload.additionalPaid && payload.additionalPaid > 0
        ? `Tambahan Bayar: Rp ${Number(payload.additionalPaid).toLocaleString("id-ID")} (${payload.paymentMethod || "CASH"})`
        : "Tukar Impas (Rp 0)";
      finalReason = `[Tukar Pengganti: ${replSummary} | ${extraPay}] ${finalReason}`;
    }

    // 6. Save persistent record in database customer_returns table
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
      ...((payload.replacementItems || []).map((it) => it.productId).filter(Boolean))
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

  async recordSupplierReturn(payload: SupplierReturnPayload) {
    const tenantId = await this.getTenantId(payload.tenantId);
    const now = new Date();
    const returnNumber = generatePurchaseReturnNumber(undefined, now);
    const returnId = crypto.randomUUID();

    const [branch] = await db
      .select({ name: schema.branches.name })
      .from(schema.branches)
      .where(eq(schema.branches.id, payload.branchId))
      .limit(1);

    const isUuid = (val?: string) =>
      Boolean(val && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(val));

    let validProductId: string | null = null;
    if (isUuid(payload.productId)) {
      const [p] = await db
        .select({ id: schema.products.id })
        .from(schema.products)
        .where(eq(schema.products.id, payload.productId!))
        .limit(1);
      if (p) validProductId = p.id;
    }
    if (!validProductId && payload.productName) {
      const [p] = await db
        .select({ id: schema.products.id })
        .from(schema.products)
        .where(sql`${schema.products.name} ILIKE ${payload.productName}`)
        .limit(1);
      if (p) validProductId = p.id;
    }

    let validBatchId: string | null = null;
    if (validProductId && payload.batchNo) {
      const [b] = await db
        .select({ id: schema.productBatches.id })
        .from(schema.productBatches)
        .where(
          and(
            eq(schema.productBatches.productId, validProductId),
            eq(schema.productBatches.batchNo, payload.batchNo)
          )
        )
        .limit(1);
      if (b) validBatchId = b.id;
    }

    const locationId = await this.getDefaultLocation(payload.branchId);

    // Hitung konversi ke satuan dasar produk
    let conversionFactor = 1;
    if (validProductId && payload.unit) {
      const [unitRow] = await db
        .select({ conversionFactor: schema.productUnits.conversionFactor })
        .from(schema.productUnits)
        .where(
          and(
            eq(schema.productUnits.productId, validProductId),
            sql`LOWER(${schema.productUnits.unitName}) = LOWER(${payload.unit})`
          )
        )
        .limit(1);

      if (unitRow && unitRow.conversionFactor) {
        conversionFactor = Math.max(1, Number(unitRow.conversionFactor));
      }
    }
    const qtyBase = Math.round(Number(payload.qty) * conversionFactor * 1000000) / 1000000;

    // Deduct stock via stock_ledger & branch_stocks for supplier return
    if (validProductId && locationId) {
      await db.insert(schema.stockLedger).values({
        id: crypto.randomUUID(),
        tenantId,
        branchId: payload.branchId,
        productId: validProductId,
        batchId: validBatchId || undefined,
        locationId,
        mutationType: "ADJUSTMENT",
        quantityBase: String(-Math.abs(qtyBase)),
        costPerUnit: "0",
        referenceId: returnId,
        notes: `Retur Pembelian ke PBF (${returnNumber}): ${payload.qty} ${payload.unit || "Satuan"} (${qtyBase} satuan dasar) - ${payload.reason || "Klaim Retur Obat Rusak/ED"}`,
        createdBy: crypto.randomUUID(),
        createdAt: now
      });

      // Deduct from branch_stocks
      await db
        .update(schema.branchStocks)
        .set({
          totalQtyBase: sql`GREATEST(0, ${schema.branchStocks.totalQtyBase} - ${qtyBase})`,
          updatedAt: now
        })
        .where(
          and(
            eq(schema.branchStocks.branchId, payload.branchId),
            eq(schema.branchStocks.productId, validProductId),
            eq(schema.branchStocks.locationId, locationId)
          )
        );

      if (validBatchId) {
        await db
          .update(schema.branchBatchStocks)
          .set({
            qtyBase: sql`GREATEST(0, ${schema.branchBatchStocks.qtyBase} - ${qtyBase})`,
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
    }

    // Persist supplier return in database
    await db.insert(schema.supplierReturns).values({
      id: returnId,
      tenantId,
      branchId: payload.branchId,
      returnNumber,
      invoiceRef: payload.invoiceRef || "FP-PBF",
      supplierName: payload.supplierName,
      productId: validProductId || undefined,
      productName: payload.productName,
      batchNo: payload.batchNo || "BATCH-REG",
      qty: String(payload.qty),
      unit: payload.unit || "BOX",
      totalValue: String(payload.totalValue),
      settlementType: payload.settlementType,
      reason: payload.reason || "Klaim retur barang ke PBF",
      status: "SENT_TO_SUPPLIER",
      pic: payload.pic || "apt. Hafidz Nurul",
      createdAt: now
    });

    const record = {
      id: returnId,
      returnNumber,
      branchId: payload.branchId,
      branchName: branch?.name || "Apotek Cabang",
      invoiceRef: payload.invoiceRef || "FP-PBF",
      supplierName: payload.supplierName,
      date: now.toISOString().replace("T", " ").substring(0, 16),
      productName: payload.productName,
      batchNo: payload.batchNo || "BATCH-REG",
      qty: Number(payload.qty),
      unit: payload.unit || "BOX",
      totalValue: Number(payload.totalValue),
      settlementType: payload.settlementType,
      reason: payload.reason || "Klaim retur barang ke PBF",
      status: "SENT_TO_SUPPLIER" as const,
      pic: payload.pic || "apt. Hafidz Nurul"
    };

    if (validProductId) {
      emitPosCatalogStockChange({
        tenantId,
        branchId: payload.branchId,
        productIds: [validProductId],
        reason: "SUPPLIER_RETURN"
      });
    }

    return {
      success: true,
      message: `Retur pembelian ${returnNumber} berhasil diajukan ke ${payload.supplierName}. Stok fisik telah dipotong dari persediaan cabang (STOCK_OUT).`,
      data: record
    };
  }

  async getCustomerReturns(branchId?: string, limit = 100) {
    const conditions = [];
    if (branchId && branchId !== "ALL") {
      conditions.push(eq(schema.customerReturns.branchId, branchId));
    }

    const rows = await db
      .select({
        id: schema.customerReturns.id,
        returnNumber: schema.customerReturns.returnNumber,
        branchId: schema.customerReturns.branchId,
        branchName: schema.branches.name,
        originalTrx: schema.customerReturns.originalTrx,
        customerName: schema.customerReturns.customerName,
        productId: schema.customerReturns.productId,
        productName: schema.customerReturns.productName,
        batchNo: schema.customerReturns.batchNo,
        qty: schema.customerReturns.qty,
        unit: schema.customerReturns.unit,
        refundAmount: schema.customerReturns.refundAmount,
        stockDisposition: schema.customerReturns.stockDisposition,
        compensationType: schema.customerReturns.compensationType,
        reason: schema.customerReturns.reason,
        status: schema.customerReturns.status,
        cashier: schema.customerReturns.cashier,
        cashierShiftId: schema.customerReturns.cashierShiftId,
        createdAt: schema.customerReturns.createdAt
      })
      .from(schema.customerReturns)
      .leftJoin(schema.branches, eq(schema.customerReturns.branchId, schema.branches.id))
      .where(conditions.length ? and(...conditions) : undefined)
      .orderBy(desc(schema.customerReturns.createdAt))
      .limit(limit);

    return rows.map((r) => ({
      id: r.id,
      returnNumber: r.returnNumber,
      branchId: r.branchId,
      branchName: r.branchName || "Apotek Cabang",
      originalTrx: r.originalTrx,
      customerName: r.customerName,
      date: r.createdAt ? new Date(r.createdAt).toISOString().replace("T", " ").substring(0, 16) : "",
      productName: r.productName,
      batchNo: r.batchNo || "BATCH-REG",
      qty: Number(r.qty),
      unit: r.unit,
      refundAmount: Number(r.refundAmount),
      stockDisposition: r.stockDisposition as "LAYAK_JUAL" | "KARANTINA",
      compensationType: r.compensationType as "REFUND_TUNAI" | "TUKAR_BARANG",
      reason: r.reason || "",
      status: r.status as "PENDING" | "APPROVED",
      cashier: r.cashier || "Kasir",
      cashierShiftId: r.cashierShiftId
    }));
  }

  async getSupplierReturns(branchId?: string, limit = 100) {
    const conditions = [];
    if (branchId && branchId !== "ALL") {
      conditions.push(eq(schema.supplierReturns.branchId, branchId));
    }

    const rows = await db
      .select({
        id: schema.supplierReturns.id,
        returnNumber: schema.supplierReturns.returnNumber,
        branchId: schema.supplierReturns.branchId,
        branchName: schema.branches.name,
        invoiceRef: schema.supplierReturns.invoiceRef,
        supplierName: schema.supplierReturns.supplierName,
        productId: schema.supplierReturns.productId,
        productName: schema.supplierReturns.productName,
        batchNo: schema.supplierReturns.batchNo,
        qty: schema.supplierReturns.qty,
        unit: schema.supplierReturns.unit,
        totalValue: schema.supplierReturns.totalValue,
        settlementType: schema.supplierReturns.settlementType,
        creditNoteNo: schema.supplierReturns.creditNoteNo,
        reason: schema.supplierReturns.reason,
        status: schema.supplierReturns.status,
        pic: schema.supplierReturns.pic,
        createdAt: schema.supplierReturns.createdAt
      })
      .from(schema.supplierReturns)
      .leftJoin(schema.branches, eq(schema.supplierReturns.branchId, schema.branches.id))
      .where(conditions.length ? and(...conditions) : undefined)
      .orderBy(desc(schema.supplierReturns.createdAt))
      .limit(limit);

    return rows.map((r) => ({
      id: r.id,
      returnNumber: r.returnNumber,
      branchId: r.branchId,
      branchName: r.branchName || "Apotek Cabang",
      invoiceRef: r.invoiceRef,
      supplierName: r.supplierName,
      date: r.createdAt ? new Date(r.createdAt).toISOString().replace("T", " ").substring(0, 16) : "",
      productName: r.productName,
      batchNo: r.batchNo || "BATCH-REG",
      qty: Number(r.qty),
      unit: r.unit,
      totalValue: Number(r.totalValue),
      settlementType: r.settlementType as "NOTA_KREDIT" | "TUKAR_BATCH",
      creditNoteNo: r.creditNoteNo || undefined,
      reason: r.reason || "",
      status: r.status as "QUARANTINED" | "SENT_TO_SUPPLIER" | "RESOLVED",
      pic: r.pic || "Apoteker"
    }));
  }

  async approveCustomerReturn(id: string) {
    const [existing] = await db
      .select()
      .from(schema.customerReturns)
      .where(eq(schema.customerReturns.id, id))
      .limit(1);

    if (!existing) {
      throw new Error(`Data retur dengan ID ${id} tidak ditemukan`);
    }

    const [updated] = await db
      .update(schema.customerReturns)
      .set({ status: "APPROVED" })
      .where(eq(schema.customerReturns.id, id))
      .returning();

    return {
      success: true,
      message: `Retur penjualan ${updated.returnNumber} berhasil disetujui`,
      data: updated
    };
  }

  async resolveSupplierReturn(id: string, settlementType?: string, creditNoteNo?: string) {
    const [existing] = await db
      .select()
      .from(schema.supplierReturns)
      .where(eq(schema.supplierReturns.id, id))
      .limit(1);

    if (!existing) {
      throw new Error(`Data retur dengan ID ${id} tidak ditemukan`);
    }

    const effectiveSettlement = settlementType || existing.settlementType || "NOTA_KREDIT";
    const effectiveCn = creditNoteNo || existing.creditNoteNo || `CN-${existing.returnNumber}`;

    const [updated] = await db
      .update(schema.supplierReturns)
      .set({
        status: "RESOLVED",
        settlementType: effectiveSettlement,
        creditNoteNo: effectiveCn
      })
      .where(eq(schema.supplierReturns.id, id))
      .returning();

    // 1. JIKA PENYELESAIAN BERUPA NOTA KREDIT (POTONG HUTANG / TAGIHAN PBF)
    if (effectiveSettlement === "NOTA_KREDIT" && Number(existing.totalValue) > 0 && existing.invoiceRef) {
      const [invoice] = await db
        .select()
        .from(schema.purchaseInvoices)
        .where(
          and(
            eq(schema.purchaseInvoices.branchId, existing.branchId),
            eq(schema.purchaseInvoices.invoiceNumber, existing.invoiceRef)
          )
        )
        .limit(1);

      if (invoice) {
        const existingPayment = await db
          .select()
          .from(schema.debtPayments)
          .where(
            and(
              eq(schema.debtPayments.purchaseInvoiceId, invoice.id),
              eq(schema.debtPayments.paymentNumber, effectiveCn)
            )
          )
          .limit(1);

        if (existingPayment.length === 0) {
          const returnAmount = Number(existing.totalValue);
          const currentPaid = Number(invoice.paidAmount || 0);
          const grandTotal = Number(invoice.grandTotal || 0);
          const newPaidAmount = currentPaid + returnAmount;
          const isPaidOff = newPaidAmount >= grandTotal;

          const [u] = await db.select({ id: schema.users.id }).from(schema.users).limit(1);

          await db.insert(schema.debtPayments).values({
            id: crypto.randomUUID(),
            tenantId: existing.tenantId,
            branchId: existing.branchId,
            purchaseInvoiceId: invoice.id,
            paymentNumber: effectiveCn,
            paymentDate: new Date().toISOString().slice(0, 10),
            paymentMethod: "NOTA_KREDIT",
            amountPaid: String(returnAmount),
            receiptScanUrl: null,
            paidBy: u ? u.id : crypto.randomUUID(),
            createdAt: new Date()
          });

          await db
            .update(schema.purchaseInvoices)
            .set({
              paidAmount: String(newPaidAmount),
              isPaidOff
            })
            .where(eq(schema.purchaseInvoices.id, invoice.id));
        }
      }
    }
    // 2. JIKA PENYELESAIAN BERUPA TUKAR BATCH BARU (PENGGANTIAN STOK FISIK DARI PBF)
    else if (effectiveSettlement === "TUKAR_BATCH" && Number(existing.qty) > 0 && existing.productId) {
      let conversionFactor = 1;
      const [unitRow] = await db
        .select({ conversionFactor: schema.productUnits.conversionFactor })
        .from(schema.productUnits)
        .where(
          and(
            eq(schema.productUnits.productId, existing.productId),
            sql`LOWER(${schema.productUnits.unitName}) = LOWER(${existing.unit})`
          )
        )
        .limit(1);

      if (unitRow && unitRow.conversionFactor) {
        conversionFactor = Math.max(1, Number(unitRow.conversionFactor));
      }
      const qtyBase = Math.round(Number(existing.qty) * conversionFactor * 1000000) / 1000000;
      const locationId = await this.getDefaultLocation(existing.branchId);

      if (locationId) {
        const now = new Date();
        const recon = await applyStockInflowWithReconciliation(db, {
          tenantId: existing.tenantId,
          branchId: existing.branchId,
          locationId,
          productId: existing.productId,
          inflowQtyBase: qtyBase,
          now
        });

        const reconNote =
          recon.reconciledOffset > 0
            ? ` [auto-rekonsiliasi ${recon.reconciledOffset} satuan stok minus]`
            : "";

        await db.insert(schema.stockLedger).values({
          id: crypto.randomUUID(),
          tenantId: existing.tenantId,
          branchId: existing.branchId,
          productId: existing.productId,
          locationId,
          mutationType: "PURCHASE_RECEIPT",
          quantityBase: String(qtyBase),
          costPerUnit: "0",
          referenceId: existing.id,
          notes: `Penerimaan Barang Pengganti Retur PBF (${existing.returnNumber}): ${existing.qty} ${existing.unit} (${qtyBase} satuan dasar) - Tukar Batch Baru${reconNote}`,
          createdBy: crypto.randomUUID(),
          createdAt: now
        });

        emitPosCatalogStockChange({
          tenantId: existing.tenantId,
          branchId: existing.branchId,
          productIds: [existing.productId],
          reason: "SUPPLIER_RETURN_REPLACEMENT"
        });
      }
    }

    return {
      success: true,
      message: `Klaim retur ${updated.returnNumber} berhasil diselesaikan (${updated.settlementType}). ${
        effectiveSettlement === "NOTA_KREDIT"
          ? "Tagihan faktur pembelian telah dipotong otomatis via Nota Kredit."
          : "Stok pengganti telah dicatat ke inventori."
      }`,
      data: updated
    };
  }
}

export const returnsService = new ReturnsService();
