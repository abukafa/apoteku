import { localDb } from "@apoteku/db/client-indexeddb";
import { api } from "$lib/services/api";
import { networkStore } from "$lib/stores/networkStore.svelte";
import type { Product, Branch, Customer, CashierShift, BranchShiftOption } from "./types";
import { formatCatalogProduct, type DeltaSyncPayload } from "./deltaCatalog";
export { applyDeltaToCatalog, type DeltaSyncPayload } from "./deltaCatalog";

export const POS_CACHED_BRANCH_KEY = "apoteku_pos_cached_branch_id";
export const POS_BRANCH_SHIFTS_CACHE_PREFIX = "apoteku_pos_branch_shifts_";

export function readCachedBranchShifts(branchId: string): BranchShiftOption[] {
  if (typeof window === "undefined" || !branchId) return [];
  try {
    const raw = localStorage.getItem(`${POS_BRANCH_SHIFTS_CACHE_PREFIX}${branchId}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function writeCachedBranchShifts(branchId: string, shifts: BranchShiftOption[]): void {
  if (typeof window === "undefined" || !branchId) return;
  try {
    localStorage.setItem(`${POS_BRANCH_SHIFTS_CACHE_PREFIX}${branchId}`, JSON.stringify(shifts));
  } catch {}
}

export interface LoadLocalProductsResult {
  allCatalogProducts: Product[];
  productMap: Map<string, Product>;
}

export async function loadLocalProducts(selectedBranchId: string): Promise<LoadLocalProductsResult | null> {
  if (typeof window === "undefined") return null;
  try {
    const localItems = await localDb.products.toArray();
    if (localItems.length === 0) return null;

    const allBatches = await localDb.batchStocks.toArray();
    const batchMap = new Map<string, any[]>();
    for (const b of allBatches) {
      const list = batchMap.get(b.productId) || [];
      list.push(b);
      batchMap.set(b.productId, list);
    }

    const allBranchStocks = await localDb.branchStocks.toArray();
    const branchStockMap = new Map<string, number>();
    for (const s of allBranchStocks) {
      branchStockMap.set(
        s.productId,
        (branchStockMap.get(s.productId) || 0) + Number(s.totalQtyBase || 0)
      );
    }

    const productMap = new Map<string, Product>();
    const allCatalogProducts: Product[] = localItems.map((lp) => {
      const realStock = branchStockMap.get(lp.id) ?? 0;
      const item = formatCatalogProduct(lp, selectedBranchId, batchMap.get(lp.id), realStock);
      productMap.set(item.id, item);
      return item;
    });

    return { allCatalogProducts, productMap };
  } catch (dexErr) {
    console.warn("[POS] Gagal load dari lokal IndexedDB:", dexErr);
    return null;
  }
}

export interface BootstrapResponseData {
  branches?: Branch[];
  branch?: Branch;
  customers?: Customer[];
  cashierShifts?: CashierShift | null;
  branchShifts?: BranchShiftOption[];
  locations?: { id: string; name: string; isDefault?: boolean }[];
  products?: any[];
  branchBatches?: any[];
  branchStocks?: any[];
}

export async function syncBootstrapData(
  targetBranchId: string,
  force = false
): Promise<BootstrapResponseData | null> {
  if (!networkStore.effectiveOnline) return null;

  try {
    const res = await api.pos.getBootstrap(targetBranchId);
    if (!res || !res.success || !res.data) return null;

    const d: BootstrapResponseData = res.data;

    if (typeof window !== "undefined") {
      if (d.products && d.products.length > 0) {
        const nowIso = new Date().toISOString();
        const dexieProds = d.products.map((p: any) => ({
          id: p.id,
          sku: p.sku,
          barcode: p.barcode || null,
          name: p.name,
          imageUrl: p.imageUrl || null,
          description: p.description || null,
          composition: p.composition || null,
          activeSubstance: p.activeSubstance || null,
          dosageForm: p.dosageForm || null,
          defaultDosage: p.defaultDosage || null,
          indications: p.indications || null,
          sideEffects: p.sideEffects || null,
          rackLocation: p.rackLocation || "RAK-01",
          drugClass: p.drugClass,
          productType: p.productType || "REGULAR",
          baseUnit: p.baseUnit,
          defaultPurchaseUnit: p.defaultPurchaseUnit || null,
          referenceBuyPriceBase: Number(p.referenceBuyPriceBase || 0),
          isConsignment: Boolean(p.isConsignment),
          isActive: p.isActive !== false,
          units: p.units || [],
          updatedAt: p.updatedAt || nowIso
        }));
        await localDb.products.clear();
        await localDb.products.bulkPut(dexieProds);
      }

      await localDb.batchStocks.clear();
      await localDb.branchStocks.clear();

      if (d.branchBatches && d.branchBatches.length > 0) {
        const dexieBatches = d.branchBatches.map((b: any) => ({
          id: `${b.locationId}_${b.productId}_${b.batchId}`,
          productId: b.productId,
          locationId: b.locationId,
          batchId: b.batchId,
          batchNo: b.batchNo || "BATCH-REG",
          expiredDate: b.expiredDate || "2029-12-31",
          qtyBase: Number(b.qtyBase || 0),
          buyPrice: Number(b.buyPrice || 0),
          updatedAt: new Date().toISOString()
        }));
        await localDb.batchStocks.bulkPut(dexieBatches);
      }

      if (d.branchStocks && d.branchStocks.length > 0) {
        const dexieStocks = d.branchStocks.map((s: any) => ({
          productId: s.productId,
          locationId: s.locationId,
          totalQtyBase: Number(s.totalQtyBase || 0),
          unbatchedQtyBase: Number(s.unbatchedQtyBase || 0),
          updatedAt: new Date().toISOString()
        }));
        await localDb.branchStocks.bulkPut(dexieStocks);
      }

      const resolvedBranchId = d.branch?.id || targetBranchId;
      localStorage.setItem(POS_CACHED_BRANCH_KEY, resolvedBranchId);
      if (Array.isArray(d.branchShifts)) {
        writeCachedBranchShifts(resolvedBranchId, d.branchShifts);
      }
    }

    return d;
  } catch (err) {
    console.warn("[POS] Gagal bootstrap dari server:", err);
    return null;
  }
}

/**
 * Sinkronkan hanya produk/stok yang berubah ke IndexedDB lokal tanpa clear() seluruh katalog.
 */
export async function applyDeltaToLocalDb(delta: DeltaSyncPayload): Promise<void> {
  if (typeof window === "undefined") return;
  const affectedIds = Array.from(
    new Set([
      ...(delta.affectedProductIds || []),
      ...(delta.deletedProductIds || []),
      ...(delta.updatedProducts || []).map((p) => p?.id).filter(Boolean),
      ...(delta.updatedStocks || []).map((s) => s.productId),
      ...(delta.updatedBatches || []).map((b) => b.productId)
    ])
  );
  if (affectedIds.length === 0) return;

  try {
    const nowIso = delta.serverTimestamp || new Date().toISOString();
    const deletedIds = delta.deletedProductIds || [];

    await localDb.transaction("rw", localDb.products, localDb.branchStocks, localDb.batchStocks, async () => {
      if (deletedIds.length > 0) {
        await localDb.products.bulkDelete(deletedIds);
      }

      if (delta.updatedProducts && delta.updatedProducts.length > 0) {
        const dexieProds = delta.updatedProducts.map((p: any) => ({
          id: p.id,
          sku: p.sku,
          barcode: p.barcode || null,
          name: p.name,
          imageUrl: p.imageUrl || null,
          description: p.description || null,
          composition: p.composition || null,
          activeSubstance: p.activeSubstance || null,
          dosageForm: p.dosageForm || null,
          defaultDosage: p.defaultDosage || null,
          indications: p.indications || null,
          sideEffects: p.sideEffects || null,
          rackLocation: p.rackLocation || "RAK-01",
          drugClass: p.drugClass,
          productType: p.productType || "REGULAR",
          baseUnit: p.baseUnit,
          defaultPurchaseUnit: p.defaultPurchaseUnit || null,
          referenceBuyPriceBase: Number(p.referenceBuyPriceBase || 0),
          isConsignment: Boolean(p.isConsignment),
          isActive: p.isActive !== false,
          units: p.units || [],
          updatedAt: p.updatedAt || nowIso
        }));
        await localDb.products.bulkPut(dexieProds);
      }

      await localDb.branchStocks.where("productId").anyOf(affectedIds).delete();
      if (delta.updatedStocks && delta.updatedStocks.length > 0) {
        await localDb.branchStocks.bulkPut(
          delta.updatedStocks.map((s) => ({
            productId: s.productId,
            locationId: s.locationId,
            totalQtyBase: Number(s.totalQtyBase || 0),
            unbatchedQtyBase: Number(s.unbatchedQtyBase || 0),
            updatedAt: s.updatedAt || nowIso
          }))
        );
      }

      await localDb.batchStocks.where("productId").anyOf(affectedIds).delete();
      if (delta.updatedBatches && delta.updatedBatches.length > 0) {
        await localDb.batchStocks.bulkPut(
          delta.updatedBatches.map((b) => ({
            id: `${b.locationId}_${b.productId}_${b.batchId}`,
            productId: b.productId,
            locationId: b.locationId,
            batchId: b.batchId,
            batchNo: b.batchNo || "BATCH-REG",
            expiredDate: b.expiredDate || "2029-12-31",
            qtyBase: Number(b.qtyBase || 0),
            buyPrice: Number(b.buyPrice || 0),
            updatedAt: b.updatedAt || nowIso
          }))
        );
      }
    });
  } catch (err) {
    console.warn("[POS] Gagal menerapkan sync-delta ke IndexedDB:", err);
  }
}

const POS_PRESYNC_AT_KEY = "apoteku_pos_presync_at";
let activePreSyncPromise: Promise<void> | null = null;

/**
 * Sinkronisasi awal katalog POS ke Dexie secara background saat user masuk /store
 * agar kasir & referensi stok siap dipakai offline meski belum sempat membuka /store/pos.
 */
export async function ensureOfflineCatalogPreSynced(branchId?: string): Promise<void> {
  if (typeof window === "undefined" || !networkStore.effectiveOnline) return;
  if (activePreSyncPromise) return activePreSyncPromise;

  activePreSyncPromise = (async () => {
    try {
      const targetBranch =
        branchId || localStorage.getItem(POS_CACHED_BRANCH_KEY) || "1";
      const [prodCount] = await Promise.all([localDb.products.count().catch(() => 0)]);
      const lastSync = Number(localStorage.getItem(POS_PRESYNC_AT_KEY) || 0);
      const cachedBranch = localStorage.getItem(POS_CACHED_BRANCH_KEY) || "";
      const isStale = Date.now() - lastSync > 5 * 60 * 1000;

      if (prodCount === 0 || (targetBranch !== "ALL" && cachedBranch !== targetBranch) || isStale) {
        const res = await syncBootstrapData(targetBranch);
        if (res) {
          localStorage.setItem(POS_PRESYNC_AT_KEY, String(Date.now()));
        }
      }
    } catch {
      // Non-blocking background pre-sync
    } finally {
      activePreSyncPromise = null;
    }
  })();

  return activePreSyncPromise;
}
