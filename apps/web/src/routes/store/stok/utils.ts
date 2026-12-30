import type { FormProductUnit, OpnameAdjustmentRecord, OpnameDiscrepancySummary } from "./types";
import { evaluateExpiryStatus, type ExpiryColorLevel } from "@apoteku/core";

export const DEFAULT_STOK_CATEGORIES = [
  { id: "ALL", name: "Semua Kategori" },
  { id: "cat-1", name: "Obat Bebas & Alkes" },
  { id: "cat-2", name: "Obat Bebas Terbatas" },
  { id: "cat-3", name: "Obat Keras" },
  { id: "cat-4", name: "Narkotika & Psikotropika" },
  { id: "cat-5", name: "Herbal & Suplemen" }
];

export function calcMarginPercent(price: number, cost: number): number {
  const c = Number(cost || 0);
  const p = Number(price || 0);
  if (c <= 0) return 0;
  const m = ((p - c) / c) * 100;
  return Math.round(m * 10) / 10;
}

export function calcPriceFromMargin(cost: number, margin: number | undefined): number {
  const c = Number(cost || 0);
  if (c <= 0) return 0;
  const m = Number(margin || 0);
  return Math.max(0, Math.round(c * (1 + m / 100)));
}

export function initUnitMargins(u: FormProductUnit): void {
  const cost = Number(u.buyPrice || 0);
  u.marginGeneral = calcMarginPercent(u.salePriceGeneral, cost);
  u.marginResep = calcMarginPercent(u.salePriceResep, cost);
  u.marginMember = calcMarginPercent(u.salePriceMember, cost);
  u.marginGrosir = calcMarginPercent(u.salePriceGrosir, cost);
}

export function handleMarginInput(
  u: FormProductUnit,
  tier: "general" | "resep" | "member" | "grosir",
  rawVal: string | number
): void {
  const val = rawVal === "" ? undefined : Number(rawVal);
  if (tier === "general") {
    u.marginGeneral = val;
    if (val !== undefined && !Number.isNaN(val)) u.salePriceGeneral = calcPriceFromMargin(u.buyPrice, val);
  } else if (tier === "resep") {
    u.marginResep = val;
    if (val !== undefined && !Number.isNaN(val)) u.salePriceResep = calcPriceFromMargin(u.buyPrice, val);
  } else if (tier === "member") {
    u.marginMember = val;
    if (val !== undefined && !Number.isNaN(val)) u.salePriceMember = calcPriceFromMargin(u.buyPrice, val);
  } else if (tier === "grosir") {
    u.marginGrosir = val;
    if (val !== undefined && !Number.isNaN(val)) u.salePriceGrosir = calcPriceFromMargin(u.buyPrice, val);
  }
}

export function handlePriceInput(
  u: FormProductUnit,
  tier: "general" | "resep" | "member" | "grosir",
  rawVal: string | number
): void {
  const p = Math.max(0, Math.round(Number(rawVal) || 0));
  const cost = Number(u.buyPrice || 0);
  if (tier === "general") {
    u.salePriceGeneral = p;
    u.marginGeneral = calcMarginPercent(p, cost);
  } else if (tier === "resep") {
    u.salePriceResep = p;
    u.marginResep = calcMarginPercent(p, cost);
  } else if (tier === "member") {
    u.salePriceMember = p;
    u.marginMember = calcMarginPercent(p, cost);
  } else if (tier === "grosir") {
    u.salePriceGrosir = p;
    u.marginGrosir = calcMarginPercent(p, cost);
  }
}

export function handleBuyPriceInput(u: FormProductUnit, rawVal: string | number): void {
  const cost = Math.max(0, Math.round(Number(rawVal) || 0));
  u.buyPrice = cost;
  if (u.marginGeneral !== undefined && !Number.isNaN(u.marginGeneral)) {
    u.salePriceGeneral = calcPriceFromMargin(cost, u.marginGeneral);
  } else {
    u.marginGeneral = calcMarginPercent(u.salePriceGeneral, cost);
  }
  if (u.marginResep !== undefined && !Number.isNaN(u.marginResep)) {
    u.salePriceResep = calcPriceFromMargin(cost, u.marginResep);
  } else {
    u.marginResep = calcMarginPercent(u.salePriceResep, cost);
  }
  if (u.marginMember !== undefined && !Number.isNaN(u.marginMember)) {
    u.salePriceMember = calcPriceFromMargin(cost, u.marginMember);
  } else {
    u.marginMember = calcMarginPercent(u.salePriceMember, cost);
  }
  if (u.marginGrosir !== undefined && !Number.isNaN(u.marginGrosir)) {
    u.salePriceGrosir = calcPriceFromMargin(cost, u.marginGrosir);
  } else {
    u.marginGrosir = calcMarginPercent(u.salePriceGrosir, cost);
  }
}

export function getProductTotalStock(p: any): number {
  if (!p) return 0;
  if (typeof p.systemStock === "number") return p.systemStock;
  if (typeof p.totalStock === "number") return p.totalStock;
  if (!Array.isArray(p.batches)) return 0;
  return p.batches.reduce((acc: number, b: any) => acc + (Number(b.stock) || 0), 0);
}

export function formatNowTimestamp(): string {
  const now = new Date();
  const yyyy = now.getFullYear();
  const mm = String(now.getMonth() + 1).padStart(2, "0");
  const dd = String(now.getDate()).padStart(2, "0");
  const hh = String(now.getHours()).padStart(2, "0");
  const min = String(now.getMinutes()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd} ${hh}:${min}`;
}

export function getReasonLabel(reason: OpnameAdjustmentRecord["reasonType"]): string {
  switch (reason) {
    case "STOCK_OPNAME":
      return "Opname Rutin";
    case "DAMAGED":
      return "Rusak / Pecah";
    case "EXPIRED":
      return "Kadaluarsa (ED)";
    case "DISCREPANCY":
      return "Koreksi Selisih";
  }
}

export function getExpiryLevelClasses(level: ExpiryColorLevel): {
  card: string;
  badge: string;
  edText: string;
  pill: string;
} {
  if (level === "red") {
    return {
      card: "border-rose-200 bg-rose-50/45",
      badge: "bg-rose-100 text-rose-700 border-rose-200",
      edText: "text-rose-700",
      pill: "bg-rose-50 text-rose-700 border-rose-200"
    };
  }
  if (level === "yellow") {
    return {
      card: "border-amber-200 bg-amber-50/35",
      badge: "bg-amber-100 text-amber-800 border-amber-200",
      edText: "text-amber-700",
      pill: "bg-amber-50 text-amber-700 border-amber-200"
    };
  }
  return {
    card: "border-emerald-200 bg-emerald-50/30",
    badge: "bg-emerald-100 text-emerald-700 border-emerald-200",
    edText: "text-emerald-700",
    pill: "bg-white text-emerald-700 border-emerald-200"
  };
}

export function buildProductUnitsPayload(formProdUnits: FormProductUnit[]) {
  const hasPurchaseFlag = formProdUnits.some((u) => Boolean(u.isPurchaseUnit));
  const unitsPayload = formProdUnits.map((u, idx) => ({
    unitName: (u.unitName || "").trim().toUpperCase() || (idx === 0 ? "TABLET" : "STRIP"),
    conversionFactor: idx === 0 ? 1 : Math.max(2, Number(u.conversionFactor) || 2),
    buyPrice: Math.max(0, Math.round(Number(u.buyPrice) || 0)),
    salePriceGeneral: Math.max(0, Math.round(Number(u.salePriceGeneral) || 0)),
    salePriceResep: Math.max(0, Math.round(Number(u.salePriceResep) || 0)),
    salePriceMember: Math.max(0, Math.round(Number(u.salePriceMember ?? u.salePriceGrosir) || 0)),
    salePriceGrosir: Math.max(0, Math.round(Number(u.salePriceGrosir) || 0)),
    salePriceDelivery: Math.max(0, Math.round(Number(u.salePriceGeneral) || 0)),
    isBaseUnit: idx === 0,
    isSellable: idx === 0 ? true : u.isSellable !== false,
    isPurchaseUnit: hasPurchaseFlag ? Boolean(u.isPurchaseUnit) : idx === (formProdUnits.length > 1 ? formProdUnits.length - 1 : 0)
  }));

  const primaryPurchaseUnit =
    unitsPayload.find((u) => u.isPurchaseUnit)?.unitName || unitsPayload[0].unitName;

  const mappedUnitsForMemory = unitsPayload.map((u) => ({
    unit: u.unitName,
    multiplier: u.conversionFactor,
    buyPrice: u.buyPrice,
    isSellable: u.isSellable,
    isPurchaseUnit: u.isPurchaseUnit,
    prices: {
      general: u.salePriceGeneral,
      prescription: u.salePriceResep,
      member: u.salePriceMember,
      wholesale: u.salePriceGrosir,
      delivery: u.salePriceDelivery
    }
  }));

  return { unitsPayload, primaryPurchaseUnit, mappedUnitsForMemory };
}

export function parseOpnameHistoryDocs(data: any[]): {
  committed: OpnameAdjustmentRecord[];
  pending: any[];
} {
  const committed: OpnameAdjustmentRecord[] = [];
  const pending: any[] = [];

  for (const doc of data) {
    if (doc.status === "PENDING" || doc.status === "RECOUNT_REQUESTED") {
      pending.push(doc);
    } else if (doc.status === "COMMITTED") {
      for (const item of (doc.items || [])) {
        committed.push({
          id: item.id || `adj-${doc.id}`,
          docNumber: doc.docNumber,
          date: doc.date,
          branchId: doc.branchId,
          productId: item.productId,
          productName: item.productName,
          sku: item.sku,
          batchId: item.batchId,
          batchNumber: item.batchNumber || "NON-BATCH",
          expiredDate: item.expiredDate || "",
          unit: item.unit,
          systemQty: item.systemQty,
          actualQty: item.actualQty,
          differenceQty: item.differenceQty,
          costPerUnit: item.costPerUnit,
          valueDifference: item.valueDifference,
          reasonType: "STOCK_OPNAME",
          notes: item.notes || doc.reason,
          operator: doc.operator || doc.performedByName || "Petugas Apotek"
        });
      }
    }
  }

  return { committed, pending };
}

export function calcOpnameSummary(branchHistory: OpnameAdjustmentRecord[]): OpnameDiscrepancySummary {
  const lossItems = branchHistory.filter((i) => i.differenceQty < 0);
  const gainItems = branchHistory.filter((i) => i.differenceQty > 0);
  const matchItems = branchHistory.filter((i) => i.differenceQty === 0);
  const totalLossValue = lossItems.reduce((acc, i) => acc + i.valueDifference, 0);
  const totalGainValue = gainItems.reduce((acc, i) => acc + i.valueDifference, 0);
  return {
    totalChecked: branchHistory.length,
    discrepancyCount: lossItems.length + gainItems.length,
    lossCount: lossItems.length,
    gainCount: gainItems.length,
    matchCount: matchItems.length,
    totalLossValue,
    totalGainValue,
    netValueDiff: totalLossValue + totalGainValue
  };
}

export function buildExpiringBatches(products: any[], normalizedExpiryDays: number): any[] {
  return products
    .flatMap((p: any) =>
      (p.batches || []).map((b: any) => ({
        ...b,
        productId: p.id,
        productName: p.name,
        drugClass: p.drugClass,
        baseUnit: p.baseUnit,
        expiryMeta: evaluateExpiryStatus(b.expiryDate, normalizedExpiryDays)
      }))
    )
    .filter(
      (b) =>
        b.batchNumber !== "STOK-AKTIF" &&
        Number(b.stock) > 0 &&
        b.expiryMeta.sisaHari <= normalizedExpiryDays
    )
    .sort((a, b) => a.expiryMeta.sisaHari - b.expiryMeta.sisaHari);
}
