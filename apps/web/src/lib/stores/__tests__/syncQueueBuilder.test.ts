import { describe, expect, it } from "bun:test";
import type { LocalPendingSale, LocalPendingShift } from "@apoteku/db/client-indexeddb";
import {
  evaluateCloseShiftReadiness,
  groupPendingSalesForSync
} from "../syncQueueBuilder";

function makeSale(id: string, branchId: string, shiftId: string): LocalPendingSale {
  return {
    id,
    invoiceNo: `INV/${id}`,
    createdAt: "2026-12-15T01:00:00.000Z",
    synced: 0,
    retryCount: 0,
    lastError: null,
    payload: {
      branchId,
      cashierShiftId: shiftId,
      paymentMethod: "CASH",
      grandTotal: 25000,
      cashPaid: 25000,
      items: []
    }
  };
}

describe("syncQueueBuilder (multi-branch, multi-shift, & close shift safety)", () => {
  it("groups sales separately by branchId and resolved cashierShiftId", () => {
    const resolvedMap = new Map<string, string>([
      ["shift-local-1", "11111111-1111-4111-8111-111111111111"]
    ]);

    const sales = [
      makeSale("s1", "branch-a", "shift-local-1"),
      makeSale("s2", "branch-a", "22222222-2222-4222-8222-222222222222"),
      makeSale("s3", "branch-b", "33333333-3333-4333-8333-333333333333")
    ];

    const groups = groupPendingSalesForSync(sales, resolvedMap);
    expect(groups).toHaveLength(3);
    expect(groups[0].branchId).toBe("branch-a");
    expect(groups[0].cashierShiftId).toBe("11111111-1111-4111-8111-111111111111");
    expect(groups[0].blockedByUnsyncedShift).toBe(false);
    expect(groups[1].cashierShiftId).toBe("22222222-2222-4222-8222-222222222222");
    expect(groups[2].branchId).toBe("branch-b");
  });

  it("blocks sales group whose local shift- OPEN has not synced yet", () => {
    const sales = [makeSale("s1", "branch-a", "shift-local-failed")];
    const groups = groupPendingSalesForSync(sales, new Map());

    expect(groups).toHaveLength(1);
    expect(groups[0].blockedByUnsyncedShift).toBe(true);
  });

  it("prevents premature closeShift when unsynced sales remain or serverShiftId is missing", () => {
    const closeEntry: LocalPendingShift = {
      id: "shift-local-1_CLOSE",
      action: "CLOSE",
      localShiftId: "shift-local-1",
      serverShiftId: null,
      branchId: "branch-a",
      userId: "u1",
      actualCash: 50000,
      createdAt: "2026-12-15T02:00:00.000Z",
      synced: 0,
      retryCount: 0,
      lastError: null
    };

    const resolvedMap = new Map([["shift-local-1", "11111111-1111-4111-8111-111111111111"]]);

    // Case 1: masih ada transaksi gagal sync untuk shift ini -> DITAHAN
    const withRemaining = evaluateCloseShiftReadiness(
      closeEntry,
      [makeSale("s1", "branch-a", "shift-local-1")],
      resolvedMap
    );
    expect(withRemaining.ready).toBe(false);

    // Case 2: openShift gagal (belum ada UUID server) -> DITAHAN
    const withoutServerUuid = evaluateCloseShiftReadiness(closeEntry, [], new Map());
    expect(withoutServerUuid.ready).toBe(false);

    // Case 3: serverShiftId valid & 0 sisa penjualan -> SIAP TUTUP SHIFT
    const ready = evaluateCloseShiftReadiness(closeEntry, [], resolvedMap);
    expect(ready.ready).toBe(true);
    expect(ready.targetServerShiftId).toBe("11111111-1111-4111-8111-111111111111");
  });
});
