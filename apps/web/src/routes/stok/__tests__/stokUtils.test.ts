import { describe, it, expect } from "bun:test";
import { calcMarginPercent, calcPriceFromMargin, initUnitMargins, handleMarginInput, handlePriceInput } from "../utils";
import type { FormProductUnit } from "../types";

describe("stok utils", () => {
  it("calcMarginPercent harus menghitung persentase margin keuntungan terhadap HPP", () => {
    // HPP 1000, Jual 1250 -> margin 25%
    expect(calcMarginPercent(1250, 1000)).toBe(25);
    // HPP 0 -> margin 0
    expect(calcMarginPercent(1250, 0)).toBe(0);
    // HPP 1000, Jual 1000 -> margin 0%
    expect(calcMarginPercent(1000, 1000)).toBe(0);
  });

  it("calcPriceFromMargin harus menghitung harga jual rekomendasi dari margin", () => {
    // HPP 1000, margin 25% -> Jual 1250
    expect(calcPriceFromMargin(1000, 25)).toBe(1250);
    // HPP 48000, margin 10% -> Jual 52800
    expect(calcPriceFromMargin(48000, 10)).toBe(52800);
  });

  it("initUnitMargins harus menginisialisasi semua margin tier dari harga yang ada", () => {
    const unit: FormProductUnit = {
      unitName: "STRIP",
      conversionFactor: 10,
      buyPrice: 10000,
      salePriceGeneral: 12000, // 20%
      salePriceResep: 11500,   // 15%
      salePriceMember: 11000,  // 10%
      salePriceGrosir: 10500,  // 5%
      isBaseUnit: false,
      isSellable: true,
      isPurchaseUnit: false,
    };

    initUnitMargins(unit);

    expect(unit.marginGeneral).toBe(20);
    expect(unit.marginResep).toBe(15);
    expect(unit.marginMember).toBe(10);
    expect(unit.marginGrosir).toBe(5);
  });

  it("handleMarginInput harus otomatis memperbarui harga jual saat margin diubah", () => {
    const unit: FormProductUnit = {
      unitName: "TABLET",
      conversionFactor: 1,
      buyPrice: 1000,
      salePriceGeneral: 1200,
      salePriceResep: 1100,
      salePriceMember: 1150,
      salePriceGrosir: 1050,
      isBaseUnit: true,
      isSellable: true,
      isPurchaseUnit: false,
    };

    handleMarginInput(unit, "general", 30);
    expect(unit.marginGeneral).toBe(30);
    expect(unit.salePriceGeneral).toBe(1300); // 1000 * 1.30
  });

  it("handlePriceInput harus otomatis memperbarui margin saat harga jual diubah secara manual", () => {
    const unit: FormProductUnit = {
      unitName: "TABLET",
      conversionFactor: 1,
      buyPrice: 1000,
      salePriceGeneral: 1200,
      salePriceResep: 1100,
      salePriceMember: 1150,
      salePriceGrosir: 1050,
      isBaseUnit: true,
      isSellable: true,
      isPurchaseUnit: false,
    };

    handlePriceInput(unit, "general", 1500);
    expect(unit.salePriceGeneral).toBe(1500);
    expect(unit.marginGeneral).toBe(50); // ((1500-1000)/1000)*100 = 50%
  });
});
