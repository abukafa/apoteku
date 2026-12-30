import { describe, it, expect } from "bun:test";
import { MANUAL_CHAPTERS } from "$lib/data/manualContent";
import { filterManualChapters, getChapterNeighbors } from "../utils";

describe("manual utils", () => {
  it("filterManualChapters harus mengembalikan seluruh bab saat kategori SEMUA dan query kosong", () => {
    const result = filterManualChapters(MANUAL_CHAPTERS, "SEMUA", "");
    expect(result.length).toBe(MANUAL_CHAPTERS.length);
  });

  it("filterManualChapters harus memfilter berdasarkan kategori dan kata kunci di langkah/tips/rute", () => {
    const opResult = filterManualChapters(MANUAL_CHAPTERS, "OPERASIONAL", "FEFO");
    expect(opResult.some((c) => c.id === "pos-checkout")).toBe(true);
    expect(opResult.every((c) => c.category === "OPERASIONAL")).toBe(true);

    const routeMatch = filterManualChapters(MANUAL_CHAPTERS, "SEMUA", "/store/keuangan");
    expect(routeMatch).toHaveLength(1);
    expect(routeMatch[0].id).toBe("keuangan-shift");
  });

  it("filterManualChapters harus mengembalikan array kosong jika tidak ada kecocokan", () => {
    const empty = filterManualChapters(MANUAL_CHAPTERS, "LOGISTIK", "kata-kunci-tidak-ada-xyz");
    expect(empty).toHaveLength(0);
  });

  it("getChapterNeighbors harus menentukan bab sebelum dan sesudah dengan aman", () => {
    const first = getChapterNeighbors(MANUAL_CHAPTERS, MANUAL_CHAPTERS[0].id);
    expect(first.index).toBe(0);
    expect(first.prev).toBeNull();
    expect(first.next?.id).toBe(MANUAL_CHAPTERS[1].id);

    const middle = getChapterNeighbors(MANUAL_CHAPTERS, MANUAL_CHAPTERS[1].id);
    expect(middle.prev?.id).toBe(MANUAL_CHAPTERS[0].id);
    expect(middle.next?.id).toBe(MANUAL_CHAPTERS[2].id);

    const lastIdx = MANUAL_CHAPTERS.length - 1;
    const last = getChapterNeighbors(MANUAL_CHAPTERS, MANUAL_CHAPTERS[lastIdx].id);
    expect(last.prev?.id).toBe(MANUAL_CHAPTERS[lastIdx - 1].id);
    expect(last.next).toBeNull();

    const empty = getChapterNeighbors([], "pos-checkout");
    expect(empty).toEqual({ prev: null, next: null, index: -1, total: 0 });
  });
});
