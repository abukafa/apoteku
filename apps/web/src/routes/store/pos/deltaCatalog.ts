import type { Product } from "./types";

export interface DeltaSyncPayload {
  serverTimestamp?: string;
  affectedProductIds?: string[];
  deletedProductIds?: string[];
  updatedProducts?: any[];
  updatedStocks?: Array<{
    productId: string;
    locationId: string;
    totalQtyBase: number;
    unbatchedQtyBase: number;
    updatedAt?: string;
  }>;
  updatedBatches?: Array<{
    productId: string;
    locationId: string;
    batchId: string;
    batchNo?: string | null;
    expiredDate?: string | null;
    qtyBase: number;
    buyPrice: number;
    updatedAt?: string;
  }>;
}

export function mapProductBatchesForUi(
  productId: string,
  selectedBranchId: string,
  rawBatches:
    | Array<{
        batchId: string;
        batchNo?: string | null;
        expiredDate?: string | null;
        qtyBase: number;
        buyPrice: number;
      }>
    | undefined,
  realStock: number
) {
  let productBatches = (rawBatches || []).map((b) => ({
    id: b.batchId,
    batchNumber: b.batchNo || "NON-BATCH",
    branchId: selectedBranchId,
    expiryDate: b.expiredDate || "",
    stock: Number(b.qtyBase || 0),
    buyPrice: Number(b.buyPrice || 0)
  }));

  if (productBatches.length === 0) {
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
          id: `deficit-${productId}`,
          batchNumber: "PENDING-RECON",
          branchId: selectedBranchId,
          expiryDate: "(Defisit / Rekon)",
          stock: realStock,
          buyPrice: 0
        }
      ];
    }
  } else if (realStock < 0 && !productBatches.some((b) => b.batchNumber === "PENDING-RECON")) {
    productBatches = [
      ...productBatches,
      {
        id: `deficit-${productId}`,
        batchNumber: "PENDING-RECON",
        branchId: selectedBranchId,
        expiryDate: "(Defisit / Rekon)",
        stock: realStock,
        buyPrice: 0
      }
    ];
  }

  return productBatches;
}

export function formatCatalogProduct(
  lp: any,
  selectedBranchId: string,
  rawBatches: any[] | undefined,
  realStock: number
): Product {
  const sellableUnits = (lp.units || []).filter((u: any) => u.isSellable !== false);
  const activeUnits = sellableUnits.length > 0 ? sellableUnits : lp.units || [];

  return {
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
    productType: lp.productType || "REGULAR",
    totalStock: realStock,
    systemStock: realStock,
    description: lp.description || "",
    indication: lp.indications || "",
    dosage: lp.defaultDosage || "",
    units: activeUnits.map((u: any) => ({
      unit: u.unitName,
      multiplier: Number(u.conversionFactor || 1),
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
    })),
    batches: mapProductBatchesForUi(lp.id, selectedBranchId, rawBatches, realStock)
  };
}

/**
 * Terapkan hasil sync-delta ke memori katalog POS tanpa mengganggu item yang tidak berubah.
 */
export function applyDeltaToCatalog(
  currentProducts: Product[],
  selectedBranchId: string,
  delta: DeltaSyncPayload
): {
  allCatalogProducts: Product[];
  productMap: Map<string, Product>;
  changedProductIds: string[];
} {
  const deletedSet = new Set(delta.deletedProductIds || []);
  const updatedProductById = new Map<string, any>();
  for (const p of delta.updatedProducts || []) {
    if (p?.id) updatedProductById.set(p.id, p);
  }

  const stocksByProdId = new Map<string, number>();
  for (const s of delta.updatedStocks || []) {
    stocksByProdId.set(s.productId, (stocksByProdId.get(s.productId) || 0) + Number(s.totalQtyBase || 0));
  }

  const batchesByProdId = new Map<string, NonNullable<DeltaSyncPayload["updatedBatches"]>>();
  for (const b of delta.updatedBatches || []) {
    const arr = batchesByProdId.get(b.productId) || [];
    arr.push(b);
    batchesByProdId.set(b.productId, arr);
  }

  const touchedIdSet = new Set<string>([
    ...(delta.affectedProductIds || []),
    ...deletedSet,
    ...updatedProductById.keys(),
    ...stocksByProdId.keys(),
    ...batchesByProdId.keys()
  ]);

  if (touchedIdSet.size === 0) {
    const productMap = new Map<string, Product>(currentProducts.map((p) => [p.id, p]));
    return { allCatalogProducts: currentProducts, productMap, changedProductIds: [] };
  }

  const nextProducts: Product[] = [];
  const handledIds = new Set<string>();

  for (const existing of currentProducts) {
    if (deletedSet.has(existing.id)) {
      handledIds.add(existing.id);
      continue;
    }

    if (!touchedIdSet.has(existing.id)) {
      nextProducts.push(existing);
      handledIds.add(existing.id);
      continue;
    }

    const serverProd = updatedProductById.get(existing.id);
    const hasStockSnapshot = stocksByProdId.has(existing.id) || Boolean(delta.affectedProductIds?.includes(existing.id));
    const hasBatchSnapshot = batchesByProdId.has(existing.id) || Boolean(delta.affectedProductIds?.includes(existing.id));

    const realStock = hasStockSnapshot ? (stocksByProdId.get(existing.id) ?? 0) : (existing.totalStock ?? 0);
    const rawBatches = hasBatchSnapshot
      ? (batchesByProdId.get(existing.id) || [])
      : existing.batches.map((eb) => ({
          batchId: eb.id,
          batchNo: eb.batchNumber,
          expiredDate: eb.expiryDate,
          qtyBase: eb.stock,
          buyPrice: eb.buyPrice
        }));

    if (serverProd) {
      nextProducts.push(formatCatalogProduct(serverProd, selectedBranchId, rawBatches, realStock));
    } else {
      nextProducts.push({
        ...existing,
        totalStock: realStock,
        systemStock: realStock,
        batches: mapProductBatchesForUi(existing.id, selectedBranchId, rawBatches, realStock)
      });
    }
    handledIds.add(existing.id);
  }

  for (const [id, serverProd] of updatedProductById.entries()) {
    if (handledIds.has(id) || deletedSet.has(id)) continue;
    const realStock = stocksByProdId.get(id) ?? 0;
    const rawBatches = batchesByProdId.get(id) || [];
    nextProducts.push(formatCatalogProduct(serverProd, selectedBranchId, rawBatches, realStock));
  }

  const productMap = new Map<string, Product>(nextProducts.map((p) => [p.id, p]));
  return {
    allCatalogProducts: nextProducts,
    productMap,
    changedProductIds: Array.from(touchedIdSet)
  };
}
