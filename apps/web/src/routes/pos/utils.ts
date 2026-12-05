import type { PriceTier, CheckoutResult, ClinicService, Product } from "./types";

export function generateInvoiceNo(tier?: PriceTier): string {
  const d = new Date();
  const ymd = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, "0")}${String(d.getDate()).padStart(2, "0")}`;
  const rnd = Math.floor(1000 + Math.random() * 9000);
  const prefix = tier === "prescription" ? "RSP" : "INV";
  return `${prefix}/${ymd}/${rnd}`;
}

export function toValidPriceTier(tier?: any): PriceTier {
  if (!tier || typeof tier !== "string") return "general";
  const t = tier.toLowerCase().trim();
  if (t === "resep" || t === "prescription") return "prescription";
  if (t === "grosir" || t === "wholesale") return "wholesale";
  if (t === "member") return "member";
  if (t === "delivery" || t === "antar") return "delivery";
  return "general";
}

export const RAW_MODE_CONFIG: Record<PriceTier, {
  name: string;
  shortName: string;
  badge: string;
  badgeBg: string;
  badgeText: string;
  borderActive: string;
  accentColor: string;
  hint: string;
}> = {
  general: {
    name: "Penjualan Umum (OTC)",
    shortName: "Umum",
    badge: "🟢 UMUM",
    badgeBg: "bg-emerald-50 text-emerald-800 border-emerald-300",
    badgeText: "text-emerald-700",
    borderActive: "border-emerald-500",
    accentColor: "#10b981",
    hint: "Penjualan bebas & alkes langsung tanpa resep dokter."
  },
  prescription: {
    name: "Resep Dokter & Racikan",
    shortName: "Resep",
    badge: "🔵 RESEP DOKTER",
    badgeBg: "bg-blue-50 text-[#0c2e7a] border-blue-300",
    badgeText: "text-[#1d63d8]",
    borderActive: "border-[#1d63d8]",
    accentColor: "#1d63d8",
    hint: "Pelayanan resep dokter, obat keras (K), tuslah, embalase & cetak etiket obat."
  },
  member: {
    name: "Pelanggan Member",
    shortName: "Member",
    badge: "🟡 MEMBER",
    badgeBg: "bg-amber-50 text-amber-900 border-amber-300",
    badgeText: "text-amber-800",
    borderActive: "border-amber-500",
    accentColor: "#f59e0b",
    hint: "Pelanggan tetap terdaftar dengan akumulasi loyalty points & potongan member."
  },
  wholesale: {
    name: "Grosir / Faskes Rekanan",
    shortName: "Grosir",
    badge: "🟣 GROSIR",
    badgeBg: "bg-purple-50 text-purple-900 border-purple-300",
    badgeText: "text-purple-800",
    borderActive: "border-purple-500",
    accentColor: "#8b5cf6",
    hint: "Pembelian volume besar untuk klinik, bidan, dokter, atau apotek rekanan."
  },
  delivery: {
    name: "Pesanan Antar / Delivery",
    shortName: "Delivery",
    badge: "🟠 DELIVERY",
    badgeBg: "bg-orange-50 text-orange-900 border-orange-300",
    badgeText: "text-orange-800",
    borderActive: "border-orange-500",
    accentColor: "#ea580c",
    hint: "Pesanan via WhatsApp/Telepon untuk diantar ke alamat rumah pasien."
  }
};

export const MODE_CONFIG: Record<string, {
  name: string;
  shortName: string;
  badge: string;
  badgeBg: string;
  badgeText: string;
  borderActive: string;
  accentColor: string;
  hint: string;
}> = new Proxy(RAW_MODE_CONFIG as any, {
  get(target, prop: string) {
    if (typeof prop === "string" && prop in target) return target[prop];
    const valid = toValidPriceTier(prop);
    return target[valid] || target.general;
  }
});

export const defaultClinicServices: ClinicService[] = [
  { id: "srv-gds", code: "GULA_DARAH", name: "Cek Gula Darah Sewaktu (GDS)", category: "PEMERIKSAAN", tariff: 15000, description: "Pemeriksaan kadar glukosa darah kapiler." },
  { id: "srv-kolesterol", code: "KOLESTEROL", name: "Cek Kolesterol Total", category: "PEMERIKSAAN", tariff: 25000, description: "Pemeriksaan kolesterol total kapiler." },
  { id: "srv-asamurat", code: "ASAM_URAT", name: "Cek Asam Urat (Uric Acid)", category: "PEMERIKSAAN", tariff: 15000, description: "Pemeriksaan kadar asam urat kapiler." },
  { id: "srv-tensi", code: "TENSI_DARAH", name: "Pemeriksaan Tekanan Darah (Tensi)", category: "PEMERIKSAAN", tariff: 5000, description: "Pemeriksaan tekanan darah digital/tensimeter." },
  { id: "srv-injeksi", code: "INJEKSI_VIT", name: "Jasa Injeksi / Suntik Vitamin", category: "TINDAKAN", tariff: 20000, description: "Jasa penyuntikan obat/vitamin." },
  { id: "srv-verband", code: "GANTI_VERBAND", name: "Perawatan Luka & Ganti Verband", category: "TINDAKAN", tariff: 30000, description: "Pembersihan luka minor & ganti perban." },
  { id: "srv-konsul", code: "KONSULTASI_PIO", name: "Konsultasi Apoteker Khusus (PIO)", category: "KONSULTASI", tariff: 10000, description: "Konseling mendalam mengenai obat." }
];

export function formatTime(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m.toString().padStart(2, "0")}:${s.toString().padStart(2, "0")}`;
}

export function buildReceiptPreviewText(
  res: CheckoutResult,
  tenantName = "APOTEK HAFIDZ FARMA",
  branch?: any
): string {
  const p = res.payload;
  const branchPharmacist = Array.isArray(branch?.pharmacistName)
    ? (branch.pharmacistName[0] || "-")
    : (branch?.pharmacistName || "-");
  const lines = [
    "========================================",
    `          ${(tenantName || "APOTEK HAFIDZ FARMA").toUpperCase()}          `,
    `      ${branch?.name || "KOTA TASIKMALAYA"}      `,
    `Telp: ${branch?.phone || "-"}`,
    `SIA: ${branch?.siaNumber || branch?.sia || "-"}`,
    `Apoteker: ${branchPharmacist}`,
    "========================================",
    `No. Faktur: ${res.invoiceNumber}`,
    `Waktu     : ${new Date(res.transactionTime).toLocaleString("id-ID")}`,
    `Kasir     : ${p.cashierName}`,
    `Mode / Tier: ${p.customerType}`,
    `Pelanggan : ${p.customerName || "Umum"}`,
    p.doctorName ? `Dokter    : ${p.doctorName.toLowerCase().startsWith("dr") ? p.doctorName : "dr. " + p.doctorName}` : "",
    "----------------------------------------",
    ...p.items
      .filter((i: any) => !i.isVoided && Number(i.quantity || 0) > 0)
      .map((i) => {
        const line1 = `${i.name.slice(0, 24)} (${i.selectedUnit})`;
        const line2 = `${i.quantity} x Rp ${i.unitPrice.toLocaleString("id-ID")} = Rp ${i.subtotal.toLocaleString("id-ID")}`;
        const signa = (i.dosageRules || i.dosageInstruction) ? `   Signa: ${i.dosageRules || i.dosageInstruction}` : "";
        return `${line1}\n  ${line2}${signa ? "\n" + signa : ""}`;
      }),
    "----------------------------------------",
    `Subtotal       : Rp ${p.subtotal.toLocaleString("id-ID")}`,
    p.invoiceDiscount > 0 ? `Diskon Faktur  : -Rp ${p.invoiceDiscount.toLocaleString("id-ID")}` : "",
    (p.tuslahAmount || 0) > 0 ? `Tuslah (Jasa)  : Rp ${(p.tuslahAmount || 0).toLocaleString("id-ID")}` : "",
    (p.embalaseAmount || 0) > 0 ? `Embalase       : Rp ${(p.embalaseAmount || 0).toLocaleString("id-ID")}` : "",
    (p.serviceFee || 0) > 0 ? `Biaya Jasa     : Rp ${(p.serviceFee || 0).toLocaleString("id-ID")}${p.serviceFeeNote ? " (" + p.serviceFeeNote + ")" : ""}` : "",
    (p.shippingCost || 0) > 0 ? `Ongkir (${p.shippingCourier || "Kurir"}): Rp ${(p.shippingCost || 0).toLocaleString("id-ID")}` : "",
    p.taxAmount > 0 ? `PPN (11%)      : Rp ${p.taxAmount.toLocaleString("id-ID")}` : "",
    p.roundingAmount !== 0 ? `Pembulatan     : Rp ${p.roundingAmount.toLocaleString("id-ID")}` : "",
    "----------------------------------------",
    `TOTAL AKHIR    : Rp ${p.grandTotal.toLocaleString("id-ID")}`,
    ...(p.paymentMethod === "TEMPO"
      ? [
          `METODE         : BON / TEMPO (PIUTANG)`,
          `Uang Muka (DP) : Rp ${(p.cashPaid || 0).toLocaleString("id-ID")}`,
          `Sisa Piutang   : Rp ${Math.max(0, p.grandTotal - (p.cashPaid || 0)).toLocaleString("id-ID")}`
        ]
      : [
          `Pembayaran     : Rp ${p.cashPaid.toLocaleString("id-ID")} (${p.paymentMethod})`,
          `Kembalian      : Rp ${p.changeAmount.toLocaleString("id-ID")}`
        ]),
    "========================================",
    "    Terima kasih atas kunjungan Anda    ",
    "         Semoga Lekas Sembuh            ",
    "========================================"
  ].filter(Boolean);

  return lines.join("\n");
}

export function playBeep(success = true): void {
  try {
    const audioCtx = new (window.AudioContext || (window as any).webkitAudioContext)();
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.connect(gain);
    gain.connect(audioCtx.destination);
    if (success) {
      osc.frequency.setValueAtTime(880, audioCtx.currentTime);
      gain.gain.setValueAtTime(0.2, audioCtx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.01, audioCtx.currentTime + 0.12);
      osc.start();
      osc.stop(audioCtx.currentTime + 0.12);
    } else {
      osc.frequency.setValueAtTime(220, audioCtx.currentTime);
      gain.gain.setValueAtTime(0.3, audioCtx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.01, audioCtx.currentTime + 0.25);
      osc.start();
      osc.stop(audioCtx.currentTime + 0.25);
    }
  } catch (_) {}
}

export function getAvailableStock(product: Product): number {
  if (
    (product as any)?.productType === "SERVICE" ||
    product?.sku === "SYS-JASA" ||
    product?.sku === "SYS-ONGKIR" ||
    product?.sku?.startsWith("SYS-")
  ) {
    return 999999;
  }
  return product.batches.reduce((sum, b) => sum + b.stock, 0);
}

