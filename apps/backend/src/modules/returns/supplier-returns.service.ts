import { db, schema } from "@apoteku/db";
import { and, eq, sql } from "drizzle-orm";
import { generatePurchaseReturnNumber } from "@apoteku/core";
import { applyStockInflowWithReconciliation } from "../inventory/reconciliation.service.js";
import { emitPosCatalogStockChange } from "../pos/pos-realtime.js";
import {
  assertBranchBelongsToTenant,
  requireTenantId,
  resolveActorUserIdForTenant
} from "../auth/tenant-scope.js";
import {
  getDefaultReturnLocation,
  resolveReturnProductAndBatch,
  resolveReturnQtyBase,
  type SupplierReturnPayload
} from "./returns-helpers.service.js";

/**
 * Mencatat klaim retur pembelian ke PBF & memotong stok cabang.
 */
export async function recordSupplierReturn(payload: SupplierReturnPayload) {
  const tenantId = requireTenantId(payload.tenantId, "retur");
  const branch = await assertBranchBelongsToTenant(db, payload.branchId, tenantId);
  const now = new Date();
  const returnNumber = generatePurchaseReturnNumber(undefined, now);
  const returnId = crypto.randomUUID();

  const { validProductId, validBatchId } = await resolveReturnProductAndBatch(
    tenantId,
    payload.productId,
    payload.productName,
    payload.batchNo
  );

  const locationId = await getDefaultReturnLocation(payload.branchId);
  const { qtyBase } = await resolveReturnQtyBase(validProductId, payload.unit, payload.qty);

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

/**
 * Menyelesaikan klaim retur ke PBF (Nota Kredit pemotong hutang faktur atau Tukar Batch pengganti stok).
 */
export async function resolveSupplierReturnDoc(
  id: string,
  settlementType?: string,
  creditNoteNo?: string,
  tenantIdCandidate?: string
) {
  const tenantId = requireTenantId(tenantIdCandidate, "retur");
  const [existing] = await db
    .select()
    .from(schema.supplierReturns)
    .where(and(eq(schema.supplierReturns.id, id), eq(schema.supplierReturns.tenantId, tenantId)))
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
    .where(and(eq(schema.supplierReturns.id, id), eq(schema.supplierReturns.tenantId, tenantId)))
    .returning();

  // 1. Nota Kredit: potong hutang faktur PBF terkait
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
        const paidByActor = await resolveActorUserIdForTenant(db, undefined, existing.tenantId);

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
          paidBy: paidByActor || crypto.randomUUID(),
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
  // 2. Tukar Batch Baru: tambah stok fisik pengganti + auto-rekonsiliasi
  else if (effectiveSettlement === "TUKAR_BATCH" && Number(existing.qty) > 0 && existing.productId) {
    const { qtyBase } = await resolveReturnQtyBase(
      existing.productId,
      existing.unit,
      Number(existing.qty)
    );
    const locationId = await getDefaultReturnLocation(existing.branchId);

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
