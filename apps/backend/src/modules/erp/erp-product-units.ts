export class ProductUnitValidationError extends Error {}

export const roundIdr = (val: unknown): number => {
  const n = Number(val || 0);
  return Number.isFinite(n) && n > 0 ? Math.round(n) : 0;
};

export function normalizeProductUnitsInput(
  rawUnits: any[] | undefined,
  baseUnit: string,
  fallbackPrices: any = {},
  fallbackBuyPriceBase = 0
) {
  const inputList =
    Array.isArray(rawUnits) && rawUnits.length > 0
      ? rawUnits
      : [
          {
            unitName: baseUnit,
            conversionFactor: 1,
            buyPrice: roundIdr(fallbackBuyPriceBase),
            salePriceGeneral: fallbackPrices?.general || 0,
            salePriceResep: fallbackPrices?.prescription || fallbackPrices?.general || 0,
            salePriceGrosir: fallbackPrices?.wholesale || fallbackPrices?.general || 0,
            salePriceDelivery: fallbackPrices?.general || 0,
            salePriceMember: fallbackPrices?.member || fallbackPrices?.wholesale || fallbackPrices?.general || 0,
            isBaseUnit: true,
            isSellable: true,
            isPurchaseUnit: true
          }
        ];

  const seenUnitNames = new Set<string>();
  const seenFactors = new Set<number>();
  const normalizedUnits: Array<{
    unitName: string;
    conversionFactor: number;
    buyPrice: number;
    salePriceGeneral: number;
    salePriceResep: number;
    salePriceGrosir: number;
    salePriceDelivery: number;
    salePriceMember: number;
    isBaseUnit: boolean;
    isSellable: boolean;
    isPurchaseUnit: boolean;
  }> = [];

  for (let i = 0; i < inputList.length; i++) {
    const u = inputList[i];
    const unitName = String(u.unitName || u.unit || (i === 0 ? baseUnit : `UNIT${i + 1}`))
      .trim()
      .toUpperCase();
    if (!unitName) continue;
    if (seenUnitNames.has(unitName)) {
      throw new ProductUnitValidationError(`Nama satuan "${unitName}" terduplikasi dalam 1 produk.`);
    }
    seenUnitNames.add(unitName);

    const factor = i === 0 ? 1 : Math.max(1, Number(u.conversionFactor ?? u.multiplier ?? 1));
    if (i > 0 && factor <= 1) {
      throw new ProductUnitValidationError(`Satuan kemasan "${unitName}" harus memiliki faktor konversi lebih dari 1.`);
    }
    const factorKey = Math.round(factor * 10000);
    if (seenFactors.has(factorKey)) {
      throw new ProductUnitValidationError(
        `Faktor konversi (${factor} ${baseUnit}) pada satuan "${unitName}" duplikat. Setiap satuan kemasan harus memiliki isi berbeda.`
      );
    }
    seenFactors.add(factorKey);

    const gen = roundIdr(u.salePriceGeneral ?? u.prices?.general);
    const resep = roundIdr(u.salePriceResep ?? u.prices?.prescription ?? gen);
    const grosir = roundIdr(u.salePriceGrosir ?? u.prices?.wholesale ?? gen);
    const deliv = roundIdr(u.salePriceDelivery ?? u.prices?.delivery ?? gen);
    const member = roundIdr(u.salePriceMember ?? u.prices?.member ?? grosir);
    const explicitBuy = Number(u.buyPrice);
    const buyPrice =
      Number.isFinite(explicitBuy) && explicitBuy >= 0
        ? Math.round(explicitBuy)
        : Math.round(Math.max(0, fallbackBuyPriceBase) * factor);

    normalizedUnits.push({
      unitName,
      conversionFactor: factor,
      buyPrice,
      salePriceGeneral: gen,
      salePriceResep: resep,
      salePriceGrosir: grosir,
      salePriceDelivery: deliv,
      salePriceMember: member,
      isBaseUnit: i === 0 || Boolean(u.isBaseUnit),
      isSellable: i === 0 ? true : u.isSellable !== false,
      isPurchaseUnit: Boolean(u.isPurchaseUnit)
    });
  }

  if (normalizedUnits.length > 0 && !normalizedUnits.some((u) => u.isPurchaseUnit)) {
    const defaultPurchaseIdx = normalizedUnits.length > 1 ? normalizedUnits.length - 1 : 0;
    normalizedUnits[defaultPurchaseIdx].isPurchaseUnit = true;
  }

  const primaryPurchaseUnit =
    normalizedUnits.find((u) => u.isPurchaseUnit) || normalizedUnits[normalizedUnits.length - 1];
  const baseUnitRow = normalizedUnits[0];
  const derivedRefBuyPriceBase =
    baseUnitRow && baseUnitRow.buyPrice > 0
      ? baseUnitRow.buyPrice
      : primaryPurchaseUnit && primaryPurchaseUnit.buyPrice > 0
        ? primaryPurchaseUnit.buyPrice / Math.max(1, primaryPurchaseUnit.conversionFactor)
        : Math.max(0, Number(fallbackBuyPriceBase || 0));

  return {
    normalizedUnits,
    defaultPurchaseUnit: primaryPurchaseUnit?.unitName || baseUnit,
    derivedRefBuyPriceBase
  };
}
