export interface CustomerReturnRecord {
  id: string;
  returnNumber: string;
  branchId: string;
  branchName: string;
  originalTrx: string;
  customerName: string;
  date: string;
  productName: string;
  batchNo: string;
  qty: number;
  unit: string;
  refundAmount: number;
  stockDisposition: "LAYAK_JUAL" | "KARANTINA";
  compensationType: "REFUND_TUNAI" | "TUKAR_BARANG";
  reason: string;
  status: "PENDING" | "APPROVED";
  cashier: string;
  cashierShiftId?: string | null;
}

export interface SupplierReturnRecord {
  id: string;
  returnNumber: string;
  branchId: string;
  branchName: string;
  invoiceRef: string;
  supplierName: string;
  date: string;
  productName: string;
  batchNo: string;
  qty: number;
  unit: string;
  totalValue: number;
  settlementType: "NOTA_KREDIT" | "TUKAR_BATCH";
  creditNoteNo?: string;
  reason: string;
  status: "QUARANTINED" | "SENT_TO_SUPPLIER" | "RESOLVED";
  pic: string;
}

export interface NewReturFormData {
  returCategory: "PENJUALAN" | "PEMBELIAN";
  branchId: string;
  referenceNo: string;
  customerName: string;
  supplierName: string;
  productId: string;
  productName: string;
  batchNo: string;
  qty: number;
  unit: string;
  unitPrice: number;
  stockDisposition: "LAYAK_JUAL" | "KARANTINA";
  compensationType: "REFUND_TUNAI" | "TUKAR_BARANG";
  settlementType: "NOTA_KREDIT" | "TUKAR_BATCH";
  reason: string;
}
