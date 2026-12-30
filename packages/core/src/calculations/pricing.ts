/**
 * Multi-Unit Conversion & Pharmacy Pricing Calculations
 */

/**
 * Konversi kemasan ke satuan dasar (misal: 2 Strip @ 10 Tablet = 20 Tablet)
 */
export function convertPackageToBase(packageQty: number, conversionFactor: number): number {
  const safeQty = Math.max(0, packageQty || 0);
  const factor = Math.max(1, conversionFactor || 1);
  return safeQty * factor;
}

/**
 * Konversi satuan dasar ke kemasan dan sisa pecahan (misal: 25 Tablet dengan factor 10 = 2 Strip sisa 5 Tablet)
 */
export function convertBaseToPackage(
  baseQty: number,
  conversionFactor: number
): { packages: number; remainingBase: number } {
  const safeQty = Math.max(0, baseQty || 0);
  const factor = Math.max(1, conversionFactor || 1);
  const packages = Math.floor(safeQty / factor);
  const remainingBase = safeQty % factor;

  return { packages, remainingBase };
}

/**
 * Menghitung Harga Jual Apotek (HJA) berdasarkan HNA, PPN (default 11%), dan Margin %
 * Rumus: HNA * (1 + PPN%) * (1 + Margin%)
 */
export function calculateSellingPrice(
  hna: number,
  marginPercent: number,
  taxPercent: number = 11
): number {
  const safeHna = Math.max(0, hna || 0);
  const safeMargin = Math.max(0, marginPercent || 0);
  const safeTax = Math.max(0, taxPercent || 0);

  const priceWithTax = safeHna * (1 + safeTax / 100);
  const sellingPrice = priceWithTax * (1 + safeMargin / 100);

  return Math.round(sellingPrice);
}

/**
 * Menghitung Margin Keuntungan Riil (%) dari Harga Beli dan Harga Jual
 * Rumus: ((Harga Jual - Harga Beli) / Harga Jual) * 100
 */
export function calculateMarginPercent(buyPrice: number, sellPrice: number): number {
  if (sellPrice <= 0 || buyPrice < 0) return 0;
  const margin = ((sellPrice - buyPrice) / sellPrice) * 100;
  return Math.round(margin * 100) / 100;
}

/**
 * Menghitung Nilai Faktur per Item dengan Diskon Bertingkat (Disc 1 + Disc 2)
 */
export function calculateInvoiceLineNet(
  qty: number,
  unitPrice: number,
  disc1Percent: number = 0,
  disc2Percent: number = 0
): { bruto: number; discountAmount: number; netto: number } {
  const safeQty = Math.max(0, qty || 0);
  const safePrice = Math.max(0, unitPrice || 0);
  const d1 = Math.max(0, Math.min(100, disc1Percent || 0));
  const d2 = Math.max(0, Math.min(100, disc2Percent || 0));

  const bruto = safeQty * safePrice;
  const afterD1 = bruto * (1 - d1 / 100);
  const netto = Math.round(afterD1 * (1 - d2 / 100));
  const discountAmount = bruto - netto;

  return {
    bruto,
    discountAmount,
    netto
  };
}

/**
 * Menghitung Laba Kotor (Gross Profit)
 * Rumus: Omzet - HPP (Cost of Goods Sold)
 */
export function calculateGrossProfit(revenue: number, cost: number): number {
  return Math.round((Number(revenue) || 0) - (Number(cost) || 0));
}

/**
 * Menghitung Persentase Margin Laba Kotor (Gross Margin %)
 * Rumus: (Laba Kotor / Total Omzet) * 100
 */
export function calculateGrossMarginPercent(revenue: number, grossProfit: number): number {
  const rev = Number(revenue) || 0;
  const profit = Number(grossProfit) || 0;
  if (rev <= 0) return 0;
  return Math.round(((profit / rev) * 100) * 10) / 10;
}

/**
 * Menghitung pertumbuhan / trend periode berjalan dibanding periode sebelumnya (%)
 * Rumus: ((Nilai Saat Ini - Nilai Sebelumnya) / Nilai Sebelumnya) * 100
 */
export function calculateGrowthPercentage(current: number, previous: number): number | null {
  const prev = Number(previous) || 0;
  const curr = Number(current) || 0;
  if (prev <= 0) return null;
  return Math.round(((curr - prev) / prev) * 100);
}

export interface PriceGrowthCalculation {
  baseHna: number;
  growPrice: number;
  growPercent: number;
  newCatalogHna: number;
}

/**
 * Menghitung HNA Beli Netto per satuan setelah Diskon 1 (%) dan Diskon 2 (%).
 */
export function calculateNetUnitBuyPrice(
  buyPrice: number,
  disc1Percent: number = 0,
  disc2Percent: number = 0
): number {
  const safePrice = Math.max(0, Number.isFinite(Number(buyPrice)) ? Number(buyPrice) : 0);
  const d1 = Math.max(0, Math.min(100, Number.isFinite(Number(disc1Percent)) ? Number(disc1Percent) : 0));
  const d2 = Math.max(0, Math.min(100, Number.isFinite(Number(disc2Percent)) ? Number(disc2Percent) : 0));
  return Math.round(safePrice * (1 - d1 / 100) * (1 - d2 / 100));
}

/**
 * Menghitung balik HNA Beli Bruto per satuan dari target HNA Netto dan Diskon 1/2 (%)
 * untuk sinkronisasi 2-arah saat user mengubah Grow Harga secara langsung ketika diskon aktif.
 */
export function calculateGrossBuyPriceFromNet(
  netBuyPrice: number,
  disc1Percent: number = 0,
  disc2Percent: number = 0
): number {
  const safeNet = Math.max(0, Number.isFinite(Number(netBuyPrice)) ? Number(netBuyPrice) : 0);
  const d1 = Math.max(0, Math.min(100, Number.isFinite(Number(disc1Percent)) ? Number(disc1Percent) : 0));
  const d2 = Math.max(0, Math.min(100, Number.isFinite(Number(disc2Percent)) ? Number(disc2Percent) : 0));
  const netFactor = (1 - d1 / 100) * (1 - d2 / 100);
  if (netFactor <= 0) return 0;
  return Math.max(0, Math.round(safeNet / netFactor));
}

/**
 * Menghitung Grow (%) dan HNA Baru dari HNA Katalog Lama + Grow Harga (mengizinkan nilai negatif).
 * Digunakan saat user menginput nominal Grow Harga secara langsung (2-arah dengan HNA Beli).
 * Rumus:
 *   newCatalogHna = max(0, round(oldCatalogHna + growPrice))
 *   growPercent   = oldCatalogHna > 0 ? round(((newCatalogHna - oldCatalogHna) / oldCatalogHna) * 100, 2) : 0
 */
export function calculatePriceGrowth(
  oldCatalogHna: number,
  growPrice: number
): PriceGrowthCalculation {
  const safeBase = Math.max(0, Number.isFinite(Number(oldCatalogHna)) ? Number(oldCatalogHna) : 0);
  const safeGrow = Number.isFinite(Number(growPrice)) ? Number(growPrice) : 0;
  const newCatalogHna = Math.max(0, Math.round(safeBase + safeGrow));
  const effectiveDelta = safeBase > 0 ? newCatalogHna - safeBase : Math.round(safeGrow);
  const growPercent =
    safeBase > 0 ? Math.round((effectiveDelta / safeBase) * 10000) / 100 : 0;

  return {
    baseHna: safeBase,
    growPrice: Math.round(safeGrow),
    growPercent,
    newCatalogHna
  };
}

/**
 * Menghitung Grow Harga (Rp) dan Grow (%) secara otomatis ketika user menginput
 * HNA Beli Baru (serta Diskon 1/2 %) dibandingkan terhadap HNA Katalog Lama (tanpa double-counting).
 * Rumus:
 *   newCatalogHna = round(newBuyPrice * (1 - disc1/100) * (1 - disc2/100))
 *   growPrice     = oldCatalogHna > 0 ? round(newCatalogHna - oldCatalogHna) : 0
 *   growPercent   = oldCatalogHna > 0 ? round(((newCatalogHna - oldCatalogHna) / oldCatalogHna) * 100, 2) : 0
 */
export function calculatePriceGrowthFromCatalog(
  oldCatalogHna: number,
  newBuyPrice: number,
  disc1Percent: number = 0,
  disc2Percent: number = 0
): PriceGrowthCalculation {
  const safeOld = Math.max(0, Number.isFinite(Number(oldCatalogHna)) ? Number(oldCatalogHna) : 0);
  const newCatalogHna = calculateNetUnitBuyPrice(newBuyPrice, disc1Percent, disc2Percent);
  const growPrice = safeOld > 0 ? Math.round(newCatalogHna - safeOld) : 0;
  const growPercent =
    safeOld > 0 ? Math.round(((newCatalogHna - safeOld) / safeOld) * 10000) / 100 : 0;

  return {
    baseHna: safeOld,
    growPrice,
    growPercent,
    newCatalogHna
  };
}

export interface UnitSalePriceTiers {
  salePriceGeneral: number;
  salePriceResep: number;
  salePriceGrosir: number;
  salePriceDelivery: number;
  salePriceMember: number;
}

/**
 * Menyesuaikan 5 tier Harga Jual (HJA) secara proporsional mempertahankan margin % lama
 * saat HNA beli katalog berubah: newSale = round(oldSale * (newBuy / oldBuy)).
 * Tier yang belum diisi (<= 0) atau jika HNA lama/baru <= 0 tidak diubah agar aman.
 */
export function calculateProportionalSalePrices(
  oldBuyPrice: number,
  newBuyPrice: number,
  currentPrices: UnitSalePriceTiers
): { prices: UnitSalePriceTiers; changed: boolean } {
  const oldBuy = Number(oldBuyPrice) || 0;
  const newBuy = Number(newBuyPrice) || 0;

  const safeCurrent: UnitSalePriceTiers = {
    salePriceGeneral: Math.max(0, Math.round(Number(currentPrices.salePriceGeneral) || 0)),
    salePriceResep: Math.max(0, Math.round(Number(currentPrices.salePriceResep) || 0)),
    salePriceGrosir: Math.max(0, Math.round(Number(currentPrices.salePriceGrosir) || 0)),
    salePriceDelivery: Math.max(0, Math.round(Number(currentPrices.salePriceDelivery) || 0)),
    salePriceMember: Math.max(0, Math.round(Number(currentPrices.salePriceMember) || 0))
  };

  if (oldBuy <= 0 || newBuy <= 0 || oldBuy === newBuy) {
    return { prices: safeCurrent, changed: false };
  }

  const ratio = newBuy / oldBuy;
  const scale = (price: number) => (price > 0 ? Math.max(0, Math.round(price * ratio)) : 0);

  const next: UnitSalePriceTiers = {
    salePriceGeneral: scale(safeCurrent.salePriceGeneral),
    salePriceResep: scale(safeCurrent.salePriceResep),
    salePriceGrosir: scale(safeCurrent.salePriceGrosir),
    salePriceDelivery: scale(safeCurrent.salePriceDelivery),
    salePriceMember: scale(safeCurrent.salePriceMember)
  };

  const changed =
    next.salePriceGeneral !== safeCurrent.salePriceGeneral ||
    next.salePriceResep !== safeCurrent.salePriceResep ||
    next.salePriceGrosir !== safeCurrent.salePriceGrosir ||
    next.salePriceDelivery !== safeCurrent.salePriceDelivery ||
    next.salePriceMember !== safeCurrent.salePriceMember;

  return { prices: next, changed };
}

export type DirectPurchaseAccount = "KAS_LACI" | "KAS_BRANKAS" | "BANK_TRANSFER";

/**
 * Menormalkan string akun / metode pembayaran (mis. "TRANSFER_BRI", "BILYET_GIRO",
 * "KAS_BRANKAS", "KAS_KASIR", "KAS_LACI") menjadi kategori akun kas baku.
 */
export function normalizeCashAccountFromMethod(
  rawAccountOrMethod?: string | null
): DirectPurchaseAccount {
  const upper = String(rawAccountOrMethod || "KAS_LACI").trim().toUpperCase();
  if (upper.includes("BRANKAS")) return "KAS_BRANKAS";
  if (
    upper.includes("BANK") ||
    upper.includes("TRANSFER") ||
    upper.includes("GIRO") ||
    upper.includes("BCA") ||
    upper.includes("BRI") ||
    upper.includes("MANDIRI")
  ) {
    return "BANK_TRANSFER";
  }
  return "KAS_LACI";
}

export interface DirectPurchaseCashValidationInput {
  paymentAccount: DirectPurchaseAccount | string;
  grandTotal: number;
  isShiftOpen: boolean;
  drawerExpectedCash: number;
  actionLabel?: string;
}

export interface DirectPurchaseCashValidationResult {
  allowed: boolean;
  code?: "SHIFT_CLOSED" | "INSUFFICIENT_BALANCE";
  reason?: string;
  remainingAfterPurchase?: number;
}

/**
 * Validasi sumber dana Pembelian Langsung & Pelunasan Hutang (dipakai bersama UI & Backend):
 * - KAS_LACI wajib shift kasir aktif di cabang tsb DAN saldo laci >= grandTotal.
 * - KAS_BRANKAS & BANK_TRANSFER selalu diizinkan tanpa bergantung status shift kasir.
 */
export function validateDirectPurchaseCashSource(
  input: DirectPurchaseCashValidationInput
): DirectPurchaseCashValidationResult {
  const account = String(input.paymentAccount || "KAS_LACI").trim().toUpperCase();
  const total = Math.max(0, Number.isFinite(Number(input.grandTotal)) ? Number(input.grandTotal) : 0);
  const drawerCash = Math.max(
    0,
    Number.isFinite(Number(input.drawerExpectedCash)) ? Number(input.drawerExpectedCash) : 0
  );
  const label = (input.actionLabel || "Pembelian").trim();

  if (account === "KAS_LACI") {
    if (!input.isShiftOpen) {
      return {
        allowed: false,
        code: "SHIFT_CLOSED",
        reason:
          "Shift kasir pada cabang ini belum dibuka. Silakan buka shift di POS (F10) atau pilih sumber dana Kas Brankas / Transfer Bank."
      };
    }
    if (total > drawerCash) {
      return {
        allowed: false,
        code: "INSUFFICIENT_BALANCE",
        reason: `Saldo Kas Laci Kasir tidak mencukupi (Tersedia Rp ${Math.round(drawerCash).toLocaleString("id-ID")}, Total ${label} Rp ${Math.round(total).toLocaleString("id-ID")}). Silakan pilih Kas Brankas atau Transfer Bank.`
      };
    }
    return {
      allowed: true,
      remainingAfterPurchase: Math.max(0, Math.round(drawerCash - total))
    };
  }

  return { allowed: true };
}

/**
 * Menyusun deskripsi terstruktur pada cash_mutations.description agar nama toko bebas
 * & catatan pembelian langsung tersimpan konsisten tanpa perlu kolom DB tambahan.
 */
export function formatDirectPurchaseDescription(params: {
  vendorName?: string | null;
  notes?: string | null;
}): string {
  const vendor = String(params.vendorName || "").replace(/[\[\]]/g, "").trim();
  const note = String(params.notes || "").trim();

  if (vendor && note) return `[Toko: ${vendor}] ${note}`;
  if (vendor) return `[Toko: ${vendor}] Pembelian Langsung`;
  if (note) return `Pembelian Langsung — ${note}`;
  return "Pembelian Langsung";
}

/**
 * Mem-parsing kembali nama toko bebas & catatan dari cash_mutations.description.
 */
export function parseDirectPurchaseDescription(description?: string | null): {
  vendorName?: string;
  notes?: string;
} {
  const raw = String(description || "").trim();
  if (!raw) return {};

  const vendorMatch = raw.match(/^\[Toko:\s*([^\]]+)\]\s*(.*)$/i);
  if (vendorMatch) {
    const vendorName = vendorMatch[1].trim() || undefined;
    const rest = vendorMatch[2].trim();
    const notes = rest && rest.toLowerCase() !== "pembelian langsung" ? rest : undefined;
    return { vendorName, notes };
  }

  const noteOnlyMatch = raw.match(/^Pembelian Langsung\s*[—-]\s*(.+)$/i);
  if (noteOnlyMatch) {
    return { notes: noteOnlyMatch[1].trim() || undefined };
  }

  if (raw.toLowerCase() === "pembelian langsung") {
    return {};
  }

  return { notes: raw };
}




