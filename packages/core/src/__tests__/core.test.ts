import { describe, expect, it } from "bun:test";
import { calculateCartTotals } from "../calculations/totals.js";
import { selectFefoBatches, type BatchCandidate } from "../fefo/selection.js";
import { formatRupiah, parseRupiah } from "../formatters/currency.js";
import {
  convertPackageToBase,
  convertBaseToPackage,
  calculateSellingPrice,
  calculateMarginPercent,
  calculateInvoiceLineNet,
  calculateGrossProfit,
  calculateGrossMarginPercent,
  calculateGrowthPercentage,
  calculatePriceGrowth,
  calculatePriceGrowthFromCatalog,
  calculateNetUnitBuyPrice,
  calculateGrossBuyPriceFromNet,
  calculateProportionalSalePrices,
  validateDirectPurchaseCashSource,
  normalizeCashAccountFromMethod,
  formatDirectPurchaseDescription,
  parseDirectPurchaseDescription
} from "../calculations/pricing.js";
import {
  calculateStockDifference,
  calculateReorderPoint,
  calculateTotalInventoryValuation,
  calculateStockSwapValuation
} from "../calculations/inventory.js";
import {
  calculateDebtSettlement,
  calculateDebtVoidReversal
} from "../calculations/debt.js";
import {
  evaluateExpiryStatus,
  sisaHari,
  getExpiryColorLevel,
  formatSisaHariLabel
} from "../validators/expiry.js";
import {
  generateOrderNumber,
  generateAdjustmentNumber,
  generateDebtPaymentNumber,
  generateTransferNumber,
  generatePrescriptionNumber,
  generateSalesReturnNumber,
  generatePurchaseReturnNumber,
  generateStockSwapNumber
} from "../generators/doc-numbers.js";
import {
  calculateCashierShiftReconciliation,
  resolveShiftName,
  formatBranchShiftLabel,
  validateShiftTimeFormat,
  normalizeBranchShiftName
} from "../calculations/shift.js";
import {
  classifySipnapCategory,
  isControlledSubstance,
  calculateSipnapInitialStock
} from "../compliance/sipnap.js";
import {
  calculateParetoCategory,
  calculateParetoDistribution
} from "../calculations/pareto.js";
import {
  inferPurchaseOrderType,
  getPurchaseOrderPrefix,
  formatPurchaseOrderNumber
} from "../procurement/order-type.js";
import {
  formatPackHint,
  breakDownToPacks
} from "../formatters/packs.js";
import {
  extractDomainFromUrl,
  validateUsername,
  synthesizeUserEmail,
  parseHostContext,
  normalizeSubdomainSlug,
  extractSubdomainFromUrlOrHost,
  buildRootDomainUrl,
  buildTenantSubdomainUrl,
  isUserVisibleInTenantManagement
} from "../formatters/domain.js";

describe("calculateCartTotals", () => {
  it("calculates subtotal, discount, tax, and change accurately", () => {
    const result = calculateCartTotals(
      [
        { qty: 2, unitPrice: 10000, discountPercent: 10 },
        { qty: 1, unitPrice: 5000, discountAmount: 500 }
      ],
      {
        taxRatePercent: 11,
        tuslahAmount: 1000,
        embalaseAmount: 500,
        paidAmount: 30000
      }
    );

    expect(result.subtotal).toBe(25000);
    expect(result.totalDiscount).toBe(2500);
    expect(result.taxableAmount).toBe(22500);
    expect(result.taxAmount).toBe(2475);
    expect(result.grandTotal).toBe(26475);
    expect(result.changeAmount).toBe(3525);
  });

  it("applies cash rounding step when configured", () => {
    const result = calculateCartTotals(
      [{ qty: 1, unitPrice: 10100 }],
      { taxRatePercent: 11, roundingStep: 100, paidAmount: 15000 }
    );

    expect(result.grandTotal).toBe(11200);
    expect(result.roundingDifference).toBe(-11);
    expect(result.changeAmount).toBe(3800);
  });

  it("calculates shipping cost and service fee accurately", () => {
    const result = calculateCartTotals(
      [{ qty: 1, unitPrice: 50000 }],
      {
        taxRatePercent: 0,
        shippingCost: 10000,
        serviceFee: 15000,
        paidAmount: 100000
      }
    );

    expect(result.subtotal).toBe(50000);
    expect(result.shippingCost).toBe(10000);
    expect(result.serviceFee).toBe(15000);
    expect(result.grandTotal).toBe(75000);
    expect(result.changeAmount).toBe(25000);
  });
});

describe("selectFefoBatches", () => {
  const candidates: BatchCandidate[] = [
    { batchId: "b1", batchNo: "BATCH-01", expiredDate: "2026-12-01", qtyBase: 10 },
    { batchId: "b2", batchNo: "BATCH-02", expiredDate: "2027-06-01", qtyBase: 25 },
    { batchId: "b3", batchNo: "BATCH-03", expiredDate: "2028-01-01", qtyBase: 50 }
  ];

  it("allocates across earliest expiring batches first", () => {
    const res = selectFefoBatches(candidates, 15);
    expect(res.isFullyAllocated).toBe(true);
    expect(res.allocatedQtyBase).toBe(15);
    expect(res.remainingRequiredBase).toBe(0);
    expect(res.batches).toEqual([
      { batchId: "b1", batchNo: "BATCH-01", expiredDate: "2026-12-01", allocatedQtyBase: 10 },
      { batchId: "b2", batchNo: "BATCH-02", expiredDate: "2027-06-01", allocatedQtyBase: 5 }
    ]);
  });

  it("reports partial allocation when total stock is insufficient", () => {
    const res = selectFefoBatches(candidates, 100);
    expect(res.isFullyAllocated).toBe(false);
    expect(res.allocatedQtyBase).toBe(85);
    expect(res.remainingRequiredBase).toBe(15);
    expect(res.batches.length).toBe(3);
  });
});

describe("currency formatters & parsers", () => {
  it("formats numbers to Indonesian Rupiah currency format", () => {
    const str = formatRupiah(150000);
    expect(str).toContain("150.000");
    expect(str).toContain("Rp");
  });

  it("formats numbers without Rp symbol when withSymbol is false", () => {
    // Via boolean argument
    const withoutSymbolBool = formatRupiah(150000, false);
    expect(withoutSymbolBool).toBe("150.000");
    expect(withoutSymbolBool).not.toContain("Rp");

    // Via options object
    const withoutSymbolObj = formatRupiah(2750000, { withSymbol: false });
    expect(withoutSymbolObj).toBe("2.750.000");
    expect(withoutSymbolObj).not.toContain("Rp");
  });

  it("parses currency strings back to integers", () => {
    expect(parseRupiah("Rp 150.000")).toBe(150000);
    expect(parseRupiah("25.500")).toBe(25500);
    expect(parseRupiah(5000)).toBe(5000);
    expect(parseRupiah("")).toBe(0);
  });
});

describe("pricing & multi-unit calculations", () => {
  it("converts package units to base units accurately", () => {
    expect(convertPackageToBase(3, 10)).toBe(30);
    expect(convertPackageToBase(5, 1)).toBe(5);
  });

  it("converts base units to packages with remaining fraction", () => {
    const res = convertBaseToPackage(25, 10);
    expect(res.packages).toBe(2);
    expect(res.remainingBase).toBe(5);
  });

  it("calculates selling price with HNA, PPN, and margin accurately", () => {
    // HNA = 10.000, PPN = 11% (11.100), Margin = 20% (13.320)
    const price = calculateSellingPrice(10000, 20, 11);
    expect(price).toBe(13320);
  });

  it("calculates real margin percentage", () => {
    // Buy = 8.000, Sell = 10.000 -> Margin = (2000 / 10000) * 100 = 20%
    expect(calculateMarginPercent(8000, 10000)).toBe(20);
  });

  it("calculates compound discounts on invoice items", () => {
    // 10 items @ 10.000 = 100.000
    // Disc 1 (10%) = 90.000
    // Disc 2 (5%) = 85.500
    const res = calculateInvoiceLineNet(10, 10000, 10, 5);
    expect(res.bruto).toBe(100000);
    expect(res.netto).toBe(85500);
    expect(res.discountAmount).toBe(14500);
  });

  it("calculates price growth (positive, negative, zero, and clamped floor)", () => {
    // Kenaikan +11% (misal serap PPN)
    const up = calculatePriceGrowth(10000, 1100);
    expect(up.growPercent).toBe(11);
    expect(up.newCatalogHna).toBe(11100);

    // Penurunan harga (grow negatif -15%)
    const down = calculatePriceGrowth(20000, -3000);
    expect(down.growPercent).toBe(-15);
    expect(down.newCatalogHna).toBe(17000);

    // Grow 0 -> tidak berubah
    const flat = calculatePriceGrowth(15000, 0);
    expect(flat.growPercent).toBe(0);
    expect(flat.newCatalogHna).toBe(15000);

    // Negatif ekstrem -> HNA Baru dijaga minimal 0 (tidak minus)
    const floor = calculatePriceGrowth(10000, -15000);
    expect(floor.newCatalogHna).toBe(0);
    expect(floor.growPercent).toBe(-100);

    // HNA Beli 0 -> tidak membagi 0 (growPercent = 0)
    const zeroBase = calculatePriceGrowth(0, 2500);
    expect(zeroBase.growPercent).toBe(0);
    expect(zeroBase.newCatalogHna).toBe(2500);
  });

  it("calculates price growth automatically from catalog HNA vs direct new buy price", () => {
    // Katalog lama 10.000, user ketik HNA Beli baru 12.000 -> +2.000 (+20%), HNA baru tetap 12.000 (no double-count)
    const rise = calculatePriceGrowthFromCatalog(10000, 12000);
    expect(rise.growPrice).toBe(2000);
    expect(rise.growPercent).toBe(20);
    expect(rise.newCatalogHna).toBe(12000);

    // Katalog lama 20.000, user ketik HNA Beli baru 17.000 -> -3.000 (-15%), HNA baru 17.000
    const drop = calculatePriceGrowthFromCatalog(20000, 17000);
    expect(drop.growPrice).toBe(-3000);
    expect(drop.growPercent).toBe(-15);
    expect(drop.newCatalogHna).toBe(17000);

    // Harga sama -> 0 dan 0%
    const same = calculatePriceGrowthFromCatalog(15000, 15000);
    expect(same.growPrice).toBe(0);
    expect(same.growPercent).toBe(0);
    expect(same.newCatalogHna).toBe(15000);

    // Produk baru (katalog lama = 0) -> tidak membagi 0, grow = 0, HNA baru = 10.000
    const unpriced = calculatePriceGrowthFromCatalog(0, 10000);
    expect(unpriced.growPrice).toBe(0);
    expect(unpriced.growPercent).toBe(0);
    expect(unpriced.newCatalogHna).toBe(10000);
  });

  it("calculates price growth accurately after factoring invoice discounts (disc1 & disc2)", () => {
    // HNA sama (10.000) dengan diskon 10% -> HNA netto 9.000 -> grow -1.000 (-10%)
    const sameWithDisc = calculatePriceGrowthFromCatalog(10000, 10000, 10);
    expect(sameWithDisc.newCatalogHna).toBe(9000);
    expect(sameWithDisc.growPrice).toBe(-1000);
    expect(sameWithDisc.growPercent).toBe(-10);

    // HNA naik 12.000 tapi diskon 10% -> HNA netto 10.800 -> grow +800 (+8%)
    const riseWithDisc = calculatePriceGrowthFromCatalog(10000, 12000, 10);
    expect(riseWithDisc.newCatalogHna).toBe(10800);
    expect(riseWithDisc.growPrice).toBe(800);
    expect(riseWithDisc.growPercent).toBe(8);

    // HNA naik 12.000 dengan diskon besar 20% -> HNA netto 9.600 -> grow -400 (-4%)
    const netDropWithDisc = calculatePriceGrowthFromCatalog(10000, 12000, 20);
    expect(netDropWithDisc.newCatalogHna).toBe(9600);
    expect(netDropWithDisc.growPrice).toBe(-400);
    expect(netDropWithDisc.growPercent).toBe(-4);

    // Diskon bertingkat (disc1 = 10%, disc2 = 5%) -> 12.000 * 0.9 * 0.95 = 10.260 (+260 / +2.6%)
    const compoundDisc = calculatePriceGrowthFromCatalog(10000, 12000, 10, 5);
    expect(compoundDisc.newCatalogHna).toBe(10260);
    expect(compoundDisc.growPrice).toBe(260);
    expect(compoundDisc.growPercent).toBe(2.6);

    // Kasus negatif/ekstrem: diskon 100% (bonus/gratis) -> net 0, grow -100%
    const freeBonus = calculatePriceGrowthFromCatalog(10000, 12000, 100);
    expect(freeBonus.newCatalogHna).toBe(0);
    expect(freeBonus.growPrice).toBe(-10000);
    expect(freeBonus.growPercent).toBe(-100);

    // Diskon di luar rentang (negatif / >100) di-clamp aman ke [0, 100]
    expect(calculateNetUnitBuyPrice(10000, -15)).toBe(10000);
    expect(calculateNetUnitBuyPrice(10000, 150)).toBe(0);

    // Konversi balik 2-arah (target HNA netto 10.800 dengan disc1 10% -> HNA bruto 12.000)
    expect(calculateGrossBuyPriceFromNet(10800, 10)).toBe(12000);
    expect(calculateGrossBuyPriceFromNet(10800, 100)).toBe(0);
  });

  it("scales 5-tier selling prices proportionally while preserving margin and skipping zero tiers", () => {
    // HNA naik 20% (10.000 -> 12.000), margin lama 25% (12.500 -> 15.000), tier delivery = 0 tetap 0
    const scaledUp = calculateProportionalSalePrices(10000, 12000, {
      salePriceGeneral: 12500,
      salePriceResep: 13000,
      salePriceGrosir: 11000,
      salePriceDelivery: 0,
      salePriceMember: 12000
    });
    expect(scaledUp.changed).toBe(true);
    expect(scaledUp.prices.salePriceGeneral).toBe(15000);
    expect(scaledUp.prices.salePriceResep).toBe(15600);
    expect(scaledUp.prices.salePriceGrosir).toBe(13200);
    expect(scaledUp.prices.salePriceDelivery).toBe(0);
    expect(scaledUp.prices.salePriceMember).toBe(14400);

    // HNA turun 10% (10.000 -> 9.000)
    const scaledDown = calculateProportionalSalePrices(10000, 9000, {
      salePriceGeneral: 12000,
      salePriceResep: 13000,
      salePriceGrosir: 11000,
      salePriceDelivery: 12000,
      salePriceMember: 11500
    });
    expect(scaledDown.changed).toBe(true);
    expect(scaledDown.prices.salePriceGeneral).toBe(10800);

    // Kasus negatif/edge: oldBuyPrice = 0 atau newBuyPrice = 0 tidak boleh mengubah harga jual
    const noBase = calculateProportionalSalePrices(0, 12000, {
      salePriceGeneral: 15000,
      salePriceResep: 0,
      salePriceGrosir: 0,
      salePriceDelivery: 0,
      salePriceMember: 0
    });
    expect(noBase.changed).toBe(false);
    expect(noBase.prices.salePriceGeneral).toBe(15000);
  });

  it("validates direct purchase cash source rules (KAS_LACI vs KAS_BRANKAS vs BANK_TRANSFER)", () => {
    const okLaci = validateDirectPurchaseCashSource({
      paymentAccount: "KAS_LACI",
      grandTotal: 150000,
      isShiftOpen: true,
      drawerExpectedCash: 500000
    });
    expect(okLaci.allowed).toBe(true);
    expect(okLaci.remainingAfterPurchase).toBe(350000);

    const closedShift = validateDirectPurchaseCashSource({
      paymentAccount: "KAS_LACI",
      grandTotal: 50000,
      isShiftOpen: false,
      drawerExpectedCash: 500000
    });
    expect(closedShift.allowed).toBe(false);
    expect(closedShift.code).toBe("SHIFT_CLOSED");

    const lowBalance = validateDirectPurchaseCashSource({
      paymentAccount: "KAS_LACI",
      grandTotal: 600000,
      isShiftOpen: true,
      drawerExpectedCash: 500000
    });
    expect(lowBalance.allowed).toBe(false);
    expect(lowBalance.code).toBe("INSUFFICIENT_BALANCE");

    expect(
      validateDirectPurchaseCashSource({
        paymentAccount: "KAS_BRANKAS",
        grandTotal: 1200000,
        isShiftOpen: false,
        drawerExpectedCash: 0
      }).allowed
    ).toBe(true);
    expect(
      validateDirectPurchaseCashSource({
        paymentAccount: "BANK_TRANSFER",
        grandTotal: 5000000,
        isShiftOpen: false,
        drawerExpectedCash: 0
      }).allowed
    ).toBe(true);

    const debtLowBalance = validateDirectPurchaseCashSource({
      paymentAccount: "KAS_LACI",
      grandTotal: 750000,
      isShiftOpen: true,
      drawerExpectedCash: 500000,
      actionLabel: "Pembayaran Hutang"
    });
    expect(debtLowBalance.allowed).toBe(false);
    expect(debtLowBalance.code).toBe("INSUFFICIENT_BALANCE");
    expect(debtLowBalance.reason).toContain("Total Pembayaran Hutang");

    expect(normalizeCashAccountFromMethod("KAS_LACI")).toBe("KAS_LACI");
    expect(normalizeCashAccountFromMethod("KAS_KASIR (Tunai Kas Operasional)")).toBe("KAS_LACI");
    expect(normalizeCashAccountFromMethod("KAS_BRANKAS")).toBe("KAS_BRANKAS");
    expect(normalizeCashAccountFromMethod("TRANSFER_BRI (Rekening Apotek BRI)")).toBe("BANK_TRANSFER");
    expect(normalizeCashAccountFromMethod("BILYET_GIRO (Giro Jatuh Tempo)")).toBe("BANK_TRANSFER");
  });

  it("formats and parses direct purchase cash_mutations descriptions losslessly", () => {
    const both = formatDirectPurchaseDescription({ vendorName: "Apotek Sehat", notes: "CITO paracetamol" });
    expect(both).toBe("[Toko: Apotek Sehat] CITO paracetamol");
    expect(parseDirectPurchaseDescription(both)).toEqual({
      vendorName: "Apotek Sehat",
      notes: "CITO paracetamol"
    });

    const vendorOnly = formatDirectPurchaseDescription({ vendorName: "Toko Alkes Jaya" });
    expect(parseDirectPurchaseDescription(vendorOnly)).toEqual({
      vendorName: "Toko Alkes Jaya",
      notes: undefined
    });

    const noteOnly = formatDirectPurchaseDescription({ notes: "Beli kapas darurat" });
    expect(parseDirectPurchaseDescription(noteOnly)).toEqual({
      notes: "Beli kapas darurat"
    });

    expect(parseDirectPurchaseDescription("Pembelian Langsung")).toEqual({});
  });
});

describe("inventory calculations", () => {
  it("determines discrepancy status and value in stock opname", () => {
    // Fisik 8, Sistem 10 -> Selisih -2 (LOSS)
    const loss = calculateStockDifference(10, 8, 5000);
    expect(loss.differenceQty).toBe(-2);
    expect(loss.valueDifference).toBe(-10000);
    expect(loss.status).toBe("LOSS");

    // Fisik 12, Sistem 10 -> Selisih +2 (GAIN)
    const gain = calculateStockDifference(10, 12, 5000);
    expect(gain.differenceQty).toBe(2);
    expect(gain.valueDifference).toBe(10000);
    expect(gain.status).toBe("GAIN");

    // Cocok
    const match = calculateStockDifference(10, 10, 5000);
    expect(match.differenceQty).toBe(0);
    expect(match.status).toBe("MATCH");
  });

  it("calculates Reorder Point (ROP)", () => {
    // Usage 10/day, Lead time 3 days, Safety stock 2 days
    // ROP = (10 * 3) + (10 * 2) = 50
    expect(calculateReorderPoint(10, 3, 2)).toBe(50);
  });

  it("calculates total inventory HPP accurately without hardcoded 500 or bundle double-counting", () => {
    const val = calculateTotalInventoryValuation([
      {
        productType: "REGULAR",
        referenceBuyPriceBase: 1000,
        systemStock: 10,
        unbatchedDeficit: 0,
        batches: [{ batchNumber: "BCH-1", stock: 10, buyPrice: 1200 }]
      },
      {
        // Batch buyPrice = 0 fallback ke referenceBuyPriceBase (0 jika kosong), bukan 500
        productType: "REGULAR",
        referenceBuyPriceBase: 0,
        systemStock: 5,
        batches: [{ batchNumber: "BCH-FREE", stock: 5, buyPrice: 0 }]
      },
      {
        // Bundle harus dikecualikan agar tidak double-counting dengan stok komponen
        productType: "BUNDLE",
        referenceBuyPriceBase: 5000,
        systemStock: 4,
        batches: [{ batchNumber: "PAKET-BUNDLE", stock: 4, buyPrice: 0 }]
      },
      {
        // Produk dengan stok reguler + unbatchedDeficit harus dikurangi nilai defisitnya
        productType: "REGULAR",
        referenceBuyPriceBase: 1000,
        systemStock: 3,
        unbatchedDeficit: 2,
        batches: [{ batchNumber: "BCH-2", stock: 5, buyPrice: 1000 }]
      },
      {
        // Produk minus tanpa batch fisik
        productType: "REGULAR",
        referenceBuyPriceBase: 800,
        systemStock: -2,
        unbatchedDeficit: 2,
        batches: [{ batchNumber: "PENDING-RECON", stock: -2, buyPrice: 800 }]
      }
    ]);

    // 12.000 + 0 + 0 + (5.000 - 2.000) + (-1.600) = 13.400
    expect(val).toBe(13400);
  });

  it("calculates stock swap HPP valuation & variance for TARGET and SOURCE modes", () => {
    const targetMode = calculateStockSwapValuation({
      qtyBase: 10,
      sourceBuyPrice: 1000,
      targetBuyPrice: 1500,
      hppMode: "TARGET"
    });
    expect(targetMode.hppMode).toBe("TARGET");
    expect(targetMode.outflowTotalValue).toBe(10000);
    expect(targetMode.inflowTotalValue).toBe(15000);
    expect(targetMode.varianceValue).toBe(5000);

    const sourceMode = calculateStockSwapValuation({
      qtyBase: 10,
      sourceBuyPrice: 1000,
      targetBuyPrice: 1500,
      hppMode: "SOURCE"
    });
    expect(sourceMode.hppMode).toBe("SOURCE");
    expect(sourceMode.effectiveInflowCostPerUnit).toBe(1000);
    expect(sourceMode.varianceValue).toBe(0);

    // Fallback ke SOURCE bila targetBuyPrice = 0
    const zeroTargetFallback = calculateStockSwapValuation({
      qtyBase: 5,
      sourceBuyPrice: 800,
      targetBuyPrice: 0,
      hppMode: "TARGET"
    });
    expect(zeroTargetFallback.hppMode).toBe("SOURCE");
    expect(zeroTargetFallback.effectiveInflowCostPerUnit).toBe(800);
    expect(zeroTargetFallback.varianceValue).toBe(0);
  });
});

describe("debt calculations", () => {
  it("calculates debt settlement with partial and full payment", () => {
    // Partial payment
    const partial = calculateDebtSettlement(1000000, 0, 400000);
    expect(partial.newPaidAmount).toBe(400000);
    expect(partial.remainingDebt).toBe(600000);
    expect(partial.isPaidOff).toBe(false);

    // Full payment
    const full = calculateDebtSettlement(1000000, 400000, 600000);
    expect(full.newPaidAmount).toBe(1000000);
    expect(full.remainingDebt).toBe(0);
    expect(full.isPaidOff).toBe(true);
  });

  it("calculates void reversal and restores invoice debt", () => {
    // Invoice 1.000.000 previously paid 1.000.000. Voiding 600.000.
    const res = calculateDebtVoidReversal(1000000, 1000000, 600000);
    expect(res.newPaidAmount).toBe(400000);
    expect(res.remainingDebt).toBe(600000);
    expect(res.isPaidOff).toBe(false);
  });
});

describe("expiry evaluation", () => {
  it("classifies expiry states and color levels dynamically", () => {
    const ref = new Date("2026-06-01");

    // Overdue (expired in May 2026)
    const overdue = evaluateExpiryStatus("2026-05-15", 90, ref);
    expect(overdue.status).toBe("OVERDUE");
    expect(overdue.isExpired).toBe(true);
    expect(overdue.sisaHari).toBe(-17);
    expect(overdue.level).toBe("red");
    expect(overdue.label).toBe("Sudah ED 17 hari lalu");

    // Due Soon & critical red (expires in July 2026 -> 30 days <= 90/3)
    const dueSoonCritical = evaluateExpiryStatus("2026-07-01", 90, ref);
    expect(dueSoonCritical.status).toBe("DUE_SOON");
    expect(dueSoonCritical.isDueSoon).toBe(true);
    expect(dueSoonCritical.isCritical).toBe(true);
    expect(dueSoonCritical.sisaHari).toBe(30);
    expect(dueSoonCritical.level).toBe("red");
    expect(dueSoonCritical.label).toBe("30 hari lagi");

    // Due Soon & warning yellow (45 days -> > 30 and <= 90)
    const dueSoonYellow = evaluateExpiryStatus("2026-07-16", 90, ref);
    expect(dueSoonYellow.status).toBe("DUE_SOON");
    expect(dueSoonYellow.isCritical).toBe(false);
    expect(dueSoonYellow.sisaHari).toBe(45);
    expect(dueSoonYellow.level).toBe("yellow");

    // Safe (expires in 2028)
    const safe = evaluateExpiryStatus("2028-12-31", 90, ref);
    expect(safe.status).toBe("SAFE");
    expect(safe.isExpired).toBe(false);
    expect(safe.level).toBe("green");
  });

  it("computes sisaHari = ED - today accurately across thresholds", () => {
    expect(sisaHari("2026-11-11", "2026-11-11")).toBe(0);
    expect(sisaHari("2026-12-01", "2026-11-11")).toBe(20);
    expect(sisaHari("2026-11-01", "2026-11-11")).toBe(-10);

    // Dynamic threshold = 180 hari -> red <= 60, yellow 61..180, green > 180
    expect(getExpiryColorLevel(60, 180)).toBe("red");
    expect(getExpiryColorLevel(61, 180)).toBe("yellow");
    expect(getExpiryColorLevel(180, 180)).toBe("yellow");
    expect(getExpiryColorLevel(181, 180)).toBe("green");

    expect(formatSisaHariLabel(0)).toBe("ED Hari Ini");
    expect(formatSisaHariLabel(120)).toBe("120 hari lagi (~4 bln)");
    expect(formatSisaHariLabel(415)).toBe("415 hari lagi (~1.1 thn)");
  });
});

describe("document number generators", () => {
  it("generates correct SP numbers by category", () => {
    const fixedDate = new Date("2026-03-15");
    expect(generateOrderNumber("REGULER", 101, fixedDate)).toBe("SP-2026-101");
    expect(generateOrderNumber("NARKOTIKA", 202, fixedDate)).toBe("SP-NKT-2026-202");
    expect(generateOrderNumber("PSIKOTROPIKA", 303, fixedDate)).toBe("SP-PSI-2026-303");
    expect(generateOrderNumber("PREKURSOR", 404, fixedDate)).toBe("SP-PRK-2026-404");
  });

  it("generates correct Adjustment (RJK), Payment (RLH), and Transfer (SJL) numbers", () => {
    const fixedDate = new Date("2026-11-05");
    expect(generateAdjustmentNumber(1234, fixedDate)).toBe("RJK-202611-1234");
    expect(generateDebtPaymentNumber(567, fixedDate)).toBe("RLH-20261105-567");
    expect(generateTransferNumber(7890, fixedDate)).toBe("SJL-202611-7890");
    expect(generatePrescriptionNumber(4321, fixedDate)).toBe("RSP-20261105-4321");
    expect(generateSalesReturnNumber(888, fixedDate)).toBe("RET-JL-20261105-888");
    expect(generatePurchaseReturnNumber(999, fixedDate)).toBe("RET-BL-20261105-999");
    expect(generateStockSwapNumber(555, fixedDate)).toBe("SWP-20261105-555");
  });
});

describe("cashier shift reconciliation calculations", () => {
  it("determines balanced cash drawer accurately", () => {
    const res = calculateCashierShiftReconciliation({
      initialCash: 200000,
      cashSales: 1550000,
      actualCash: 1750000
    });
    expect(res.expectedCash).toBe(1750000);
    expect(res.cashDifference).toBe(0);
    expect(res.status).toBe("BALANCED");
    expect(res.isDiscrepancy).toBe(false);
  });

  it("identifies cash surplus in drawer", () => {
    const res = calculateCashierShiftReconciliation({
      initialCash: 100000,
      cashSales: 500000,
      actualCash: 620000
    });
    expect(res.expectedCash).toBe(600000);
    expect(res.cashDifference).toBe(20000);
    expect(res.status).toBe("SURPLUS");
    expect(res.isDiscrepancy).toBe(true);
  });

  it("identifies cash deficit (shortage) in drawer", () => {
    const res = calculateCashierShiftReconciliation({
      initialCash: 100000,
      cashSales: 500000,
      actualCash: 580000
    });
    expect(res.expectedCash).toBe(600000);
    expect(res.cashDifference).toBe(-20000);
    expect(res.status).toBe("DEFICIT");
    expect(res.isDiscrepancy).toBe(true);
  });

  it("handles petty cash in/out and refunds accurately", () => {
    const res = calculateCashierShiftReconciliation({
      initialCash: 200000,
      cashSales: 1000000,
      cashRefunds: 50000,
      pettyCashIn: 100000,
      pettyCashOut: 150000,
      actualCash: 1100000
    });
    // Expected: 200.000 + 1.000.000 - 50.000 + 100.000 - 150.000 = 1.100.000
    expect(res.expectedCash).toBe(1100000);
    expect(res.cashDifference).toBe(0);
    expect(res.status).toBe("BALANCED");
    expect(res.isDiscrepancy).toBe(false);
  });

  it("resolves shift display name by explicit snapshot, bracket notes, or shift number", () => {
    expect(resolveShiftName(1)).toBe("Pagi");
    expect(resolveShiftName(2)).toBe("Siang");
    expect(resolveShiftName(3)).toBe("Malam");
    expect(resolveShiftName(4)).toBe("Lembur");
    expect(resolveShiftName(5)).toBe("Shift 5");
    expect(resolveShiftName(1, "[Shift Khusus Ramadhan]")).toBe("Shift Khusus Ramadhan");
    expect(resolveShiftName(1, "[Shift 1 - Pagi (07:00 - 15:00 WIB)]")).toBe("Shift 1 - Pagi");
    expect(resolveShiftName(2, "[Shift 2 - Siang (14:00 - 22:00 WIB)]")).toBe("Shift 2 - Siang");
    expect(resolveShiftName(1, "[Old Note]", "Shift Subuh (05:00 - 12:00)")).toBe("Shift Subuh (05:00 - 12:00)");
  });

  it("normalizes, validates, and formats per-branch shift schedules accurately", () => {
    expect(normalizeBranchShiftName("  Shift   Pagi  ")).toBe("Shift Pagi");
    expect(normalizeBranchShiftName("")).toBe("");

    expect(validateShiftTimeFormat("07:00")).toBe(true);
    expect(validateShiftTimeFormat("23:59")).toBe(true);
    expect(validateShiftTimeFormat("00:00")).toBe(true);
    expect(validateShiftTimeFormat("24:00")).toBe(false);
    expect(validateShiftTimeFormat("7:00")).toBe(false);
    expect(validateShiftTimeFormat("12:60")).toBe(false);
    expect(validateShiftTimeFormat("")).toBe(false);

    expect(
      formatBranchShiftLabel({ name: "  Shift Pagi ", startTime: "07:00", endTime: "15:00" })
    ).toBe("Shift Pagi (07:00 - 15:00)");
    expect(formatBranchShiftLabel({ name: "Shift Khusus" })).toBe("Shift Khusus");
    expect(formatBranchShiftLabel({ name: "   ", startTime: "07:00", endTime: "15:00" })).toBe("");
  });
});

describe("SIPNAP compliance & controlled substance classification", () => {
  it("classifies narcotics based on class, substance or name", () => {
    expect(classifySipnapCategory({ drugClass: "NARKOTIKA", name: "Obat X" })).toBe("NARKOTIKA");
    expect(classifySipnapCategory({ activeSubstance: "Codeine HCl 10mg", name: "Codikaf" })).toBe("NARKOTIKA");
    expect(classifySipnapCategory({ name: "Fentanyl Injeksi" })).toBe("NARKOTIKA");
  });

  it("classifies psychotropics based on class, substance or name", () => {
    expect(classifySipnapCategory({ drugClass: "PSIKOTROPIKA", name: "Obat Y" })).toBe("PSIKOTROPIKA");
    expect(classifySipnapCategory({ activeSubstance: "Diazepam 2mg", name: "Valisanbe" })).toBe("PSIKOTROPIKA");
    expect(classifySipnapCategory({ name: "Alprazolam 0.5mg" })).toBe("PSIKOTROPIKA");
  });

  it("classifies precursors accurately", () => {
    expect(classifySipnapCategory({ drugClass: "PREKURSOR", name: "Obat Z" })).toBe("PREKURSOR");
    expect(classifySipnapCategory({ activeSubstance: "Pseudoephedrine HCl", name: "Rhinos SR" })).toBe("PREKURSOR");
    expect(classifySipnapCategory({ name: "Tremenza Sirup" })).toBe("PREKURSOR");
  });

  it("returns null and false for regular OTC drugs", () => {
    expect(classifySipnapCategory({ drugClass: "OBAT_BEBAS", name: "Paracetamol 500mg" })).toBeNull();
    expect(isControlledSubstance({ drugClass: "OBAT_BEBAS", name: "Paracetamol 500mg" })).toBe(false);
  });

  it("calculates SIPNAP initial stock backwards from real transaction flows", () => {
    // Saldo Akhir: 60, Masuk: 50, Keluar: 15 -> Saldo Awal = 60 - 50 + 15 = 25
    const initStock = calculateSipnapInitialStock({
      finalStock: 60,
      receivedQty: 50,
      dispensedQty: 15
    });
    expect(initStock).toBe(25);
  });
});

describe("Pareto ABC 80/20 inventory analysis", () => {
  it("classifies items into A, B, and C categories based on revenue contribution", () => {
    const rawItems = [
      { id: "1", name: "Product A1", revenue: 5000000, cost: 4000000 },
      { id: "2", name: "Product A2", revenue: 3000000, cost: 2400000 },
      { id: "3", name: "Product B1", revenue: 1500000, cost: 1200000 },
      { id: "4", name: "Product C1", revenue: 500000, cost: 400000 }
    ];
    // Total: 10.000.000
    // A1: 50% (cum 50%) -> A
    // A2: 30% (cum 80%) -> A
    // B1: 15% (cum 95%) -> B
    // C1: 5% (cum 100%) -> C

    const result = calculateParetoDistribution(rawItems);
    expect(result.totalRevenue).toBe(10000000);
    expect(result.classACount).toBe(2);
    expect(result.classBCount).toBe(1);
    expect(result.classCCount).toBe(1);

    expect(result.items[0].item.id).toBe("1");
    expect(result.items[0].category).toBe("A");
    expect(result.items[0].revenueShare).toBe(50);
    expect(result.items[0].cumulativeShare).toBe(50);

    expect(result.items[1].item.id).toBe("2");
    expect(result.items[1].category).toBe("A");
    expect(result.items[1].cumulativeShare).toBe(80);

    expect(result.items[2].item.id).toBe("3");
    expect(result.items[2].category).toBe("B");
    expect(result.items[2].cumulativeShare).toBe(95);

    expect(result.items[3].item.id).toBe("4");
    expect(result.items[3].category).toBe("C");
    expect(result.items[3].cumulativeShare).toBe(100);
  });
});

describe("procurement order type & number formatting", () => {
  it("infers purchase order type from PO number and notes", () => {
    expect(inferPurchaseOrderType("SP-NAR-HF-2026-0001")).toBe("NARKOTIKA");
    expect(inferPurchaseOrderType("SP-PSI-HF-2026-0001")).toBe("PSIKOTROPIKA");
    expect(inferPurchaseOrderType("SP-PRE-HF-2026-0001")).toBe("PREKURSOR");
    expect(inferPurchaseOrderType("SP-OOT-HF-2026-0001")).toBe("OOT");
    expect(inferPurchaseOrderType("SP-KSN-HF-2026-0001")).toBe("KONSINYASI");
    expect(inferPurchaseOrderType("SP-REG-HF-2026-0001")).toBe("REGULER");
  });

  it("formats standardized purchase order numbers", () => {
    const formatted = formatPurchaseOrderNumber({
      type: "PSIKOTROPIKA",
      branchCode: "HF",
      year: 2026,
      sequence: 1
    });
    expect(formatted).toBe("SP-PSI-HF-2026-0001");
  });
});

describe("multi-unit packaging formatters", () => {
  it("formats pack hints for multi-unit items", () => {
    const units = [
      { unitName: "Tablet", conversionFactor: 1 },
      { unitName: "Strip", conversionFactor: 10 },
      { unitName: "Box", conversionFactor: 100 }
    ];

    expect(formatPackHint(25, "Tablet", units)).toBe("2 Strip + 5 Tablet");
    expect(formatPackHint(100, "Tablet", units)).toBe("1 Box");
    expect(formatPackHint(120, "Tablet", units)).toBe("1 Box + 20 Tablet");
    expect(formatPackHint(5, "Tablet", units)).toBe("");
  });

  it("breaks down quantities into packaging hierarchy", () => {
    const units = [
      { unitName: "Tablet", conversionFactor: 1 },
      { unitName: "Strip", conversionFactor: 10 },
      { unitName: "Box", conversionFactor: 100 }
    ];

    const breakdown = breakDownToPacks(125, "Tablet", units);
    expect(breakdown).toEqual([
      { unitName: "Box", count: 1, conversionFactor: 100 },
      { unitName: "Strip", count: 2, conversionFactor: 10 },
      { unitName: "Tablet", count: 5, conversionFactor: 1 }
    ]);
  });
});

describe("financial metrics & margin calculations", () => {
  it("calculates gross profit and margin percentages accurately", () => {
    expect(calculateGrossProfit(1000000, 750000)).toBe(250000);
    expect(calculateGrossMarginPercent(1000000, 250000)).toBe(25.0);
    expect(calculateGrossMarginPercent(0, 0)).toBe(0);
  });

  it("calculates growth percentage comparison", () => {
    expect(calculateGrowthPercentage(120, 100)).toBe(20);
    expect(calculateGrowthPercentage(80, 100)).toBe(-20);
    expect(calculateGrowthPercentage(100, 0)).toBeNull();
  });
});

describe("domain formatting & user email synthesis", () => {
  it("extracts clean domain from various website URLs", () => {
    expect(extractDomainFromUrl("https://hafidzfarma.com")).toBe("hafidzfarma.com");
    expect(extractDomainFromUrl("http://www.hafidzfarma.com/dashboard")).toBe("hafidzfarma.com");
    expect(extractDomainFromUrl("hafidzfarma.com")).toBe("hafidzfarma.com");
    expect(extractDomainFromUrl("https://subdomain.apotek.co.id:8080/path")).toBe("subdomain.apotek.co.id");
    // Fallback when URL is empty, localhost, or invalid
    expect(extractDomainFromUrl(null)).toBe("hafidzfarma.com");
    expect(extractDomainFromUrl("http://localhost:5173")).toBe("hafidzfarma.com");
    expect(extractDomainFromUrl("127.0.0.1")).toBe("hafidzfarma.com");
  });

  it("validates username format properly", () => {
    expect(validateUsername("abukafa").valid).toBe(true);
    expect(validateUsername("kasir_1").valid).toBe(true);
    expect(validateUsername("apoteker.utama").valid).toBe(true);
    expect(validateUsername("ab").valid).toBe(false); // too short
    expect(validateUsername("user@domain").valid).toBe(false); // invalid symbol
    expect(validateUsername("").valid).toBe(false); // empty
  });

  it("synthesizes self-domain user email reliably", () => {
    expect(synthesizeUserEmail("abukafa", "https://hafidzfarma.com")).toBe("abukafa@hafidzfarma.com");
    expect(synthesizeUserEmail("KASIR_1", "http://www.hafidzfarma.com/")).toBe("kasir_1@hafidzfarma.com");
    expect(synthesizeUserEmail("admin", null)).toBe("admin@hafidzfarma.com");
  });

  it("parses root domain vs tenant subdomain across production and dev hosts", () => {
    const prodRoot = parseHostContext("https://apoteku.id/");
    expect(prodRoot.isRootDomain).toBe(true);
    expect(prodRoot.isSubdomain).toBe(false);
    expect(prodRoot.subdomain).toBeNull();
    expect(prodRoot.rootDomain).toBe("apoteku.id");

    const prodWww = parseHostContext("https://www.apoteku.id/login");
    expect(prodWww.isRootDomain).toBe(true);
    expect(prodWww.isSubdomain).toBe(false);
    expect(prodWww.subdomain).toBeNull();

    const prodTenant = parseHostContext("https://hafidzfarma.apoteku.id/");
    expect(prodTenant.isRootDomain).toBe(false);
    expect(prodTenant.isSubdomain).toBe(true);
    expect(prodTenant.subdomain).toBe("hafidzfarma");
    expect(prodTenant.rootDomain).toBe("apoteku.id");
    expect(prodTenant.rootOrigin).toBe("https://apoteku.id");

    const customDomainRoot = parseHostContext("https://domain.id/login");
    expect(customDomainRoot.isRootDomain).toBe(true);
    expect(customDomainRoot.isSubdomain).toBe(false);

    const customDomainSub = parseHostContext("https://sub.domain.id/login?mode=register");
    expect(customDomainSub.isRootDomain).toBe(false);
    expect(customDomainSub.isSubdomain).toBe(true);
    expect(customDomainSub.subdomain).toBe("sub");
    expect(customDomainSub.rootDomain).toBe("domain.id");

    const localRoot = parseHostContext("http://localhost:5173/");
    expect(localRoot.isRootDomain).toBe(true);
    expect(localRoot.isSubdomain).toBe(false);
    expect(localRoot.rootOrigin).toBe("http://localhost:5173");

    const localSub = parseHostContext("http://hafidzfarma.localhost:5173/login");
    expect(localSub.isRootDomain).toBe(false);
    expect(localSub.isSubdomain).toBe(true);
    expect(localSub.subdomain).toBe("hafidzfarma");
    expect(localSub.rootOrigin).toBe("http://localhost:5173");

    const ipHost = parseHostContext("http://127.0.0.1:5173/");
    expect(ipHost.isRootDomain).toBe(true);
    expect(ipHost.isLocalIp).toBe(true);
    expect(ipHost.isSubdomain).toBe(false);

    const sslipHost = parseHostContext("https://139-190-110-21.sslip.io/");
    expect(sslipHost.isRootDomain).toBe(true);
    expect(sslipHost.isTunnelHost).toBe(true);
    expect(sslipHost.isSubdomain).toBe(false);
  });

  it("extracts subdomain slugs and builds dynamic root/tenant URLs", () => {
    expect(normalizeSubdomainSlug("  Hafidz_Farma! ")).toBe("hafidzfarma");
    expect(extractSubdomainFromUrlOrHost("https://hafidzfarma.apoteku.id")).toBe("hafidzfarma");
    expect(extractSubdomainFromUrlOrHost("https://apoteku.id")).toBeNull();
    expect(extractSubdomainFromUrlOrHost(null)).toBeNull();

    expect(buildRootDomainUrl("/login", "http://hafidzfarma.localhost:5173/store")).toBe(
      "http://localhost:5173/login"
    );
    expect(buildTenantSubdomainUrl("hafidzfarma", "/login", "https://apoteku.id")).toBe(
      "https://hafidzfarma.apoteku.id/login"
    );
    expect(buildTenantSubdomainUrl("hafidzfarma", "/login?mode=register", "http://localhost:5173")).toBe(
      "http://hafidzfarma.localhost:5173/login?mode=register"
    );
  });

  it("filters users strictly to active tenant & subdomain while hiding SUPERADMIN and root-domain accounts", () => {
    const ctx = {
      tenantId: "tenant-hafidz",
      subdomain: "hafidzfarma",
      rootDomains: ["apoteku.id", "localhost"]
    };

    // Positif: staf tenant aktif dengan email subdomain yang cocok
    expect(
      isUserVisibleInTenantManagement(
        { tenantId: "tenant-hafidz", role: "OWNER", email: "owner@hafidzfarma.apoteku.id" },
        ctx
      )
    ).toBe(true);
    expect(
      isUserVisibleInTenantManagement(
        { tenantId: "tenant-hafidz", role: "CASHIER", email: "kasir@hafidzfarma.com" },
        ctx
      )
    ).toBe(true);

    // Negatif: SUPERADMIN dengan tenantId null atau bahkan tenantId sama harus disembunyikan
    expect(
      isUserVisibleInTenantManagement(
        { tenantId: null, role: "SUPERADMIN", email: "superadmin@apoteku.id" },
        ctx
      )
    ).toBe(false);
    expect(
      isUserVisibleInTenantManagement(
        { tenantId: "tenant-hafidz", role: "SUPERADMIN", email: "admin@hafidzfarma.apoteku.id" },
        ctx
      )
    ).toBe(false);

    // Negatif: user non-superadmin tapi memakai root domain platform
    expect(
      isUserVisibleInTenantManagement(
        { tenantId: "tenant-hafidz", role: "OWNER", email: "admin@apoteku.id" },
        ctx
      )
    ).toBe(false);
    expect(
      isUserVisibleInTenantManagement(
        { tenantId: "tenant-hafidz", role: "OWNER", email: "admin@localhost" },
        ctx
      )
    ).toBe(false);

    // Negatif: user dari tenant lain atau subdomain tenant lain
    expect(
      isUserVisibleInTenantManagement(
        { tenantId: "tenant-berkah", role: "CASHIER", email: "kasir@berkah.apoteku.id" },
        ctx
      )
    ).toBe(false);
    expect(
      isUserVisibleInTenantManagement(
        { tenantId: "tenant-hafidz", role: "CASHIER", email: "kasir@berkah.apoteku.id" },
        ctx
      )
    ).toBe(false);

    // Negatif: context tanpa tenantId (misal root domain tanpa tenant aktif)
    expect(
      isUserVisibleInTenantManagement(
        { tenantId: "tenant-hafidz", role: "CASHIER", email: "kasir@hafidzfarma.apoteku.id" },
        { tenantId: null, subdomain: null }
      )
    ).toBe(false);
  });
});

