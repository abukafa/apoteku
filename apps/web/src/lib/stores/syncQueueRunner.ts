import { localDb } from "@apoteku/db/client-indexeddb";
import { api } from "../services/api.js";
import { alertStore } from "./alertStore.svelte.js";
import {
  POS_ACTIVE_SHIFT_STORAGE_KEY,
  evaluateCloseShiftReadiness,
  groupPendingSalesForSync
} from "./syncQueueBuilder.js";

/**
 * Memotong saldo batch & total stok cabang pada IndexedDB lokal segera setelah transaksi POS offline.
 */
export async function deductLocalStockForSale(cleanPayload: any): Promise<void> {
  if (!Array.isArray(cleanPayload?.items)) return;

  try {
    for (const item of cleanPayload.items) {
      const isServiceItem = Boolean(
        item.sku === "SYS-JASA" ||
          item.sku === "SYS-ONGKIR" ||
          String(item.productId || "").startsWith("srv-") ||
          String(item.productId || "").startsWith("service-")
      );
      if (isServiceItem) continue;

      const multiplier = item.multiplier || 1;
      const totalQtyBase = (item.quantity || 1) * multiplier;
      const itemLocationId = item.locationId || cleanPayload.locationId || null;

      if (item.batches && Array.isArray(item.batches)) {
        for (const b of item.batches) {
          if (
            b.batchId &&
            b.batchId !== "batch-local-01" &&
            b.batchId !== "PENDING-RECON" &&
            !String(b.batchId).startsWith("service-")
          ) {
            const candidateBatches =
              itemLocationId && item.productId
                ? await localDb.batchStocks
                    .where("[locationId+productId]")
                    .equals([itemLocationId, item.productId])
                    .toArray()
                : await localDb.batchStocks.where("batchId").equals(b.batchId).toArray();
            const batchRecord =
              candidateBatches.find((rec) => rec.batchId === b.batchId) ||
              (await localDb.batchStocks.where("batchId").equals(b.batchId).first());
            if (batchRecord) {
              const newQty = Math.max(0, batchRecord.qtyBase - (b.quantity || 0));
              await localDb.batchStocks.update(batchRecord.id, {
                qtyBase: newQty,
                updatedAt: new Date().toISOString()
              });
            }
          }
        }
      }

      if (item.productId) {
        const branchStock = itemLocationId
          ? (await localDb.branchStocks
              .where("[locationId+productId]")
              .equals([itemLocationId, item.productId])
              .first()) ||
            (await localDb.branchStocks.where("productId").equals(item.productId).first())
          : await localDb.branchStocks.where("productId").equals(item.productId).first();

        if (branchStock) {
          await localDb.branchStocks.put({
            ...branchStock,
            totalQtyBase: branchStock.totalQtyBase - totalQtyBase,
            updatedAt: new Date().toISOString()
          });
        } else {
          await localDb.branchStocks.put({
            productId: item.productId,
            locationId: "loc-main",
            totalQtyBase: -totalQtyBase,
            unbatchedQtyBase: totalQtyBase,
            updatedAt: new Date().toISOString()
          });
        }
      }
    }
  } catch (stockDeductErr) {
    console.warn("[NetworkStore] Gagal memotong stok lokal Dexie:", stockDeductErr);
  }
}

export interface SyncQueueCallbacks {
  isManual: boolean;
  onRefreshCounts: () => Promise<void>;
  onMessage: (msg: string) => void;
  onSyncCompleted: (timeStr: string) => void;
}

/**
 * Mengeksekusi urutan sinkronisasi shift OPEN -> antrean transaksi POS -> shift CLOSE ke server.
 */
export async function executeOfflineSyncQueue(cb: SyncQueueCallbacks): Promise<void> {
  const unsyncedShifts = await localDb.pendingShifts.where("synced").equals(0).sortBy("createdAt");
  const openShifts = unsyncedShifts.filter((s) => s.action === "OPEN");
  const closeShifts = unsyncedShifts.filter((s) => s.action === "CLOSE");
  const resolvedShiftMap = new Map<string, string>();
  let syncedShiftCount = 0;

  const previouslySyncedOpenShifts = await localDb.pendingShifts.where("synced").equals(1).toArray();
  for (const prev of previouslySyncedOpenShifts) {
    if (prev.action === "OPEN" && prev.localShiftId && prev.serverShiftId) {
      resolvedShiftMap.set(prev.localShiftId, prev.serverShiftId);
    }
  }

  for (const sh of openShifts) {
    try {
      const openRes = await api.pos.openShift({
        branchId: sh.branchId,
        branchShiftId: sh.branchShiftId,
        shiftNumber: Number(sh.shiftNumber || 1),
        shiftName: sh.shiftName,
        initialCash: Number(sh.initialCash || 0),
        notes: sh.notes
      });
      if (openRes?.success && openRes.shift?.id) {
        const serverShiftId = String(openRes.shift.id);
        resolvedShiftMap.set(sh.localShiftId, serverShiftId);
        await localDb.pendingShifts.update(sh.id, {
          synced: 1,
          serverShiftId,
          lastError: null
        });
        syncedShiftCount++;

        const allUnsyncedSales = await localDb.pendingSales.where("synced").equals(0).toArray();
        for (const ps of allUnsyncedSales) {
          if (ps.payload?.cashierShiftId === sh.localShiftId) {
            ps.payload.cashierShiftId = serverShiftId;
            await localDb.pendingSales.update(ps.id, { payload: ps.payload });
          }
        }
        for (const cs of closeShifts) {
          if (cs.localShiftId === sh.localShiftId) {
            cs.serverShiftId = serverShiftId;
            await localDb.pendingShifts.update(cs.id, { serverShiftId });
          }
        }
        if (typeof window !== "undefined") {
          try {
            const rawActiveShift = localStorage.getItem(POS_ACTIVE_SHIFT_STORAGE_KEY);
            if (rawActiveShift) {
              const parsedShift = JSON.parse(rawActiveShift);
              if (parsedShift?.id === sh.localShiftId) {
                parsedShift.id = serverShiftId;
                localStorage.setItem(POS_ACTIVE_SHIFT_STORAGE_KEY, JSON.stringify(parsedShift));
              }
            }
          } catch {}
          window.dispatchEvent(
            new CustomEvent("apoteku:pos-shift-synced", {
              detail: { localShiftId: sh.localShiftId, serverShiftId }
            })
          );
        }
      } else {
        await localDb.pendingShifts.update(sh.id, {
          retryCount: (sh.retryCount || 0) + 1,
          lastError: openRes?.error || "Gagal sinkron buka shift"
        });
      }
    } catch (shErr: any) {
      await localDb.pendingShifts.update(sh.id, {
        retryCount: (sh.retryCount || 0) + 1,
        lastError: shErr?.message || "Gagal menghubungi server untuk buka shift"
      });
    }
  }

  const unsynced = await localDb.pendingSales.where("synced").equals(0).toArray();

  if (unsynced.length === 0 && closeShifts.length === 0) {
    await cb.onRefreshCounts();
    cb.onMessage(
      syncedShiftCount > 0
        ? `${syncedShiftCount} shift offline berhasil disinkronkan`
        : "Semua transaksi tersinkron"
    );
    if (cb.isManual) {
      alertStore.toast({
        title: "Semua Tersinkron",
        message:
          syncedShiftCount > 0
            ? `${syncedShiftCount} shift kasir offline telah tersinkron ke server.`
            : "Seluruh nota kasir sudah tersinkronisasi rapi ke server.",
        type: "success",
        duration: 2500
      });
    }
    return;
  }

  if (unsynced.length > 0) {
    cb.onMessage("Menyinkronkan transaksi offline...");
    alertStore.toast({
      title: "Sinkronisasi POS",
      message: `Menyinkronkan ${unsynced.length} transaksi offline ke server...`,
      type: "info",
      isSpinning: true,
      duration: 2500
    });
  }

  const groups = groupPendingSalesForSync(unsynced, resolvedShiftMap);
  let syncedOkCount = 0;
  let failedSyncCount = 0;
  let firstErrorMessage = "";
  let lastSyncedBranchId = unsynced[0]?.payload?.branchId || "";

  for (const grp of groups) {
    if (grp.blockedByUnsyncedShift) {
      failedSyncCount += grp.items.length;
      if (!firstErrorMessage) {
        firstErrorMessage = "Menunggu shift kasir offline tersinkron lebih dulu";
      }
      continue;
    }

    const syncRes = await api.pos.syncSales({
      branchId: grp.branchId,
      cashierShiftId: grp.cashierShiftId,
      transactions: grp.transactions
    });

    const resultList: Array<any> = Array.isArray(syncRes?.results) ? syncRes.results : [];
    const resultByClientId = new Map(resultList.map((r) => [r.clientTransactionId, r]));

    for (const item of grp.items) {
      const resItem = resultByClientId.get(item.id);
      const isConfirmed = resItem
        ? resItem.status === "SYNCED" ||
          resItem.status === "ALREADY_EXISTS" ||
          resItem.status === "CANCELLED"
        : syncRes?.success !== false;

      if (isConfirmed) {
        await localDb.pendingSales.update(item.id, { synced: 1, lastError: null });
        syncedOkCount++;
        lastSyncedBranchId = grp.branchId;
      } else {
        failedSyncCount++;
        const errMsg =
          resItem?.errorMessage || syncRes?.error || "Gagal menyimpan transaksi di server";
        if (!firstErrorMessage) firstErrorMessage = errMsg;
        await localDb.pendingSales.update(item.id, {
          synced: 0,
          retryCount: (item.retryCount || 0) + 1,
          lastError: errMsg
        });
      }
    }
  }

  const remainingUnsyncedSales = await localDb.pendingSales.where("synced").equals(0).toArray();
  for (const cs of closeShifts) {
    const readiness = evaluateCloseShiftReadiness(cs, remainingUnsyncedSales, resolvedShiftMap);
    if (!readiness.ready || !readiness.targetServerShiftId) continue;
    try {
      const closeRes = await api.pos.closeShift(readiness.targetServerShiftId, {
        actualCash: Number(cs.actualCash || 0),
        notes: cs.notes
      });
      if (closeRes?.success !== false) {
        await localDb.pendingShifts.update(cs.id, {
          synced: 1,
          serverShiftId: readiness.targetServerShiftId,
          lastError: null
        });
        syncedShiftCount++;
      } else {
        await localDb.pendingShifts.update(cs.id, {
          retryCount: (cs.retryCount || 0) + 1,
          lastError: closeRes?.error || "Gagal sinkron tutup shift"
        });
      }
    } catch (closeErr: any) {
      await localDb.pendingShifts.update(cs.id, {
        retryCount: (cs.retryCount || 0) + 1,
        lastError: closeErr?.message || "Gagal menghubungi server saat tutup shift"
      });
    }
  }

  await cb.onRefreshCounts();
  if (failedSyncCount > 0) {
    cb.onMessage(`${failedSyncCount} transaksi gagal disinkronkan (${firstErrorMessage})`);
    alertStore.toast({
      title: "Sinkronisasi Tertunda",
      message: `${failedSyncCount} nota belum masuk ke server: ${firstErrorMessage}`,
      type: "warning",
      duration: 6000
    });
  } else {
    cb.onSyncCompleted(new Date().toLocaleTimeString("id-ID"));
    cb.onMessage(`${syncedOkCount} transaksi offline berhasil disinkronkan!`);
    if (syncedOkCount > 0 && typeof window !== "undefined") {
      window.dispatchEvent(
        new CustomEvent("apoteku:pos-sales-synced", {
          detail: { branchId: lastSyncedBranchId, syncedOkCount }
        })
      );
    }
    alertStore.toast({
      title: "Sinkronisasi Berhasil",
      message: `${syncedOkCount} transaksi offline disinkronkan ke server.`,
      type: "success",
      duration: 3500
    });
  }
}
