/**
 * Stock Opname & Inventory Control Calculations
 */

export interface StockDiscrepancyResult {
  systemQty: number;
  actualQty: number;
  differenceQty: number;
  costPerUnit: number;
  valueDifference: number;
  status: "LOSS" | "GAIN" | "MATCH";
}

/**
 * Menghitung selisih fisik stok opname dan nilai finansial selisih
 */
export function calculateStockDifference(
  systemQty: number,
  actualQty: number,
  costPerUnit: number = 0
): StockDiscrepancyResult {
  const sys = Number.isFinite(systemQty) ? systemQty : 0;
  const act = Math.max(0, Number.isFinite(actualQty) ? actualQty : 0);
  const cost = Math.max(0, Number.isFinite(costPerUnit) ? costPerUnit : 0);

  const differenceQty = act - sys;
  const valueDifference = Math.round(differenceQty * cost);

  const status: "LOSS" | "GAIN" | "MATCH" =
    differenceQty < 0 ? "LOSS" : differenceQty > 0 ? "GAIN" : "MATCH";

  return {
    systemQty: sys,
    actualQty: act,
    differenceQty,
    costPerUnit: cost,
    valueDifference,
    status
  };
}

/**
 * Menghitung Reorder Point (ROP) / Batas Minimum Stok untuk Pemesanan SP
 * Rumus: (Rata-rata Konsumsi Harian * Lead Time Hari) + Safety Stock
 */
export function calculateReorderPoint(
  avgDailyUsage: number,
  leadTimeDays: number,
  safetyStockDays: number = 2
): number {
  const usage = Math.max(0, avgDailyUsage || 0);
  const leadTime = Math.max(1, leadTimeDays || 1);
  const safetyDays = Math.max(0, safetyStockDays || 0);

  const leadTimeDemand = usage * leadTime;
  const safetyStock = usage * safetyDays;

  return Math.ceil(leadTimeDemand + safetyStock);
}

export interface InventoryValuationBatchInput {
  batchNumber?: string | null;
  stock?: number | null;
  buyPrice?: number | null;
}

export interface InventoryValuationProductInput {
  productType?: string | null;
  referenceBuyPriceBase?: number | null;
  buyPrice?: number | null;
  systemStock?: number | null;
  totalStock?: number | null;
  unbatchedDeficit?: number | null;
  batches?: readonly InventoryValuationBatchInput[] | null;
}

/**
 * Menghitung total nilai inventori (HPP) berbasis stok riil fisik per batch:
 * - Mengecualikan item virtual/non-fisik (`BUNDLE`, `SERVICE`, `PAKET-BUNDLE`, `PENDING-RECON`).
 * - Tidak memakai fallback angka palsu (mis. || 500): batch dengan `buyPrice = 0` fallback ke
 *   `referenceBuyPriceBase` / `buyPrice` produk, lalu `0`.
 * - Mengurangi nilai defisit (`unbatchedDeficit` atau saldo sistem negatif) agar valuasi HPP
 *   konsisten dengan saldo stok bersih cabang.
 */
export function calculateTotalInventoryValuation(
  products: readonly InventoryValuationProductInput[]
): number {
  let total = 0;

  for (const p of products || []) {
    if (!p) continue;
    const pType = String(p.productType || "REGULAR").toUpperCase();
    if (pType === "BUNDLE" || pType === "SERVICE") continue;

    const fallbackCost = Math.max(
      0,
      Number(p.referenceBuyPriceBase ?? p.buyPrice ?? 0) || 0
    );

    const batches = Array.isArray(p.batches) ? p.batches : [];
    let productValue = 0;
    for (const b of batches) {
      if (!b) continue;
      const bNo = String(b.batchNumber || "").trim().toUpperCase();
      if (bNo === "PAKET-BUNDLE" || bNo === "PENDING-RECON") continue;

      const qty = Number(b.stock || 0);
      if (qty <= 0) continue;

      const batchCost = Number(b.buyPrice || 0);
      const unitCost = batchCost > 0 ? batchCost : fallbackCost;
      productValue += qty * unitCost;
    }

    const explicitDeficit = Math.max(0, Number(p.unbatchedDeficit || 0) || 0);
    const sysStock =
      typeof p.systemStock === "number"
        ? p.systemStock
        : typeof p.totalStock === "number"
          ? p.totalStock
          : 0;
    const negativeDeficit = sysStock < 0 ? Math.abs(sysStock) : 0;
    const effectiveDeficit = Math.max(explicitDeficit, negativeDeficit);

    if (effectiveDeficit > 0) {
      productValue -= effectiveDeficit * fallbackCost;
    }

    total += productValue;
  }

  return Math.round(total);
}

export type StockSwapHppMode = "TARGET" | "SOURCE";

export interface StockSwapValuationInput {
  qtyBase: number;
  sourceBuyPrice: number;
  targetBuyPrice: number;
  hppMode?: StockSwapHppMode;
}

export interface StockSwapValuationResult {
  hppMode: StockSwapHppMode;
  sourceCostPerUnit: number;
  effectiveInflowCostPerUnit: number;
  outflowTotalValue: number;
  inflowTotalValue: number;
  varianceValue: number;
}

/**
 * Menghitung valuasi keluar/masuk serta selisih varian HPP saat Tukar Stok antar SKU:
 * - Mode "TARGET": stok tujuan memakai HPP tujuan (bila > 0), selisih modal dicatat di `varianceValue`.
 * - Mode "SOURCE": stok tujuan mewarisi HPP sumber (nol selisih varian untuk salah scan/obat setara).
 */
export function calculateStockSwapValuation(
  input: StockSwapValuationInput
): StockSwapValuationResult {
  const qty = Math.max(0, Number(input.qtyBase || 0) || 0);
  const sourceCostPerUnit = Math.max(0, Number(input.sourceBuyPrice || 0) || 0);
  const targetRefCost = Math.max(0, Number(input.targetBuyPrice || 0) || 0);
  const requestedMode: StockSwapHppMode = input.hppMode === "SOURCE" ? "SOURCE" : "TARGET";

  const effectiveInflowCostPerUnit =
    requestedMode === "TARGET" && targetRefCost > 0 ? targetRefCost : sourceCostPerUnit;

  const outflowTotalValue = Math.round(qty * sourceCostPerUnit);
  const inflowTotalValue = Math.round(qty * effectiveInflowCostPerUnit);

  return {
    hppMode: requestedMode === "TARGET" && targetRefCost > 0 ? "TARGET" : "SOURCE",
    sourceCostPerUnit,
    effectiveInflowCostPerUnit,
    outflowTotalValue,
    inflowTotalValue,
    varianceValue: inflowTotalValue - outflowTotalValue
  };
}

