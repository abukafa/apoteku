import { describe, it, expect } from "bun:test";
import { compareTableValues } from "../DataTable.types";

describe("compareTableValues utility", () => {
  it("harus mengembalikan 0 jika direction null atau undefined", () => {
    expect(compareTableValues("A", "B", null)).toBe(0);
  });

  it("harus mengembalikan 0 jika kedua nilai identik", () => {
    expect(compareTableValues("Sama", "Sama", "asc")).toBe(0);
    expect(compareTableValues(100, 100, "asc", "number")).toBe(0);
  });

  it("harus menempatkan null, undefined, atau string kosong di urutan terbawah", () => {
    expect(compareTableValues(null, "Ada", "asc")).toBe(1);
    expect(compareTableValues("Ada", null, "asc")).toBe(-1);
    expect(compareTableValues(undefined, 10, "asc", "number")).toBe(1);
  });

  it("harus membandingkan angka dan string format mata uang dengan benar", () => {
    expect(compareTableValues(10, 20, "asc", "number")).toBeLessThan(0);
    expect(compareTableValues(50, 20, "asc", "number")).toBeGreaterThan(0);
    expect(compareTableValues(50, 20, "desc", "number")).toBeLessThan(0);
    expect(compareTableValues("Rp 10.000", "Rp 50.000", "asc", "currency")).toBeLessThan(0);
  });

  it("harus membandingkan tanggal (date) secara kronologis", () => {
    const d1 = "2026-01-01";
    const d2 = "2026-12-31";
    expect(compareTableValues(d1, d2, "asc", "date")).toBeLessThan(0);
    expect(compareTableValues(d1, d2, "desc", "date")).toBeGreaterThan(0);
  });

  it("harus membandingkan nilai boolean (true vs false)", () => {
    expect(compareTableValues(true, false, "asc", "boolean")).toBeGreaterThan(0);
    expect(compareTableValues(false, true, "asc", "boolean")).toBeLessThan(0);
    expect(compareTableValues(true, false, "desc", "boolean")).toBeLessThan(0);
  });

  it("harus membandingkan string secara case-insensitive alfabetis", () => {
    expect(compareTableValues("amoxicillin", "Paracetamol", "asc", "string")).toBeLessThan(0);
    expect(compareTableValues("Paracetamol", "amoxicillin", "desc", "string")).toBeLessThan(0);
  });
});
