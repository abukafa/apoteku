import { describe, it, expect } from "bun:test";
import { sortSuppliers, sortPbfDebts, sortDebtPayments } from "../supplierSorting";
import type { SupplierRecord, PbfDebtRecord, DebtPaymentRecord } from "../types";

describe("supplierSorting", () => {
  const dummySuppliers: SupplierRecord[] = [
    { id: "1", code: "PBF-02", name: "PT Kimia Farma", phone: "0812", address: "Jakarta", isActive: true },
    { id: "2", code: "PBF-01", name: "pt anugerah pharmindo", phone: "0813", address: "Bandung", isActive: true },
    { id: "3", code: "PBF-03", name: "CV Berkat Abadi", phone: "0814", address: "Surabaya", isActive: false },
  ];

  it("harus mengurutkan supplier berdasarkan nama A-Z secara case-insensitive", () => {
    const sorted = sortSuppliers(dummySuppliers, "name", "asc");
    expect(sorted.map(s => s.name)).toEqual(["CV Berkat Abadi", "pt anugerah pharmindo", "PT Kimia Farma"]);
  });

  it("harus mengurutkan supplier berdasarkan kode asc", () => {
    const sorted = sortSuppliers(dummySuppliers, "code", "asc");
    expect(sorted.map(s => s.code)).toEqual(["PBF-01", "PBF-02", "PBF-03"]);
  });

  it("harus mengurutkan status keaktifan supplier (isActive)", () => {
    const sorted = sortSuppliers(dummySuppliers, "isActive", "desc");
    expect(sorted[0].isActive).toBe(true);
    expect(sorted[2].isActive).toBe(false);
  });

  it("harus mengurutkan buku hutang PBF berdasarkan totalDebt descending", () => {
    const debts: PbfDebtRecord[] = [
      { id: "1", code: "PBF-01", invoiceRef: "FAK-01", supplierName: "PT A", dueDate: "2026-12-10", totalDebt: 1200000, daysLeft: 16, status: "CURRENT" },
      { id: "2", code: "PBF-02", invoiceRef: "FAK-02", supplierName: "PT B", dueDate: "2026-11-28", totalDebt: 4500000, daysLeft: 4, status: "DUE_SOON" },
    ];
    const sorted = sortPbfDebts(debts, "totalDebt", "desc");
    expect(sorted[0].supplierName).toBe("PT B");
    expect(sorted[0].totalDebt).toBe(4500000);
  });

  it("harus mengurutkan riwayat pembayaran hutang PBF berdasarkan nominal (amountPaid desc)", () => {
    const payments: DebtPaymentRecord[] = [
      { id: "p1", paymentNumber: "PAY-01", paymentDate: "2026-11-20", supplierName: "PT A", invoiceNumber: "FAK-01", paymentMethod: "TRANSFER", amountPaid: 500000 },
      { id: "p2", paymentNumber: "PAY-02", paymentDate: "2026-11-22", supplierName: "PT B", invoiceNumber: "FAK-02", paymentMethod: "CASH", amountPaid: 2000000 },
    ];
    const sorted = sortDebtPayments(payments, "amountPaid", "desc");
    expect(sorted[0].paymentNumber).toBe("PAY-02");
    expect(sorted[0].amountPaid).toBe(2000000);
  });
});
