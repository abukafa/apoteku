import { browser } from "$app/environment";
import {
  localDb,
  type LocalPendingSale,
  type LocalPendingShift
} from "@apoteku/db/client-indexeddb";
import { api, pingBackendHealth, setNetworkReachabilityReporter } from "../services/api.js";
import { alertStore } from "./alertStore.svelte.js";
import { generateUuid, isValidUuid } from "$lib/utils/uuid";
import { deductLocalStockForSale, executeOfflineSyncQueue } from "./syncQueueRunner.js";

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
    await deductLocalStockForSale(cleanPayload);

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
      await executeOfflineSyncQueue({
        isManual,
        onRefreshCounts: () => this.refreshPendingCount(),
        onMessage: (msg) => {
          this.syncMessage = msg;
        },
        onSyncCompleted: (timeStr) => {
          this.lastSyncTime = timeStr;
        }
      });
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
