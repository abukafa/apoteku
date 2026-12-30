import "../../../../../test-setup";
import { describe, it, expect } from "bun:test";
import { getSpCandidateUnits, resolvePurchaseUnitMeta, resolveInvoiceUnitMeta } from "../utils";

describe("pembelian utils", () => {
  const dummyProduct = {
    id: "prod-1",
    name: "Amoxicillin 500mg",
    baseUnit: "TABLET",
    defaultPurchaseUnit: "BOX",
    referenceBuyPriceBase: 500,
    units: [
      { unitName: "TABLET", conversionFactor: 1, isBaseUnit: true, isPurchaseUnit: false, buyPrice: 500 },
      { unitName: "STRIP", conversionFactor: 10, isBaseUnit: false, isPurchaseUnit: false, buyPrice: 5000 },
      { unitName: "BOX", conversionFactor: 100, isBaseUnit: false, isPurchaseUnit: true, buyPrice: 48000 },
    ]
  };

  it("getSpCandidateUnits harus memprioritaskan satuan beli yang ditandai isPurchaseUnit", () => {
    const candidates = getSpCandidateUnits(dummyProduct, false);
    expect(candidates.length).toBeGreaterThan(0);
    expect(candidates[0].unitName).toBe("BOX");
  });

  it("getSpCandidateUnits harus mengembalikan semua satuan jika includeAll=true", () => {
    const all = getSpCandidateUnits(dummyProduct, true);
    expect(all.length).toBe(3);
  });

  it("resolvePurchaseUnitMeta harus menghitung harga beli satuan dan faktor konversi dengan akurat", () => {
    const metaBox = resolvePurchaseUnitMeta(dummyProduct, "BOX");
    expect(metaBox.unit).toBe("BOX");
    expect(metaBox.factor).toBe(100);
    expect(metaBox.buyPrice).toBe(48000);
    expect(metaBox.baseUnit).toBe("TABLET");

    const metaStrip = resolvePurchaseUnitMeta(dummyProduct, "STRIP");
    expect(metaStrip.unit).toBe("STRIP");
    expect(metaStrip.factor).toBe(10);
    expect(metaStrip.buyPrice).toBe(5000);
  });

  it("resolvePurchaseUnitMeta harus fallback ke defaultPurchaseUnit jika unitName tidak dispesifikasikan", () => {
    const meta = resolvePurchaseUnitMeta(dummyProduct);
    expect(meta.unit).toBe("BOX");
    expect(meta.factor).toBe(100);
  });

  it("resolveInvoiceUnitMeta harus mencari produk dari katalog dan mengembalikan resolusi satuan yang tepat", () => {
    const products = [dummyProduct];
    const meta = resolveInvoiceUnitMeta(products, "prod-1", "BOX");
    expect(meta.unit).toBe("BOX");
    expect(meta.factor).toBe(100);
  });
});
