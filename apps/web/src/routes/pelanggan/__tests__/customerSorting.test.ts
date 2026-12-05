import { describe, it, expect } from "bun:test";
import { sortCustomers, sortDebtCustomers } from "../customerSorting";
import type { CustomerRecord, DebtCustomerRecord } from "../types";

describe("customerSorting", () => {
  const dummyCustomers: CustomerRecord[] = [
    { id: "1", code: "C002", name: "Budi Santoso", phone: "0812", address: "Jl. Mawar No. 1", customerType: "UMUM", pointBalance: 10, isActive: true },
    { id: "2", code: "C001", name: "ani wijaya", phone: "0813", address: "Jl. Melati No. 2", customerType: "MEMBER", pointBalance: 50, isActive: true },
    { id: "3", code: "C003", name: "Citra Lestari", phone: "0814", address: "Jl. Anggrek No. 3", customerType: "RESEP", pointBalance: 0, isActive: false },
  ];

  it("harus mengembalikan array asli jika sortKey atau sortDirection null", () => {
    const res1 = sortCustomers(dummyCustomers, "", "asc");
    expect(res1).toBe(dummyCustomers);
    const res2 = sortCustomers(dummyCustomers, "name", null);
    expect(res2).toBe(dummyCustomers);
  });

  it("harus mengurutkan nama pelanggan A-Z secara case-insensitive", () => {
    const sorted = sortCustomers(dummyCustomers, "name", "asc");
    expect(sorted.map(c => c.name)).toEqual(["ani wijaya", "Budi Santoso", "Citra Lestari"]);
  });

  it("harus mengurutkan nama pelanggan Z-A", () => {
    const sorted = sortCustomers(dummyCustomers, "name", "desc");
    expect(sorted.map(c => c.name)).toEqual(["Citra Lestari", "Budi Santoso", "ani wijaya"]);
  });

  it("harus mengurutkan berdasarkan kode pelanggan asc", () => {
    const sorted = sortCustomers(dummyCustomers, "code", "asc");
    expect(sorted.map(c => c.code)).toEqual(["C001", "C002", "C003"]);
  });

  it("harus mengurutkan poin loyalitas dari tertinggi (desc)", () => {
    const sorted = sortCustomers(dummyCustomers, "pointBalance", "desc");
    expect(sorted[0].name).toBe("ani wijaya");
    expect(sorted[0].pointBalance).toBe(50);
  });

  it("harus mengurutkan buku piutang berdasarkan totalDebt descending", () => {
    const debts: DebtCustomerRecord[] = [
      { id: "1", code: "C01", phone: "0812", customerName: "Pak Joko", invoiceRef: "INV-01", totalDebt: 150000, dueDate: "2026-12-01", status: "ACTIVE" },
      { id: "2", code: "C02", phone: "0813", customerName: "Bu Linda", invoiceRef: "INV-02", totalDebt: 500000, dueDate: "2026-11-25", status: "DUE_SOON" },
      { id: "3", code: "C03", phone: "0814", customerName: "Pak Agus", invoiceRef: "INV-03", totalDebt: 250000, dueDate: "2026-11-30", status: "ACTIVE" },
    ];
    const sorted = sortDebtCustomers(debts, "totalDebt", "desc");
    expect(sorted.map(d => d.totalDebt)).toEqual([500000, 250000, 150000]);
  });

  it("harus mengurutkan buku piutang berdasarkan tanggal jatuh tempo terdekat (asc)", () => {
    const debts: DebtCustomerRecord[] = [
      { id: "1", code: "C01", phone: "0812", customerName: "Pak Joko", invoiceRef: "INV-01", totalDebt: 150000, dueDate: "2026-12-01", status: "ACTIVE" },
      { id: "2", code: "C02", phone: "0813", customerName: "Bu Linda", invoiceRef: "INV-02", totalDebt: 500000, dueDate: "2026-11-25", status: "DUE_SOON" },
    ];
    const sorted = sortDebtCustomers(debts, "dueDate", "asc");
    expect(sorted[0].customerName).toBe("Bu Linda");
    expect(sorted[0].dueDate).toBe("2026-11-25");
  });
});
