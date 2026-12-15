import { describe, expect, test } from "bun:test";
import {
  computeSalesSummary,
  isSameLocalDay,
  mergeOfflineSalesWithSnapshot,
  parseDateSafe
} from "../salesSummary.js";

describe("salesSummary", () => {
  test("parseDateSafe dan isSameLocalDay memparsing tanggal lokal dan ISO dengan aman", () => {
    const ref = new Date(2026, 11, 15, 10, 0, 0);
    expect(isSameLocalDay(parseDateSafe("2026-12-15 08:30:00"), ref)).toBe(true);
    expect(isSameLocalDay(parseDateSafe("2026-12-14"), ref)).toBe(false);
    expect(parseDateSafe("invalid-date")).toBeNull();
  });

  test("mergeOfflineSalesWithSnapshot mendahulukan transaksi lokal dan mendeduplikasi invoice", () => {
    const merged = mergeOfflineSalesWithSnapshot(
      [{ invoiceNo: "INV-2", createdAt: "2026-12-15T10:00:00", grandTotal: 25000 }],
      [
        { invoiceNo: "INV-2", createdAt: "2026-12-15T10:00:00", grandTotal: 25000 },
        { invoiceNo: "INV-1", createdAt: "2026-12-15T09:00:00", status: "VOID", grandTotal: 15000 }
      ]
    );
    expect(merged).toHaveLength(2);
    expect(merged.map((m) => m.invoiceNo)).toEqual(["INV-2", "INV-1"]);
  });

  test("computeSalesSummary mengecualikan nota VOID/HOLD/DRAFT dan menghitung laci tunai", () => {
    const now = new Date(2026, 11, 15, 12, 0, 0);
    const summary = computeSalesSummary(
      [
        {
          invoiceNo: "INV-1",
          createdAt: "2026-12-15 09:00:00",
          status: "COMPLETED",
          transactionType: "RESEP",
          paymentMethod: "CASH",
          paymentStatus: "PAID",
          grandTotal: 50000,
          paidAmount: 100000,
          changeAmount: 50000
        },
        {
          invoiceNo: "INV-2",
          createdAt: "2026-12-15 09:30:00",
          status: "VOID",
          paymentMethod: "CASH",
          paymentStatus: "PAID",
          grandTotal: 99000,
          paidAmount: 99000,
          changeAmount: 0
        },
        {
          invoiceNo: "INV-3",
          createdAt: "2026-12-15 10:00:00",
          status: "COMPLETED",
          transactionType: "UMUM",
          paymentMethod: "TEMPO",
          paymentStatus: "UNPAID",
          grandTotal: 30000,
          paidAmount: 10000,
          changeAmount: 0
        }
      ],
      { now, isOffline: true }
    );

    expect(summary.totalSalesToday).toBe(80000);
    expect(summary.transactionsToday).toBe(2);
    expect(summary.totalPrescriptions).toBe(1);
    expect(summary.unpaidReceivables).toBe(20000);
    expect(summary.cashInDrawer).toBe(50000);
    expect(summary.averageBasketSize).toBe(40000);
  });

  test("computeSalesSummary menangani daftar kosong dengan nilai nol", () => {
    const empty = computeSalesSummary([]);
    expect(empty.totalSalesToday).toBe(0);
    expect(empty.averageBasketSize).toBe(0);
    expect(empty.cashInDrawer).toBe(0);
  });
});
