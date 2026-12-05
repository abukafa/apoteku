import type { CustomerReturnRecord, SupplierReturnRecord } from "./types";

export function calculateEligibleProducts(
  returCategory: "PENJUALAN" | "PEMBELIAN",
  selectedSaleInvoice: any,
  selectedPurchaseItems: any[],
  masterProducts: any[],
  products: any[]
) {
  if (returCategory === "PENJUALAN" && selectedSaleInvoice?.items?.length) {
    const activeSaleItems = selectedSaleInvoice.items.filter(
      (item: any) => !item.isVoided && Number(item.qty ?? item.quantity ?? 0) > 0 && Number(item.subtotal ?? 0) > 0
    );
    return activeSaleItems.map((item: any) => {
      const master =
        masterProducts.find((p: any) => p.id === item.productId || p.name === item.productName) ||
        products.find((p: any) => p.id === item.productId || p.name === item.productName);

      let itemUnits =
        master?.units && Array.isArray(master.units) && master.units.length > 0
          ? master.units
          : [
              {
                unitName: item.unit || "TABLET",
                conversionFactor: 1,
                salePriceGeneral: Number(item.price || item.unitPrice || 0)
              }
            ];

      const hasPurchasedUnit = itemUnits.some(
        (u: any) => (u.unitName || u.unit)?.toUpperCase() === (item.unit || "").toUpperCase()
      );
      if (!hasPurchasedUnit && item.unit) {
        itemUnits = [
          ...itemUnits,
          {
            unitName: item.unit,
            conversionFactor: 1,
            salePriceGeneral: Number(item.price || item.unitPrice || 0)
          }
        ];
      }

      const purchasedUnitInfo = itemUnits.find(
        (u: any) => (u.unitName || u.unit)?.toUpperCase() === (item.unit || "").toUpperCase()
      );
      const factorPurchased = Number(purchasedUnitInfo?.conversionFactor) || 1;
      const itemPurchasedQty = Number(item.qty ?? item.quantity ?? 1);
      const purchasedQtyBase = itemPurchasedQty * factorPurchased;

      return {
        id: item.productId,
        name: item.productName,
        sku: master?.sku || item.productId?.slice(0, 8),
        stock: itemPurchasedQty,
        purchasedQty: itemPurchasedQty,
        purchasedUnit: item.unit,
        purchasedQtyBase,
        baseUnit: master?.baseUnit || item.unit || "PCS",
        batchNo: item.batchNo || "BATCH-REG",
        price: Number(item.price || item.unitPrice || 0),
        units: itemUnits
      };
    });
  }

  if (returCategory === "PEMBELIAN" && selectedPurchaseItems.length > 0) {
    return selectedPurchaseItems.map((item: any) => {
      const master =
        masterProducts.find((p: any) => p.id === item.productId || p.name === item.productName) ||
        products.find((p: any) => p.id === item.productId || p.name === item.productName);

      let itemUnits =
        master?.units && Array.isArray(master.units) && master.units.length > 0
          ? master.units
          : [
              {
                unitName: item.unit || "BOX",
                conversionFactor: 1,
                buyPrice: Number(item.hna || item.buyPrice || 0)
              }
            ];

      const hasPurchasedUnit = itemUnits.some(
        (u: any) => (u.unitName || u.unit)?.toUpperCase() === (item.unit || "").toUpperCase()
      );
      if (!hasPurchasedUnit && item.unit) {
        itemUnits = [
          ...itemUnits,
          {
            unitName: item.unit,
            conversionFactor: 1,
            buyPrice: Number(item.hna || item.buyPrice || 0)
          }
        ];
      }

      const purchasedUnitInfo = itemUnits.find(
        (u: any) => (u.unitName || u.unit)?.toUpperCase() === (item.unit || "").toUpperCase()
      );
      const factorPurchased = Number(purchasedUnitInfo?.conversionFactor) || 1;
      const purchasedQtyBase = Number(item.qty || 1) * factorPurchased;

      return {
        id: item.productId,
        name: item.productName,
        sku: master?.sku || item.productId?.slice(0, 8),
        stock: Number(item.qty || 1),
        purchasedQty: Number(item.qty || 1),
        purchasedUnit: item.unit,
        purchasedQtyBase,
        baseUnit: master?.baseUnit || item.unit || "BOX",
        batchNo: item.batchNo || "BATCH-REG",
        price: Number(item.hna || item.buyPrice || 0),
        units: itemUnits
      };
    });
  }

  const sourceList = masterProducts.length > 0 ? masterProducts : products;
  return sourceList.map((p: any) => ({
    ...p,
    purchasedQty: undefined,
    purchasedQtyBase: undefined,
    price: Number(
      p.units?.[0]?.salePriceGeneral ??
      p.sellPrice ??
      p.referenceBuyPriceBase ??
      0
    )
  }));
}

export function calculateMaxAllowedQty(
  productName: string,
  unit: string,
  eligibleProducts: any[]
): number | undefined {
  const found = eligibleProducts.find((p: any) => p.name === productName);
  if (!found) return undefined;
  if (found.purchasedQtyBase !== undefined) {
    const currentUnitInfo = found.units?.find(
      (u: any) => (u.unitName || u.unit || u.name)?.toUpperCase() === (unit || "").toUpperCase()
    );
    const currentFactor = Number(currentUnitInfo?.conversionFactor) || 1;
    return Math.floor(found.purchasedQtyBase / currentFactor);
  }
  return found.purchasedQty;
}

export function calculateAvailableUnits(
  productName: string,
  eligibleProducts: any[],
  masterProducts: any[],
  products: any[]
): string[] {
  const found =
    eligibleProducts.find((p: any) => p.name === productName) ||
    masterProducts.find((p: any) => p.name === productName) ||
    products.find((p: any) => p.name === productName);

  if (found && Array.isArray(found.units) && found.units.length > 0) {
    const list = found.units
      .map((u: any) => u.unitName || u.unit || u.name)
      .filter((u: any): u is string => typeof u === "string" && u.trim().length > 0);
    if (list.length > 0) {
      return Array.from(new Set(list));
    }
  }
  if (found?.baseUnit) {
    return [found.baseUnit];
  }
  return ["TABLET", "STRIP", "BOX", "BOTOL", "KAPLET"];
}

export function filterCustomerReturns(
  items: CustomerReturnRecord[],
  searchQuery: string,
  statusFilter: "ALL" | "PENDING" | "APPROVED"
): CustomerReturnRecord[] {
  const q = searchQuery.toLowerCase().trim();
  return items.filter((r) => {
    if (statusFilter !== "ALL" && r.status !== statusFilter) return false;
    if (!q) return true;
    return (
      r.returnNumber.toLowerCase().includes(q) ||
      r.originalTrx.toLowerCase().includes(q) ||
      r.customerName.toLowerCase().includes(q) ||
      r.productName.toLowerCase().includes(q)
    );
  });
}

export function filterSupplierReturns(
  items: SupplierReturnRecord[],
  pbfSearchQuery: string,
  statusFilter: "ALL" | "QUARANTINED" | "SENT_TO_SUPPLIER" | "RESOLVED"
): SupplierReturnRecord[] {
  const q = pbfSearchQuery.toLowerCase().trim();
  return items.filter((r) => {
    if (statusFilter !== "ALL" && r.status !== statusFilter) return false;
    if (!q) return true;
    return (
      r.returnNumber.toLowerCase().includes(q) ||
      r.invoiceRef.toLowerCase().includes(q) ||
      r.supplierName.toLowerCase().includes(q) ||
      r.productName.toLowerCase().includes(q)
    );
  });
}

export function computeUnitPriceForUnit(
  found: any,
  unitName: string,
  category: "PENJUALAN" | "PEMBELIAN"
): number {
  if (!found || !Array.isArray(found.units) || found.units.length === 0) {
    return category === "PENJUALAN"
      ? Number(found?.price ?? found?.sellPrice ?? 10000)
      : Number(found?.price ?? found?.hna ?? 10000);
  }

  const matchUnit = found.units.find(
    (u: any) => (u.unitName || u.unit || u.name)?.toUpperCase() === unitName.toUpperCase()
  );

  if (!matchUnit) {
    return category === "PENJUALAN"
      ? Number(found?.price ?? found?.sellPrice ?? 10000)
      : Number(found?.price ?? found?.hna ?? 10000);
  }

  if (category === "PENJUALAN") {
    let price = Number(matchUnit.salePriceGeneral ?? matchUnit.price ?? 0);
    if (price <= 0 && found.price) {
      const baseFactor = Number(found.purchasedQtyBase ? (found.purchasedQtyBase / (found.purchasedQty || 1)) : 1);
      price = Math.round((Number(found.price) * (Number(matchUnit.conversionFactor) || 1)) / (baseFactor || 1));
    }
    return price > 0 ? price : 10000;
  } else {
    let price = Number(matchUnit.buyPrice ?? matchUnit.hna ?? 0);
    if (price <= 0 && found.price) {
      const baseFactor = Number(found.purchasedQtyBase ? (found.purchasedQtyBase / (found.purchasedQty || 1)) : 1);
      price = Math.round((Number(found.price) * (Number(matchUnit.conversionFactor) || 1)) / (baseFactor || 1));
    }
    return price > 0 ? price : 10000;
  }
}
