import { describe, it, expect } from "bun:test";
import { sortCustomerReturns, sortSupplierReturns } from "../returnSorting";
import type { CustomerReturnRecord, SupplierReturnRecord } from "../types";

describe("returnSorting", () => {
  const customerReturns: CustomerReturnRecord[] = [
    { id: "1", branchId: "b1", branchName: "Pusat", originalTrx: "TRX-01", returnNumber: "RC-01", customerName: "Budi", date: "2026-11-20", productName: "Paracetamol 500mg", batchNo: "B01", qty: 2, unit: "STRIP", refundAmount: 15000, stockDisposition: "LAYAK_JUAL", compensationType: "REFUND_TUNAI", reason: "Salah beli", status: "APPROVED", cashier: "Admin" },
    { id: "2", branchId: "b1", branchName: "Pusat", originalTrx: "TRX-02", returnNumber: "RC-02", customerName: "Ani", date: "2026-11-23", productName: "Amoxicillin 500mg", batchNo: "B02", qty: 1, unit: "STRIP", refundAmount: 9500, stockDisposition: "KARANTINA", compensationType: "REFUND_TUNAI", reason: "Kemasan rusak", status: "APPROVED", cashier: "Admin" },
  ];

  it("harus mengurutkan retur konsumen berdasarkan tanggal terbaru (desc)", () => {
    const sorted = sortCustomerReturns(customerReturns, "date", "desc");
    expect(sorted[0].returnNumber).toBe("RC-02");
    expect(sorted[0].date).toBe("2026-11-23");
  });

  it("harus mengurutkan retur konsumen berdasarkan nominal refund tertinggi (desc)", () => {
    const sorted = sortCustomerReturns(customerReturns, "refundAmount", "desc");
    expect(sorted[0].customerName).toBe("Budi");
    expect(sorted[0].refundAmount).toBe(15000);
  });

  const supplierReturns: SupplierReturnRecord[] = [
    { id: "s1", branchId: "b1", branchName: "Pusat", returnNumber: "RS-01", invoiceRef: "FAK-01", supplierName: "PT Kimia Farma", date: "2026-11-15", productName: "Ibuprofen", batchNo: "B01", qty: 5, unit: "BOX", totalValue: 250000, settlementType: "NOTA_KREDIT", reason: "Kemasan rusak", status: "RESOLVED", pic: "Apoteker" },
    { id: "s2", branchId: "b1", branchName: "Pusat", returnNumber: "RS-02", invoiceRef: "FAK-02", supplierName: "PT Anugerah", date: "2026-11-22", productName: "Cefixime", batchNo: "B02", qty: 2, unit: "BOX", totalValue: 400000, settlementType: "TUKAR_BATCH", reason: "Mendekati ED", status: "QUARANTINED", pic: "Apoteker" },
  ];

  it("harus mengurutkan retur distributor berdasarkan totalValue descending", () => {
    const sorted = sortSupplierReturns(supplierReturns, "totalValue", "desc");
    expect(sorted[0].supplierName).toBe("PT Anugerah");
    expect(sorted[0].totalValue).toBe(400000);
  });

  it("harus mengurutkan retur distributor berdasarkan nomor retur asc", () => {
    const sorted = sortSupplierReturns(supplierReturns, "returnNumber", "asc");
    expect(sorted.map(s => s.returnNumber)).toEqual(["RS-01", "RS-02"]);
  });
});
