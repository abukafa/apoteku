import { schema } from "@apoteku/db";
import { eq } from "drizzle-orm";
import {
  calculatePriceGrowth,
  calculateProportionalSalePrices
} from "@apoteku/core";

export interface SyncPurchaseItemCatalogPricesParams {
  productId: string;
  invoiceUnitName: string;
  conversionFactor: number;
  buyPrice: number;
  priceGrowthAmount: number;
  updateCatalogHna: boolean;
  updateSalePriceByMargin: boolean;
  prodUnits: Array<typeof schema.productUnits.$inferSelect>;
}

export interface SyncPurchaseItemCatalogPricesResult {
  priceGrowthAmount: number;
  priceGrowthPercent: number;
  newCatalogBuyPrice: number;
  hnaUpdated: boolean;
  salePriceUpdated: boolean;
}

/**
 * Menghitung Grow Harga / Grow (%) untuk item faktur pembelian dan — HANYA jika
 * updateCatalogHna === true — menyinkronkan HNA baru ke products.referenceBuyPriceBase
 * serta product_units.buyPrice (dan opsional menyesuaikan 5 tier HJA mempertahankan margin lama).
 *
 * Nilai faktur / hutang PBF / HPP batch TIDAK disentuh fungsi ini agar akuntansi tetap akurat.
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
    priceGrowthAmount,
    updateCatalogHna,
    updateSalePriceByMargin,
    prodUnits
  } = params;

  const growth = calculatePriceGrowth(buyPrice, priceGrowthAmount);

  if (!updateCatalogHna || growth.newCatalogHna <= 0) {
    return {
      priceGrowthAmount: growth.growPrice,
      priceGrowthPercent: growth.growPercent,
      newCatalogBuyPrice: growth.newCatalogHna,
      hnaUpdated: false,
      salePriceUpdated: false
    };
  }

  const safeFactor = Math.max(1, Number(conversionFactor) || 1);
  const newCatalogCostPerBase = growth.newCatalogHna / safeFactor;

  await tx
    .update(schema.products)
    .set({
      referenceBuyPriceBase: String(newCatalogCostPerBase),
      updatedAt: new Date()
    })
    .where(eq(schema.products.id, productId));

  const invoiceUnitUpper = String(invoiceUnitName || "").trim().toUpperCase();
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
    priceGrowthAmount: growth.growPrice,
    priceGrowthPercent: growth.growPercent,
    newCatalogBuyPrice: growth.newCatalogHna,
    hnaUpdated: true,
    salePriceUpdated: anySalePriceUpdated
  };
}
