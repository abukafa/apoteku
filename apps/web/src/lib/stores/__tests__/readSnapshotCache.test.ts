import { describe, expect, test } from "bun:test";
import {
  buildSnapshotKey,
  filterSnapshotRowsByBranch,
  formatSnapshotTimestamp,
  normalizeSnapshotScope,
  sanitizeSnapshotList
} from "../readSnapshotCache.js";

describe("readSnapshotCache pure helpers", () => {
  test("normalizeSnapshotScope dan buildSnapshotKey mengisolasi tenant dan cabang", () => {
    expect(normalizeSnapshotScope("", undefined)).toEqual({
      tenantId: "default",
      branchId: "ALL"
    });
    expect(buildSnapshotKey("tenant-1", "branch-a", "sales")).toBe("tenant-1:branch-a:sales");
    expect(buildSnapshotKey("tenant-1", null, "prescriptions")).toBe("tenant-1:ALL:prescriptions");
  });

  test("sanitizeSnapshotList membatasi jumlah item dan mengembalikan array bersih", () => {
    const raw = Array.from({ length: 5 }, (_, i) => ({ id: i + 1, name: `Item ${i + 1}` }));
    const limited = sanitizeSnapshotList(raw, 3);
    expect(limited).toHaveLength(3);
    expect(limited[2].id).toBe(3);
    expect(sanitizeSnapshotList(null as any, 10)).toEqual([]);
  });

  test("filterSnapshotRowsByBranch memfilter baris lintas cabang dengan aman", () => {
    const rows = [
      { id: "1", branchId: "b1" },
      { id: "2", branchId: "b2" },
      { id: "3" }
    ];
    expect(filterSnapshotRowsByBranch(rows, "ALL")).toHaveLength(3);
    expect(filterSnapshotRowsByBranch(rows, "b1").map((r) => r.id)).toEqual(["1", "3"]);
  });

  test("formatSnapshotTimestamp menangani ISO valid dan input invalid", () => {
    expect(formatSnapshotTimestamp(null)).toBe("");
    expect(formatSnapshotTimestamp("not-a-date")).toBe("");
    expect(formatSnapshotTimestamp("2026-12-15T08:30:00.000Z").length).toBeGreaterThan(0);
  });
});
