import { db, schema } from "@apoteku/db";
import { and, desc, eq } from "drizzle-orm";
import { assertBranchBelongsToTenant, requireTenantId } from "../auth/tenant-scope.js";

/**
 * Mengambil riwayat retur penjualan pelanggan.
 */
export async function getCustomerReturnsList(
  branchId?: string,
  limit = 100,
  tenantIdCandidate?: string
) {
  const tenantId = requireTenantId(tenantIdCandidate, "retur");
  const conditions = [eq(schema.customerReturns.tenantId, tenantId)];
  if (branchId && branchId !== "ALL") {
    await assertBranchBelongsToTenant(db, branchId, tenantId);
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
    .where(and(...conditions))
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

/**
 * Mengambil riwayat retur pembelian ke distributor/PBF.
 */
export async function getSupplierReturnsList(
  branchId?: string,
  limit = 100,
  tenantIdCandidate?: string
) {
  const tenantId = requireTenantId(tenantIdCandidate, "retur");
  const conditions = [eq(schema.supplierReturns.tenantId, tenantId)];
  if (branchId && branchId !== "ALL") {
    await assertBranchBelongsToTenant(db, branchId, tenantId);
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
    .where(and(...conditions))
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
