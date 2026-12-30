import { schema } from "@apoteku/db";
import { eq } from "drizzle-orm";
import {
  calculatePriceGrowthFromCatalog,
  calculateProportionalSalePrices
} from "@apoteku/core";

export interface SyncPurchaseItemCatalogPricesParams {
  productId: string;
  invoiceUnitName: string;
  conversionFactor: number;
  buyPrice: number;
  discountPercent?: number;
  discount2Percent?: number;
  updateCatalogHna: boolean;
  updateSalePriceByMargin: boolean;
  prodUnits: Array<typeof schema.productUnits.$inferSelect>;
}

export interface SyncPurchaseItemCatalogPricesResult {
  oldCatalogBuyPrice: number;
  priceGrowthAmount: number;
  priceGrowthPercent: number;
  newCatalogBuyPrice: number;
  hnaUpdated: boolean;
  salePriceUpdated: boolean;
}

/**
 * Menghitung Grow Harga (Rp) dan Grow (%) secara authoritative dari perbandingan:
 *   HNA Beli Netto (buyPrice faktur setelah diskon) vs HNA Katalog Lama (product_units / products.referenceBuyPriceBase).
 *
 * Jika updateCatalogHna === true, langsung menyinkronkan HNA Katalog ke HNA Beli Netto faktur (TANPA double-counting)
 * serta opsional menskalakan 5 tier Harga Jual (HJA) mempertahankan margin % lama.
 */
export async function syncCatalogPricesFromPurchaseItem(
  tx: any,
  params: SyncPurchaseItemCatalogPricesParams
): Promise<SyncPurchaseItemCatalogPricesResult> {
  const {
    productId,
    invoiceUnitName,
    conversionFactor,
    buyPrice,
    discountPercent = 0,
    discount2Percent = 0,
    updateCatalogHna,
    updateSalePriceByMargin,
    prodUnits
  } = params;

  const safeFactor = Math.max(1, Number(conversionFactor) || 1);
  const invoiceUnitUpper = String(invoiceUnitName || "").trim().toUpperCase();

  // Resolusi HNA Katalog Lama secara authoritative dari DB sebelum pembaruan
  const matchedUnit = prodUnits.find(
    (pu) => String(pu.unitName || "").trim().toUpperCase() === invoiceUnitUpper
  );
  let oldCatalogBuyPrice = Number(matchedUnit?.buyPrice || 0);

  if (oldCatalogBuyPrice <= 0) {
    const baseUnitRow = prodUnits.find((pu) => pu.isBaseUnit && Number(pu.buyPrice || 0) > 0);
    if (baseUnitRow) {
      oldCatalogBuyPrice = Math.round(Number(baseUnitRow.buyPrice) * safeFactor);
    } else {
      const [prodRow] = await tx
        .select({ referenceBuyPriceBase: schema.products.referenceBuyPriceBase })
        .from(schema.products)
        .where(eq(schema.products.id, productId))
        .limit(1);
      const refBase = Number(prodRow?.referenceBuyPriceBase || 0);
      if (refBase > 0) {
        oldCatalogBuyPrice = Math.round(refBase * safeFactor);
      }
    }
  }

  const growth = calculatePriceGrowthFromCatalog(
    oldCatalogBuyPrice,
    buyPrice,
    discountPercent,
    discount2Percent
  );

  if (!updateCatalogHna || growth.newCatalogHna <= 0) {
    return {
      oldCatalogBuyPrice,
      priceGrowthAmount: growth.growPrice,
      priceGrowthPercent: growth.growPercent,
      newCatalogBuyPrice: growth.newCatalogHna,
      hnaUpdated: false,
      salePriceUpdated: false
    };
  }

  const newCatalogCostPerBase = growth.newCatalogHna / safeFactor;

  await tx
    .update(schema.products)
    .set({
      referenceBuyPriceBase: String(newCatalogCostPerBase),
      updatedAt: new Date()
    })
    .where(eq(schema.products.id, productId));

  let anySalePriceUpdated = false;

  for (const pu of prodUnits) {
    const puFactor = Math.max(1, Number(pu.conversionFactor || 1));
    const oldUnitBuy = Number(pu.buyPrice || 0);
    const newUnitBuy =
      String(pu.unitName || "").trim().toUpperCase() === invoiceUnitUpper
        ? Math.round(growth.newCatalogHna)
        : Math.round(newCatalogCostPerBase * puFactor);

    const updateSet: Record<string, string> = {
      buyPrice: String(newUnitBuy)
    };

    if (updateSalePriceByMargin && oldUnitBuy > 0 && newUnitBuy > 0) {
      const scaled = calculateProportionalSalePrices(oldUnitBuy, newUnitBuy, {
        salePriceGeneral: Number(pu.salePriceGeneral || 0),
        salePriceResep: Number(pu.salePriceResep || 0),
        salePriceGrosir: Number(pu.salePriceGrosir || 0),
        salePriceDelivery: Number(pu.salePriceDelivery || 0),
        salePriceMember: Number(pu.salePriceMember || 0)
      });

      if (scaled.changed) {
        updateSet.salePriceGeneral = String(scaled.prices.salePriceGeneral);
        updateSet.salePriceResep = String(scaled.prices.salePriceResep);
        updateSet.salePriceGrosir = String(scaled.prices.salePriceGrosir);
        updateSet.salePriceDelivery = String(scaled.prices.salePriceDelivery);
        updateSet.salePriceMember = String(scaled.prices.salePriceMember);
        anySalePriceUpdated = true;
      }
    }

    await tx
      .update(schema.productUnits)
      .set(updateSet)
      .where(eq(schema.productUnits.id, pu.id));
  }

  return {
    oldCatalogBuyPrice,
    priceGrowthAmount: growth.growPrice,
    priceGrowthPercent: growth.growPercent,
    newCatalogBuyPrice: growth.newCatalogHna,
    hnaUpdated: true,
    salePriceUpdated: anySalePriceUpdated
  };
}
