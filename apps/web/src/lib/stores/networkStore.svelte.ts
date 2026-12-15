import { browser } from "$app/environment";
import {
  localDb,
  type LocalPendingSale,
  type LocalPendingShift
} from "@apoteku/db/client-indexeddb";
import { api, pingBackendHealth, setNetworkReachabilityReporter } from "../services/api.js";
import { alertStore } from "./alertStore.svelte.js";
import { generateUuid, isValidUuid } from "$lib/utils/uuid";
import {
  POS_ACTIVE_SHIFT_STORAGE_KEY,
  evaluateCloseShiftReadiness,
  groupPendingSalesForSync
} from "./syncQueueBuilder.js";

export class NetworkState {
  isOnline = $state(true);
  isBackendReachable = $state(true);
  isSimulatedOffline = $state(false);
  isSyncing = $state(false);
  pendingCount = $state(0);
  pendingSaleCount = $state(0);
  pendingShiftCount = $state(0);
  lastSyncTime = $state<string | null>(null);
  syncMessage = $state("");
  private healthCheckInFlight: Promise<boolean> | null = null;
  private intervalTick = 0;

  effectiveOnline = $derived(this.isOnline && this.isBackendReachable && !this.isSimulatedOffline);

  constructor() {
    if (browser) {
      this.isOnline = navigator.onLine;

      setNetworkReachabilityReporter({
        reportReachable: () => this.markBackendReachable(),
        reportUnreachable: () => this.markBackendUnreachable()
      });

      window.addEventListener("online", () => {
        this.isOnline = true;
        void this.checkBackendHealth().then((ok) => {
          if (ok && !this.isSimulatedOffline && !this.isSyncing) {
            this.syncPendingSales();
          }
        });
      });

      window.addEventListener("offline", () => {
        this.isOnline = false;
      });

      const recheckIfUnreachable = () => {
        if (this.isOnline && !this.isSimulatedOffline && !this.isBackendReachable) {
          void this.checkBackendHealth();
        }
      };

      window.addEventListener("focus", recheckIfUnreachable);
      document.addEventListener("visibilitychange", () => {
        if (document.visibilityState === "visible") {
          recheckIfUnreachable();
        }
      });

      // Refresh pending count from Dexie & verifikasi jangkauan server awal
      this.refreshPendingCount();
      if (this.isOnline) {
        void this.checkBackendHealth();
      }

      // Probe pemulihan koneksi setiap 10 detik saat server unreachable & auto-sync tiap ~30 detik saat online
      setInterval(() => {
        this.intervalTick++;
        if (!this.isBackendReachable && this.isOnline && !this.isSimulatedOffline) {
          void this.checkBackendHealth();
          return;
        }
        if (this.intervalTick % 3 === 0 && this.effectiveOnline && this.pendingCount > 0 && !this.isSyncing) {
          this.syncPendingSales();
        }
      }, 10000);
    }
  }

  markBackendReachable() {
    const wasUnreachable = !this.isBackendReachable;
    if (wasUnreachable) {
      this.isBackendReachable = true;
      if (browser && this.isOnline && !this.isSimulatedOffline) {
        window.dispatchEvent(new CustomEvent("apoteku:connection-restored"));
        if (this.pendingCount > 0 && !this.isSyncing) {
          this.syncPendingSales();
        }
      }
    }
  }

  markBackendUnreachable() {
    if (this.isBackendReachable) {
      this.isBackendReachable = false;
    }
  }

  async checkBackendHealth(): Promise<boolean> {
    if (!browser || !this.isOnline || this.isSimulatedOffline) return false;
    if (this.healthCheckInFlight) return this.healthCheckInFlight;

    this.healthCheckInFlight = pingBackendHealth().finally(() => {
      this.healthCheckInFlight = null;
    });
    return this.healthCheckInFlight;
  }

  async refreshPendingCount() {
    if (!browser) return;
    try {
      const [saleCount, shiftCount] = await Promise.all([
        localDb.pendingSales.where("synced").equals(0).count(),
        localDb.pendingShifts.where("synced").equals(0).count().catch(() => 0)
      ]);
      this.pendingSaleCount = saleCount;
      this.pendingShiftCount = shiftCount;
      this.pendingCount = saleCount + shiftCount;
    } catch (err) {
      console.warn("Failed to query Dexie pending counts:", err);
    }
  }

  async queueShiftOpen(payload: {
    localShiftId: string;
    branchId: string;
    userId: string;
    branchShiftId: string;
    shiftNumber: number;
    shiftName: string;
    initialCash: number;
    notes?: string;
  }) {
    if (!browser) return;
    const item: LocalPendingShift = {
      id: payload.localShiftId,
      action: "OPEN",
      localShiftId: payload.localShiftId,
      serverShiftId: null,
      branchId: payload.branchId,
      userId: payload.userId,
      branchShiftId: payload.branchShiftId,
      shiftNumber: payload.shiftNumber,
      shiftName: payload.shiftName,
      initialCash: Number(payload.initialCash || 0),
      notes: payload.notes,
      createdAt: new Date().toISOString(),
      synced: 0,
      retryCount: 0,
      lastError: null
    };
    await localDb.pendingShifts.put(item);
    await this.refreshPendingCount();
  }

  async queueShiftClose(payload: {
    localShiftId: string;
    serverShiftId?: string | null;
    branchId: string;
    userId: string;
    actualCash: number;
    notes?: string;
  }) {
    if (!browser) return;
    const item: LocalPendingShift = {
      id: `${payload.localShiftId}_CLOSE_${Date.now()}`,
      action: "CLOSE",
      localShiftId: payload.localShiftId,
      serverShiftId: payload.serverShiftId || null,
      branchId: payload.branchId,
      userId: payload.userId,
      actualCash: Number(payload.actualCash || 0),
      notes: payload.notes,
      createdAt: new Date().toISOString(),
      synced: 0,
      retryCount: 0,
      lastError: null
    };
    await localDb.pendingShifts.put(item);
    await this.refreshPendingCount();
  }

  toggleOfflineSimulation() {
    this.isSimulatedOffline = !this.isSimulatedOffline;
    if (!this.isSimulatedOffline && this.isOnline) {
      void this.checkBackendHealth().then((ok) => {
        if (ok && !this.isSyncing) {
          this.syncPendingSales();
        }
      });
    }
  }

  async queueSale(sale: {
    id: string;
    invoiceNo: string;
    payload: any;
    createdAt?: string;
  }) {
    if (!browser) return;

    // Bersihkan proxy Svelte 5 / getter / non-clonable references agar aman disimpan di IndexedDB
    let cleanPayload: any;
    try {
      cleanPayload = JSON.parse(JSON.stringify(sale.payload));
    } catch (_) {
      cleanPayload = { ...sale.payload };
    }

    const safeSaleId = isValidUuid(sale.id) ? sale.id : generateUuid();
    const pendingItem: LocalPendingSale = {
      id: safeSaleId,
      invoiceNo: sale.invoiceNo,
      payload: cleanPayload,
      createdAt: sale.createdAt || new Date().toISOString(),
      synced: 0,
      retryCount: 0,
      lastError: null
    };

    await localDb.pendingSales.put(pendingItem);

    // Potong stok lokal di IndexedDB secara instan (agar FEFO transaksi berikutnya akurat)
    if (cleanPayload?.items && Array.isArray(cleanPayload.items)) {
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

          // 1. Potong batch lokal yang dialokasikan FEFO (ter-scope locationId + productId bila tersedia)
          const itemLocationId = item.locationId || cleanPayload.locationId || null;
          if (item.batches && Array.isArray(item.batches)) {
            for (const b of item.batches) {
              if (b.batchId && b.batchId !== "batch-local-01" && b.batchId !== "PENDING-RECON" && !b.batchId.startsWith("service-")) {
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

          // 2. Potong saldo total stok cabang lokal
          if (item.productId) {
            const branchStock = itemLocationId
              ? (await localDb.branchStocks
                  .where("[locationId+productId]")
                  .equals([itemLocationId, item.productId])
                  .first()) ||
                (await localDb.branchStocks.where("productId").equals(item.productId).first())
              : await localDb.branchStocks.where("productId").equals(item.productId).first();
            if (branchStock) {
              const newTotal = branchStock.totalQtyBase - totalQtyBase;
              await localDb.branchStocks.put({
                ...branchStock,
                totalQtyBase: newTotal,
                updatedAt: new Date().toISOString()
              });
            } else {
              // Jika produk belum punya branch_stock lokal, inisialisasi saldo minus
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

    await this.refreshPendingCount();

    // If online, immediately try to sync
    if (this.effectiveOnline) {
      this.syncPendingSales();
    }
  }

  async syncPendingSales(isManual = false) {
    if (!browser || this.isSyncing || !this.effectiveOnline) return;

    // Kunci sinkronisasi secara sinkron SEBELUM await pertama agar tidak terjadi double POST paralel
    this.isSyncing = true;

    try {
      // 1. Sinkronkan shift OPEN terlebih dahulu agar transaksi offline terikat ke ID shift DB asli
      const unsyncedShifts = await localDb.pendingShifts
        .where("synced")
        .equals(0)
        .sortBy("createdAt");
      const openShifts = unsyncedShifts.filter((s) => s.action === "OPEN");
      const closeShifts = unsyncedShifts.filter((s) => s.action === "CLOSE");
      const resolvedShiftMap = new Map<string, string>();
      let syncedShiftCount = 0;

      // Sertakan pemetaan shift OPEN yang sebelumnya sudah sempat sinkron ke server
      const previouslySyncedOpenShifts = await localDb.pendingShifts
        .where("synced")
        .equals(1)
        .toArray();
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

            // Petakan localShiftId -> serverShiftId pada seluruh antrean penjualan & close shift terkait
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

      const unsynced = await localDb.pendingSales
        .where("synced")
        .equals(0)
        .toArray();

      if (unsynced.length === 0 && closeShifts.length === 0) {
        await this.refreshPendingCount();
        this.syncMessage =
          syncedShiftCount > 0
            ? `${syncedShiftCount} shift offline berhasil disinkronkan`
            : "Semua transaksi tersinkron";
        if (isManual) {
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
        this.syncMessage = "Menyinkronkan transaksi offline...";
        alertStore.toast({
          title: "Sinkronisasi POS",
          message: `Menyinkronkan ${unsynced.length} transaksi offline ke server...`,
          type: "info",
          isSpinning: true,
          duration: 2500
        });
      }

      // 2. Kelompokkan dan sinkronkan pendingSales per (branchId, cashierShiftId)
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
            ? resItem.status === "SYNCED" || resItem.status === "ALREADY_EXISTS" || resItem.status === "CANCELLED"
            : syncRes?.success !== false;

          if (isConfirmed) {
            await localDb.pendingSales.update(item.id, { synced: 1, lastError: null });
            syncedOkCount++;
            lastSyncedBranchId = grp.branchId;
          } else {
            failedSyncCount++;
            const errMsg = resItem?.errorMessage || syncRes?.error || "Gagal menyimpan transaksi di server";
            if (!firstErrorMessage) firstErrorMessage = errMsg;
            await localDb.pendingSales.update(item.id, {
              synced: 0,
              retryCount: (item.retryCount || 0) + 1,
              lastError: errMsg
            });
          }
        }
      }

      // 3. Sinkronkan event CLOSE shift HANYA jika tidak ada lagi pendingSales milik shift tsb
      const remainingUnsyncedSales = await localDb.pendingSales
        .where("synced")
        .equals(0)
        .toArray();
      for (const cs of closeShifts) {
        const readiness = evaluateCloseShiftReadiness(cs, remainingUnsyncedSales, resolvedShiftMap);
        if (!readiness.ready || !readiness.targetServerShiftId) {
          continue;
        }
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

      await this.refreshPendingCount();
      if (failedSyncCount > 0) {
        this.syncMessage = `${failedSyncCount} transaksi gagal disinkronkan (${firstErrorMessage})`;
        alertStore.toast({
          title: "Sinkronisasi Tertunda",
          message: `${failedSyncCount} nota belum masuk ke server: ${firstErrorMessage}`,
          type: "warning",
          duration: 6000
        });
      } else {
        this.lastSyncTime = new Date().toLocaleTimeString("id-ID");
        this.syncMessage = `${syncedOkCount} transaksi offline berhasil disinkronkan!`;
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
    } catch (err: any) {
      console.warn("[NetworkStore] Sync error:", err);
      if ((typeof navigator !== "undefined" && !navigator.onLine) || !this.isBackendReachable) {
        this.syncMessage = "Koneksi offline: Transaksi tersimpan aman di Lokal";
        alertStore.toast({
          title: "Mode Offline",
          message: "Koneksi terputus. Transaksi tersimpan aman di Lokal.",
          type: "warning",
          duration: 4000
        });
      } else {
        const errorDetail = err?.message || "Gagal menghubungi server";
        this.syncMessage = `Sinkron tertunda (${errorDetail}): Transaksi aman di lokal`;
        alertStore.toast({
          title: "Sinkron Tertunda",
          message: `Gagal menghubungi server (${errorDetail}). Transaksi aman di lokal.`,
          type: "warning",
          duration: 4500
        });
      }
    } finally {
      this.isSyncing = false;
      setTimeout(() => {
        this.syncMessage = "";
      }, 4000);
    }
  }
}

export const networkStore = new NetworkState();
