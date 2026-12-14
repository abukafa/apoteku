import { browser } from "$app/environment";
import { localDb, type LocalPendingSale } from "@apoteku/db/client-indexeddb";
import { api } from "../services/api.js";
import { alertStore } from "./alertStore.svelte.js";
import { generateUuid, isValidUuid } from "$lib/utils/uuid";

function normalizeCustomerType(raw: any): "UMUM" | "RESEP" | "GROSIR" | "MEMBER" | "DELIVERY" {
  if (!raw || typeof raw !== "string") return "UMUM";
  const s = raw.toUpperCase().trim();
  if (s.includes("RESEP") || s.includes("PRESCRIPTION")) return "RESEP";
  if (s.includes("GROSIR") || s.includes("WHOLESALE")) return "GROSIR";
  if (s.includes("MEMBER")) return "MEMBER";
  if (s.includes("DELIVERY") || s.includes("ANTAR")) return "DELIVERY";
  return "UMUM";
}

function normalizePaymentMethod(raw: any): "CASH" | "QRIS" | "EDC_DEBIT" | "EDC_CREDIT" | "TRANSFER" | "TEMPO" {
  if (!raw || typeof raw !== "string") return "CASH";
  const s = raw.toUpperCase().trim();
  if (s === "QRIS") return "QRIS";
  if (s === "DEBIT" || s === "EDC_DEBIT") return "EDC_DEBIT";
  if (s === "CREDIT" || s === "EDC_CREDIT") return "EDC_CREDIT";
  if (s === "TRANSFER") return "TRANSFER";
  if (s === "TEMPO") return "TEMPO";
  return "CASH";
}

export class NetworkState {
  isOnline = $state(true);
  isSimulatedOffline = $state(false);
  isSyncing = $state(false);
  pendingCount = $state(0);
  lastSyncTime = $state<string | null>(null);
  syncMessage = $state("");

  effectiveOnline = $derived(this.isOnline && !this.isSimulatedOffline);

  constructor() {
    if (browser) {
      this.isOnline = navigator.onLine;

      window.addEventListener("online", () => {
        this.isOnline = true;
        this.syncPendingSales();
      });

      window.addEventListener("offline", () => {
        this.isOnline = false;
      });

      // Refresh pending count from Dexie
      this.refreshPendingCount();

      // Periodic sync check (every 30s)
      setInterval(() => {
        if (this.effectiveOnline && this.pendingCount > 0 && !this.isSyncing) {
          this.syncPendingSales();
        }
      }, 30000);
    }
  }

  async refreshPendingCount() {
    if (!browser) return;
    try {
      this.pendingCount = await localDb.pendingSales
        .where("synced")
        .equals(0)
        .count();
    } catch (err) {
      console.warn("Failed to query Dexie pendingSales count:", err);
    }
  }

  toggleOfflineSimulation() {
    this.isSimulatedOffline = !this.isSimulatedOffline;
    if (!this.isSimulatedOffline && this.isOnline) {
      this.syncPendingSales();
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

          // 1. Potong batch lokal yang dialokasikan FEFO
          if (item.batches && Array.isArray(item.batches)) {
            for (const b of item.batches) {
              if (b.batchId && b.batchId !== "batch-local-01" && b.batchId !== "PENDING-RECON" && !b.batchId.startsWith("service-")) {
                const batchRecord = await localDb.batchStocks.where("batchId").equals(b.batchId).first();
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
            const branchStock = await localDb.branchStocks.where("productId").equals(item.productId).first();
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
      const unsynced = await localDb.pendingSales
        .where("synced")
        .equals(0)
        .toArray();

      if (unsynced.length === 0) {
        this.pendingCount = 0;
        this.syncMessage = "Semua transaksi tersinkron";
        if (isManual) {
          alertStore.toast({
            title: "Semua Tersinkron",
            message: "Seluruh nota kasir sudah tersinkronisasi rapi ke server.",
            type: "success",
            duration: 2500
          });
        }
        return;
      }

      this.syncMessage = "Menyinkronkan transaksi offline...";
      alertStore.toast({
        title: "Sinkronisasi POS",
        message: `Menyinkronkan ${unsynced.length} transaksi offline ke server...`,
        type: "info",
        isSpinning: true,
        duration: 2500
      });

      // Convert unsynced items to backend SyncSalesRequestPayload format
      const branchId =
        unsynced[0].payload.branchId || "01931818-8000-7000-8000-000000000002";
      const cashierShiftId =
        unsynced[0].payload.cashierShiftId ||
        "01931818-8000-7000-8000-000000000005";

      const transactions = unsynced.map((u) => {
        const p = u.payload;

        // Pecah (split) item per nomor batch hasil alokasi FEFO
        const trxItems: any[] = [];

        for (const it of (p.items || [])) {
          const itemLocationId =
            it.locationId && !it.locationId.startsWith("01931818-8000")
              ? it.locationId
              : p.locationId && !p.locationId.startsWith("01931818-8000")
              ? p.locationId
              : null;
          const mult = it.multiplier || 1;
          const uPrice = it.unitPrice || 0;
          const dosage = it.dosageInstruction || it.dosageRules || it.dosage || null;
          const isServiceItem = Boolean(
            it.sku === "SYS-JASA" ||
            String(it.productId || "").startsWith("srv-") ||
            String(it.productId || "").startsWith("service-")
          );
          const isItemVoided = Boolean(it.isVoided || Number(it.quantity || 0) <= 0);
          const origQty = it.originalQty && Number(it.originalQty) > 0 ? Number(it.originalQty) : (it.quantity > 0 ? it.quantity : 1);
          const vReason = it.voidReason || (isItemVoided ? "Dinolkan di keranjang kasir" : null);

          // 1. KASUS KHUSUS: Baris obat dinolkan / di-void di keranjang kasir (Log Audit Fraud Prevention)
          if (isItemVoided) {
            trxItems.push({
              id: generateUuid(),
              productId: it.productId,
              sku: it.sku,
              productName: it.name,
              isService: isServiceItem,
              batchId: null,
              locationId: itemLocationId,
              unitName: it.selectedUnit || (isServiceItem ? "Tindakan" : "Tablet"),
              conversionFactor: mult,
              qty: 0,
              qtyBase: 0,
              unitPrice: uPrice,
              discountPercent: it.discountPercent || 0,
              discountAmount: 0,
              subtotal: 0,
              dosageRules: dosage,
              isVoided: true,
              originalQty: origQty,
              voidReason: vReason
            });
            continue;
          }

          // 1b. KASUS KHUSUS: Virtual Service Item (Biaya Jasa & Tindakan Klinik — tanpa potongan stok)
          if (isServiceItem) {
            trxItems.push({
              id: generateUuid(),
              productId: it.productId,
              sku: it.sku || "SYS-JASA",
              productName: it.name || "Biaya Jasa & Tindakan",
              isService: true,
              batchId: "service-jasa",
              locationId: itemLocationId,
              unitName: it.selectedUnit || "Tindakan",
              conversionFactor: 1,
              qty: it.quantity || 1,
              qtyBase: it.quantity || 1,
              unitPrice: uPrice,
              discountPercent: it.discountPercent || 0,
              discountAmount: it.discountAmount || 0,
              subtotal: it.subtotal || Math.round((it.quantity || 1) * uPrice) - (it.discountAmount || 0),
              dosageRules: dosage,
              isVoided: false,
              originalQty: null,
              voidReason: null
            });
            continue;
          }

          // 2. KASUS NORMAL: Item aktif dengan kuantitas > 0
          const expectedTotalBase = (it.quantity || 1) * mult;

          if (
            it.batches &&
            it.batches.length === 1 &&
            (!it.batches[0].batchId || it.batches[0].batchId === "batch-local-01")
          ) {
            // Kasus single batch lokal/fallback: gunakan kuantitas utuh yang dibeli kasir
            trxItems.push({
              id: generateUuid(),
              productId: it.productId,
              batchId: null,
              locationId: itemLocationId,
              unitName: it.selectedUnit || "Tablet",
              conversionFactor: mult,
              qty: it.quantity || 1,
              qtyBase: expectedTotalBase,
              unitPrice: uPrice,
              discountPercent: it.discountPercent || 0,
              discountAmount: it.discountAmount || 0,
              subtotal: it.subtotal || Math.round((it.quantity || 1) * uPrice),
              dosageRules: dosage,
              isVoided: false,
              originalQty: null,
              voidReason: null
            });
          } else if (it.batches && it.batches.length > 0) {
            let totalBatchQtyBase = 0;
            for (const b of it.batches) {
              const batchQtyBase = b.quantity || 0;
              if (batchQtyBase > 0) {
                totalBatchQtyBase += batchQtyBase;
                const itemQty = batchQtyBase / mult;
                const batchSubtotal = Math.round(itemQty * uPrice);
                trxItems.push({
                  id: generateUuid(),
                  productId: it.productId,
                  batchId: b.batchId && b.batchId !== "batch-local-01" ? b.batchId : null,
                  locationId: itemLocationId,
                  unitName: it.selectedUnit || "Tablet",
                  conversionFactor: mult,
                  qty: itemQty,
                  qtyBase: batchQtyBase,
                  unitPrice: uPrice,
                  discountPercent: it.discountPercent || 0,
                  discountAmount: it.discountAmount || 0,
                  subtotal: batchSubtotal,
                  dosageRules: dosage,
                  isVoided: false,
                  originalQty: null,
                  voidReason: null
                });
              }
            }

            // Jika total batch masih di bawah kebutuhan kasir (stok batch habis / defisit offline),
            // tambahkan sisa kekurangan sebagai unbatched agar total QTY yang dibeli tetap utuh
            if (expectedTotalBase > totalBatchQtyBase) {
              const deficitBase = expectedTotalBase - totalBatchQtyBase;
              const deficitQty = deficitBase / mult;
              const deficitSubtotal = Math.round(deficitQty * uPrice);

              trxItems.push({
                id: generateUuid(),
                productId: it.productId,
                batchId: null,
                locationId: itemLocationId,
                unitName: it.selectedUnit || "Tablet",
                conversionFactor: mult,
                qty: deficitQty,
                qtyBase: deficitBase,
                unitPrice: uPrice,
                discountPercent: it.discountPercent || 0,
                discountAmount: it.discountAmount || 0,
                subtotal: deficitSubtotal,
                dosageRules: dosage,
                isVoided: false,
                originalQty: null,
                voidReason: null
              });
            }
          } else {
            const singleQtyBase = (it.quantity || 1) * mult;
            trxItems.push({
              id: generateUuid(),
              productId: it.productId,
              batchId: null,
              locationId: itemLocationId,
              unitName: it.selectedUnit || "Tablet",
              conversionFactor: mult,
              qty: it.quantity !== undefined ? it.quantity : 1,
              qtyBase: singleQtyBase,
              unitPrice: uPrice,
              discountPercent: it.discountPercent || 0,
              discountAmount: it.discountAmount || 0,
              subtotal: it.subtotal || 0,
              dosageRules: dosage,
              isVoided: false,
              originalQty: null,
              voidReason: null
            });
          }
        }

        return {
          id: u.id,
          invoiceNo: u.invoiceNo,
          status: (p.status || "COMPLETED") as
            | "COMPLETED"
            | "VOID"
            | "HOLD"
            | "DRAFT"
            | "PARKED"
            | "CANCELLED",
          cashierUserId:
            p.cashierId || "01931818-8000-7000-8000-000000000003",
          customerType: normalizeCustomerType(p.customerType),
          customerId: p.customerId || null,
          patientName: p.patientName || p.customerName || null,
          doctorName: p.doctorName || null,
          deliveryAddress: p.deliveryAddress || p.deliveryRecipientAddress || null,
          deliveryPhone: p.deliveryRecipientPhone || p.deliveryPhone || null,
          notes: p.notes || null,
          shippingCost: Number(p.shippingCost || 0),
          shippingCourier: p.shippingCourier || p.deliveryCourier || null,
          serviceFee: Number(p.serviceFee || 0),
          serviceFeeNote: p.serviceFeeNote || null,
          paymentMethod: normalizePaymentMethod(p.paymentMethod),
          subtotal: Number(p.subtotal || 0),
          discountPercent: Number(p.discountPercent || 0),
          discountAmount: Number(p.invoiceDiscount || p.discountAmount || 0),
          taxPercent: Number(p.taxPercent || 11),
          taxAmount: Number(p.taxAmount || 0),
          tuslahAmount: Number(p.tuslahAmount || 0),
          embalaseAmount: Number(p.embalaseAmount || 0),
          grandTotal: Number(p.grandTotal || 0),
          paidAmount:
            p.paymentMethod === "TEMPO"
              ? Number(p.cashPaid !== undefined && p.cashPaid !== null ? p.cashPaid : 0)
              : p.paymentMethod === "QRIS"
              ? Number(p.grandTotal || 0)
              : Number(p.cashPaid ?? p.grandTotal ?? 0),
          changeAmount: Number(p.changeAmount || 0),
          createdAt: u.createdAt,
          items: trxItems
        };
      });

      const syncRes = await api.pos.syncSales({
        branchId,
        cashierShiftId,
        transactions
      });

      const resultList: Array<any> = Array.isArray(syncRes?.results) ? syncRes.results : [];
      const resultByClientId = new Map(resultList.map((r) => [r.clientTransactionId, r]));

      let syncedOkCount = 0;
      let failedSyncCount = 0;
      let firstErrorMessage = "";

      // Hanya tandai synced = 1 jika server benar-benar mengonfirmasi tersimpan
      for (const item of unsynced) {
        const resItem = resultByClientId.get(item.id);
        const isConfirmed = resItem
          ? resItem.status === "SYNCED" || resItem.status === "ALREADY_EXISTS" || resItem.status === "CANCELLED"
          : syncRes?.success !== false;

        if (isConfirmed) {
          await localDb.pendingSales.update(item.id, { synced: 1, lastError: null });
          syncedOkCount++;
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

      await this.refreshPendingCount();
      if (failedSyncCount > 0) {
        this.syncMessage = `${failedSyncCount} transaksi gagal disinkronkan (${firstErrorMessage})`;
        alertStore.toast({
          title: "Sinkronisasi Gagal",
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
              detail: { branchId, syncedOkCount }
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
      if (typeof navigator !== "undefined" && !navigator.onLine) {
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
