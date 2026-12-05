import { describe, it, expect } from "bun:test";
import {
  IDR_DENOMINATIONS,
  calculateDenominationTotal,
  formatDenominationNotes,
  parseDenominationNotes
} from "../calculations/denominations";

describe("Cash Denomination Counter calculations & formatters", () => {
  it("has complete standard Indonesian Rupiah denominations", () => {
    expect(IDR_DENOMINATIONS.length).toBe(10);
    expect(IDR_DENOMINATIONS[0].value).toBe(100000);
    expect(IDR_DENOMINATIONS[1].value).toBe(50000);
    expect(IDR_DENOMINATIONS[9].value).toBe(100);
  });

  it("calculates denomination total and pieces accurately", () => {
    const counts = {
      100000: 10, // 1.000.000
      50000: 5,   // 250.000
      20000: 3,   // 60.000
      10000: 2,   // 20.000
      5000: 4,    // 20.000
      500: 2      // 1.000
    };

    const summary = calculateDenominationTotal(counts);
    expect(summary.totalAmount).toBe(1351000);
    expect(summary.totalPieces).toBe(26);
    expect(summary.breakdown.length).toBe(6);
  });

  it("handles empty or zero counts gracefully", () => {
    const summary = calculateDenominationTotal({});
    expect(summary.totalAmount).toBe(0);
    expect(summary.totalPieces).toBe(0);
    expect(summary.breakdown).toEqual([]);
  });

  it("formats denomination notes with user notes appended", () => {
    const counts = {
      100000: 10,
      50000: 2,
      1000: 5
    };
    const formatted = formatDenominationNotes(counts, "Kasir serah terima shift pagi");
    expect(formatted).toContain("[Pecahan: 100kx10, 50kx2, 1kx5 | Total: Rp 1.105.000]");
    expect(formatted).toContain("Kasir serah terima shift pagi");
  });

  it("formats denomination notes without user notes", () => {
    const counts = { 100000: 1 };
    const formatted = formatDenominationNotes(counts);
    expect(formatted).toBe("[Pecahan: 100kx1 | Total: Rp 100.000]");
  });

  it("parses denomination notes correctly back to counts and amounts", () => {
    const notes = "[Pecahan: 100kx10, 50kx5, 20kx3, 500x2 | Total: Rp 1.311.000] Uang kembalian lengkap";
    const parsed = parseDenominationNotes(notes);

    expect(parsed).not.toBeNull();
    expect(parsed?.counts[100000]).toBe(10);
    expect(parsed?.counts[50000]).toBe(5);
    expect(parsed?.counts[20000]).toBe(3);
    expect(parsed?.counts[500]).toBe(2);
    expect(parsed?.totalAmount).toBe(1311000);
    expect(parsed?.userNotes).toBe("Uang kembalian lengkap");
  });

  it("returns null when parsing notes without denomination tags", () => {
    const parsed = parseDenominationNotes("Catatan biasa tanpa pecahan");
    expect(parsed).toBeNull();
  });
});
