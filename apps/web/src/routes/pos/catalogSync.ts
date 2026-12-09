import { localDb } from "@apoteku/db/client-indexeddb";
import { api } from "$lib/services/api";
import { networkStore } from "$lib/stores/networkStore.svelte";
import type { Product, Branch, Customer, CashierShift, BranchShiftOption } from "./types";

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
      list.push({
        id: b.batchId,
        batchNumber: b.batchNo || "NON-BATCH",
        branchId: selectedBranchId,
        expiryDate: b.expiredDate || "",
        stock: b.qtyBase,
        buyPrice: b.buyPrice
      });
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
      let productBatches = batchMap.get(lp.id);
      const realStock = branchStockMap.get(lp.id) ?? 0;
      if (!productBatches || productBatches.length === 0) {
        if (realStock > 0) {
          productBatches = [
            {
              id: "batch-local-01",
              batchNumber: "REGULER",
              branchId: selectedBranchId,
              expiryDate: "2029-12-31",
              stock: realStock,
              buyPrice: 0
            }
          ];
        } else if (realStock < 0) {
          productBatches = [
            {
              id: `deficit-${lp.id}`,
              batchNumber: "PENDING-RECON",
              branchId: selectedBranchId,
              expiryDate: "(Defisit / Rekon)",
              stock: realStock,
              buyPrice: 0
            }
          ];
        } else {
          productBatches = [];
        }
      } else if (realStock < 0 && !productBatches.some((b) => b.batchNumber === "PENDING-RECON")) {
        productBatches = [
          ...productBatches,
          {
            id: `deficit-${lp.id}`,
            batchNumber: "PENDING-RECON",
            branchId: selectedBranchId,
            expiryDate: "(Defisit / Rekon)",
            stock: realStock,
            buyPrice: 0
          }
        ];
      }

      const item: Product = {
        id: lp.id,
        sku: lp.sku,
        barcode: lp.barcode || "",
        name: lp.name,
        genericName: lp.activeSubstance || undefined,
        imageUrl: lp.imageUrl || null,
        composition: lp.composition || "",
        dosageForm: lp.dosageForm || "",
        sideEffects: lp.sideEffects || "",
        categoryId: "cat-1",
        categoryName: "Obat Bebas & Terbatas",
        drugClass: (lp.drugClass as any) || "OTC",
        requiresPrescription: lp.drugClass === "ETHICAL" || lp.drugClass === "KERAS",
        isConsignment: Boolean(lp.isConsignment),
        manufacturer: "Generik",
        baseUnit: lp.baseUnit,
        defaultPurchaseUnit: lp.defaultPurchaseUnit || undefined,
        referenceBuyPriceBase: Number(lp.referenceBuyPriceBase || 0),
        totalStock: realStock,
        systemStock: realStock,
        description: lp.description || "",
        indication: lp.indications || "",
        dosage: lp.defaultDosage || "",
        units: (() => {
          const sellableUnits = (lp.units || []).filter((u) => u.isSellable !== false);
          const activeUnits = sellableUnits.length > 0 ? sellableUnits : lp.units || [];
          return activeUnits.map((u) => ({
            unit: u.unitName,
            multiplier: u.conversionFactor,
            buyPrice: Number(u.buyPrice || 0),
            isSellable: u.isSellable !== false,
            isPurchaseUnit: Boolean(u.isPurchaseUnit),
            prices: {
              general: Math.round(Number(u.salePriceGeneral || 0)),
              prescription: Math.round(Number(u.salePriceResep || u.salePriceGeneral || 0)),
              wholesale: Math.round(Number(u.salePriceGrosir || u.salePriceGeneral || 0)),
              delivery: Math.round(Number(u.salePriceDelivery || u.salePriceGeneral || 0)),
              member: Math.round(Number(u.salePriceMember || u.salePriceGeneral || 0))
            }
          }));
        })(),
        batches: productBatches
      };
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
          baseUnit: p.baseUnit,
          defaultPurchaseUnit: p.defaultPurchaseUnit || null,
          referenceBuyPriceBase: Number(p.referenceBuyPriceBase || 0),
          isConsignment: Boolean(p.isConsignment),
          isActive: p.isActive,
          units: p.units || [],
          updatedAt: new Date().toISOString()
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
