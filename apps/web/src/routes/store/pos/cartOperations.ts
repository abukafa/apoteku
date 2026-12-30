import { selectFefoBatches } from "@apoteku/core";
import type { Product, CartItem, PriceTier, HeldCart } from "./types";
import { getAvailableStock } from "./utils";

export const POS_HELD_CARTS_STORAGE_KEY = "apoteku_pos_held_carts";
export const POS_ACTIVE_WORKSPACE_KEY = "apoteku_pos_active_workspace";

export function allocateBatches(product: Product, requiredUnits: number) {
  if (
    (product as any)?.productType === "SERVICE" ||
    product?.sku === "SYS-JASA" ||
    product?.sku === "SYS-ONGKIR" ||
    product?.sku?.startsWith("SYS-")
  ) {
    return [
      {
        batchId: `service-${product.sku || "jasa"}`,
        batchNumber: "LAYANAN",
        expiryDate: "-",
        quantity: requiredUnits
      }
    ];
  }

  // Transaksi saat stok 0: gunakan batch penampung PENDING-RECON
  if (getAvailableStock(product) <= 0) {
    return [
      {
        batchId: "PENDING-RECON",
        batchNumber: "PENDING-RECON",
        expiryDate: "(Pending)",
        quantity: requiredUnits
      }
    ];
  }

  const toExpSortMs = (exp?: string | null) => {
    if (!exp || exp === "-") return Number.POSITIVE_INFINITY;
    const ms = new Date(exp).getTime();
    return Number.isNaN(ms) ? Number.POSITIVE_INFINITY : ms;
  };

  const candidates = [...product.batches]
    .sort((a, b) => toExpSortMs(a.expiryDate) - toExpSortMs(b.expiryDate))
    .map((b) => ({
      batchId: b.id,
      batchNo: b.batchNumber,
      expiredDate: b.expiryDate,
      qtyBase: b.stock
    }));

  const result = selectFefoBatches(candidates, requiredUnits);
  const allocated = result.batches.map((b) => ({
    batchId: b.batchId,
    batchNumber: b.batchNo || "-",
    expiryDate: b.expiredDate || "-",
    quantity: b.allocatedQtyBase
  }));

  if (result.remainingRequiredBase > 0) {
    allocated.push({
      batchId: "PENDING-RECON",
      batchNumber: "PENDING-RECON",
      expiryDate: "(Pending)",
      quantity: result.remainingRequiredBase
    });
  }

  return allocated;
}

export function buildNewCartItem(
  product: Product,
  unitIndex = 0,
  currentPriceTier: PriceTier = "general",
  customerTypeDropdown: PriceTier = "general",
  defaultTuslah = 1000,
  defaultEmbalase = 500
): CartItem {
  const isServiceItem = Boolean(
    (product as any)?.productType === "SERVICE" ||
    product?.sku === "SYS-JASA" ||
    product?.sku === "SYS-ONGKIR" ||
    String(product?.id || "").startsWith("srv-") ||
    String(product?.id || "").startsWith("service-")
  );
  const isZeroStock = isServiceItem ? false : getAvailableStock(product) <= 0;
  const selectedUnitObj = product.units[unitIndex] || product.units[0];
  const unitPrice = Math.round(selectedUnitObj.prices[currentPriceTier] || selectedUnitObj.prices.general || 0);
  const batchAllocations = allocateBatches(product, selectedUnitObj.multiplier);
  const primaryBatch = batchAllocations[0];
  const isAutoResep = isServiceItem ? false : (customerTypeDropdown === "prescription" || product.requiresPrescription);

  return {
    productId: product.id,
    sku: product.sku,
    name: product.name,
    selectedUnit: selectedUnitObj.unit,
    multiplier: selectedUnitObj.multiplier,
    priceTier: currentPriceTier,
    unitPrice,
    quantity: 1,
    discountPercent: 0,
    discountAmount: 0,
    subtotal: unitPrice,
    batches: batchAllocations,
    isPrescription: isAutoResep,
    isZeroStockPending: isZeroStock,
    dosageInstruction: isServiceItem ? "" : (customerTypeDropdown === "prescription" ? (product.dosage || "3x1 Sehari") : ""),
    selectedBatchNo: isServiceItem ? "LAYANAN" : (isZeroStock ? "PENDING-RECON" : (primaryBatch?.batchNumber || "NON-BATCH")),
    selectedBatchExp: isServiceItem ? "-" : (isZeroStock ? "(Pending)" : (primaryBatch?.expiryDate || "-")),
    tuslahAmount: isAutoResep ? defaultTuslah : 0,
    embalaseAmount: isAutoResep ? defaultEmbalase : 0
  };
}

/**
 * Sinkronkan ulang alokasi batch FEFO setiap kali qty / satuan item keranjang berubah,
 * agar `item.batches` tidak tertinggal pada alokasi awal 1 unit (mencegah pemecahan baris
 * BATCH-REG / unbatched palsu saat checkout padahal saldo batch mencukupi).
 */
export function syncCartItemBatches(item: CartItem, product?: Product | null): void {
  const isServiceItem = Boolean(
    (product as any)?.productType === "SERVICE" ||
    item.sku === "SYS-JASA" ||
    item.sku === "SYS-ONGKIR" ||
    String(item.productId || "").startsWith("srv-") ||
    String(item.productId || "").startsWith("service-")
  );
  if (isServiceItem || !product) return;

  const mult = Math.max(1, Number(item.multiplier || 1));
  const qty = Math.max(0, Number(item.quantity || 0));
  const requiredBase = qty * mult;

  if (requiredBase <= 0 || item.isVoided) {
    item.batches = [];
    return;
  }

  const allocations = allocateBatches(product, requiredBase);
  const primaryBatch = allocations[0];
  const isZeroStock = allocations.length > 0 && allocations.every((b) => b.batchId === "PENDING-RECON");

  item.batches = allocations;
  item.isZeroStockPending = isZeroStock;
  item.selectedBatchNo = isZeroStock ? "PENDING-RECON" : (primaryBatch?.batchNumber || "NON-BATCH");
  item.selectedBatchExp = isZeroStock ? "(Pending)" : (primaryBatch?.expiryDate || "-");
}

export function loadStoredHeldCarts(): HeldCart[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(POS_HELD_CARTS_STORAGE_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch (_) {
    return [];
  }
}

export function saveStoredHeldCarts(carts: HeldCart[]): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(POS_HELD_CARTS_STORAGE_KEY, JSON.stringify(carts));
  } catch (_) {}
}
