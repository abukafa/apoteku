import { readXlsxWorkbook } from "./xlsx-reader.js";
import type { XlsxSheetInput, CellValue, XlsxCellSpec } from "./xlsx-writer.js";
import { classifyProductPair } from "./product-name-classifier.js";

export const AUDIT_SHEET_ORDER = ["HF6 - CENTRAL", "HF1", "HF2", "HF3", "HF4", "HF5"] as const;
export const AUDIT_SHEET_TO_CODE: Record<string, string> = {
  "HF6 - CENTRAL": "HF6",
  HF1: "HF1",
  HF2: "HF2",
  HF3: "HF3",
  HF4: "HF4",
  HF5: "HF5"
};

export interface VpsAuditProduct {
  sku: string;
  barcode: string;
  name: string;
  baseUnit: string;
}

export function cleanPlu(raw?: string): string {
  return (raw || "")
    .trim()
    .replace(/^[\\`'"]+/, "")
    .trim();
}

export function normalizeName(raw?: string): string {
  return (raw || "")
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function compactNameKey(raw?: string): string {
  return normalizeName(raw).replace(/\s+/g, "");
}

export function parseIdNumber(raw?: string): number {
  if (!raw) return 0;
  let s = raw.trim();
  if (!s) return 0;
  if (s.includes(",") && s.includes(".")) {
    s = s.replace(/\./g, "").replace(",", ".");
  } else if (s.includes(",")) {
    s = s.replace(",", ".");
  } else if (/^-?\d{1,3}(\.\d{3})+$/.test(s)) {
    s = s.replace(/\./g, "");
  }
  const n = Number(s);
  return Number.isFinite(n) ? n : 0;
}

interface UniqueAuditItem {
  plu: string;
  name: string;
  compactKey: string;
  unit: string;
  stock: number;
  hasPositiveStockAnySheet: boolean;
  buyPrice: number;
  saleGeneral: number;
  marginGeneral: number;
  saleResep: number;
  marginResep: number;
  saleGrosir: number;
  marginGrosir: number;
  disc: number;
  supplier: string;
  sources: string[];
  auditStatus: string;
  auditStyle: number;
  matchedVpsName: string;
  matchClassLabel: string;
  matchClassStyle: number;
  matchReason: string;
}

export function buildUniqueAuditSheets(
  sourceXlsxPath: string,
  vpsProducts: VpsAuditProduct[]
): {
  sheets: XlsxSheetInput[];
  stats: Record<string, unknown>;
} {
  const byCompact = new Map<string, VpsAuditProduct>();
  const bySku = new Map<string, VpsAuditProduct>();
  const byBarcode = new Map<string, VpsAuditProduct>();

  for (const rec of vpsProducts) {
    const cn = compactNameKey(rec.name);
    if (cn && !byCompact.has(cn)) byCompact.set(cn, rec);
    const cs = cleanPlu(rec.sku).toUpperCase();
    if (cs && !bySku.has(cs)) bySku.set(cs, rec);
    const cb = cleanPlu(rec.barcode).toUpperCase();
    if (cb && !byBarcode.has(cb)) byBarcode.set(cb, rec);
  }

  function auditVps(
    plu: string,
    compactName: string
  ): { label: string; style: number; bucket: "ADA" | "BEDA_NAMA" | "BELUM"; vpsName: string } {
    if (byCompact.has(compactName)) {
      return {
        label: "SUDAH ADA",
        style: 4,
        bucket: "ADA",
        vpsName: byCompact.get(compactName)?.name || ""
      };
    }
    const up = cleanPlu(plu).toUpperCase();
    const matchedSku =
      (up && bySku.get(up)) ||
      (up.length >= 13 && /^\d+$/.test(up) ? bySku.get(up.slice(-6)) : undefined) ||
      (up ? byBarcode.get(up) : undefined);

    if (matchedSku) {
      return {
        label: `SKU SAMA / NAMA BEDA (${matchedSku.name})`,
        style: 5,
        bucket: "BEDA_NAMA",
        vpsName: matchedSku.name
      };
    }
    return { label: "BELUM ADA", style: 6, bucket: "BELUM", vpsName: "" };
  }

  const sheets = readXlsxWorkbook(sourceXlsxPath);
  const sheetByName = new Map(sheets.map((s) => [s.name, s]));
  const uniqueMap = new Map<string, UniqueAuditItem>();
  const sheetParsedCounts: Array<{ code: string; sheet: string; rows: number; pos: number; zeroNeg: number }> = [];
  let totalSourceRows = 0;

  for (const sheetName of AUDIT_SHEET_ORDER) {
    const sheet = sheetByName.get(sheetName);
    if (!sheet) continue;
    const code = AUDIT_SHEET_TO_CODE[sheetName];
    let headerSeen = false;
    let count = 0;
    let pos = 0;
    let zeroNeg = 0;

    for (const r of sheet.rows) {
      const a = r.cells["A"] || "";
      const b = r.cells["B"] || "";
      if (a === "PLU" && b === "Nama Obat") {
        headerSeen = true;
        continue;
      }
      if (!headerSeen || !b.trim()) continue;

      count++;
      totalSourceRows++;
      const stockNum = parseIdNumber(r.cells["F"]);
      if (stockNum > 0) pos++;
      else zeroNeg++;

      const plu = cleanPlu(a);
      const name = b.trim();
      const ck = compactNameKey(name) || plu.toUpperCase() || `${code}-${r.rowNum}`;
      const supplierVal = (r.cells["O"] || "").trim();

      const existing = uniqueMap.get(ck);
      if (existing) {
        if (!existing.sources.includes(code)) existing.sources.push(code);
        if (stockNum > 0) existing.hasPositiveStockAnySheet = true;
        if (!existing.supplier && supplierVal) existing.supplier = supplierVal;
        if (!existing.plu && plu) existing.plu = plu;
        if (existing.auditStyle === 6 && plu) {
          const retry = auditVps(plu, ck);
          if (retry.bucket !== "BELUM") {
            existing.auditStatus = retry.label;
            existing.auditStyle = retry.style;
            existing.matchedVpsName = retry.vpsName;
          }
        }
        continue;
      }

      const audit = auditVps(plu, ck);
      uniqueMap.set(ck, {
        plu,
        name,
        compactKey: ck,
        unit: (r.cells["D"] || "").trim(),
        stock: stockNum,
        hasPositiveStockAnySheet: stockNum > 0,
        buyPrice: parseIdNumber(r.cells["G"]),
        saleGeneral: parseIdNumber(r.cells["H"]),
        marginGeneral: parseIdNumber(r.cells["I"]),
        saleResep: parseIdNumber(r.cells["J"]),
        marginResep: parseIdNumber(r.cells["K"]),
        saleGrosir: parseIdNumber(r.cells["L"]),
        marginGrosir: parseIdNumber(r.cells["M"]),
        disc: parseIdNumber(r.cells["N"]),
        supplier: supplierVal,
        sources: [code],
        auditStatus: audit.label,
        auditStyle: audit.style,
        matchedVpsName: audit.vpsName,
        matchClassLabel: "",
        matchClassStyle: 0,
        matchReason: ""
      });
    }

    sheetParsedCounts.push({ code, sheet: sheetName, rows: count, pos, zeroNeg });
  }

  const sortedItems = Array.from(uniqueMap.values()).sort((a, b) =>
    a.name.localeCompare(b.name, "id-ID", { sensitivity: "base" })
  );

  const belumByPlu = new Map<string, UniqueAuditItem[]>();
  for (const it of sortedItems) {
    if (it.auditStyle === 6 && it.plu) {
      const k = it.plu.toUpperCase();
      const arr = belumByPlu.get(k) || [];
      arr.push(it);
      belumByPlu.set(k, arr);
    }
  }

  let countAda = 0;
  let countBedaNama = 0;
  let countBelum = 0;
  let clsIdentik = 0;
  let clsIdentikEjaan = 0;
  let clsIdentikEjaanPos = 0;
  let clsMirip = 0;
  let clsMiripPos = 0;
  let clsBedaTotal = 0;
  let clsBedaTotalPos = 0;
  let clsBelumAman = 0;
  let clsBelumAmanPos = 0;
  let clsBelumBentrok = 0;
  let clsBelumBentrokPos = 0;

  for (const it of sortedItems) {
    if (it.auditStyle === 4) {
      countAda++;
      clsIdentik++;
      it.matchClassLabel = "BENAR-BENAR IDENTIK";
      it.matchClassStyle = 4;
      it.matchReason = "Nama produk sudah cocok persis di PostgreSQL VPS";
    } else if (it.auditStyle === 5) {
      countBedaNama++;
      const pair = classifyProductPair(it.name, it.matchedVpsName);
      if (pair.cls === "IDENTIK") {
        clsIdentikEjaan++;
        if (it.hasPositiveStockAnySheet) clsIdentikEjaanPos++;
        it.matchClassLabel = "BENAR-BENAR IDENTIK (Beda Ejaan)";
        it.matchClassStyle = 7;
        it.matchReason = `${pair.reason} (VPS: ${it.matchedVpsName})`;
      } else if (pair.cls === "MIRIP") {
        clsMirip++;
        if (it.hasPositiveStockAnySheet) clsMiripPos++;
        it.matchClassLabel = "MIRIP (Beda Pabrik / Ukuran / Sediaan)";
        it.matchClassStyle = 5;
        it.matchReason = `${pair.reason} (VPS: ${it.matchedVpsName})`;
      } else {
        clsBedaTotal++;
        if (it.hasPositiveStockAnySheet) clsBedaTotalPos++;
        it.matchClassLabel = "BEDA BARANG TOTAL";
        it.matchClassStyle = 6;
        it.matchReason = `Produk berbeda total dari VPS: ${it.matchedVpsName}`;
      }
    } else {
      countBelum++;
      const peers = (it.plu ? belumByPlu.get(it.plu.toUpperCase()) : undefined) || [];
      const others = peers.filter((p) => p.compactKey !== it.compactKey);
      if (others.length > 0) {
        clsBelumBentrok++;
        if (it.hasPositiveStockAnySheet) clsBelumBentrokPos++;
        const firstPeer = others[0];
        const peerPair = classifyProductPair(it.name, firstPeer.name);
        const peerTag =
          peerPair.cls === "IDENTIK"
            ? "Identik beda ejaan"
            : peerPair.cls === "MIRIP"
              ? `Mirip (${peerPair.reason})`
              : "Beda barang total";
        it.matchClassLabel = "BELUM DI VPS (PLU Bentrok Excel)";
        it.matchClassStyle = 9;
        it.matchReason = `PLU sama di Excel dengan: ${others
          .map((o) => `${o.name} [${o.sources.join(",")}]`)
          .join("; ")} — ${peerTag}`;
      } else {
        clsBelumAman++;
        if (it.hasPositiveStockAnySheet) clsBelumAmanPos++;
        it.matchClassLabel = "BELUM DI VPS (PLU Aman)";
        it.matchClassStyle = 8;
        it.matchReason = it.plu
          ? "Belum ada di VPS & PLU unik di Excel (siap tambah master baru)"
          : "Belum ada di VPS & PLU kosong (perlu generate SKU baru)";
      }
    }
  }

  const dataRows: Array<Array<CellValue | XlsxCellSpec>> = sortedItems.map((it) => [
    it.plu,
    it.name,
    it.unit,
    { value: it.stock, styleIndex: 3 },
    { value: it.buyPrice, styleIndex: 2 },
    { value: it.saleGeneral, styleIndex: 2 },
    { value: it.marginGeneral, styleIndex: 3 },
    { value: it.saleResep, styleIndex: 2 },
    { value: it.marginResep, styleIndex: 3 },
    { value: it.saleGrosir, styleIndex: 2 },
    { value: it.marginGrosir, styleIndex: 3 },
    { value: it.disc, styleIndex: 3 },
    it.supplier,
    it.sources.join(", "),
    { value: it.auditStatus, styleIndex: it.auditStyle },
    { value: it.matchClassLabel, styleIndex: it.matchClassStyle },
    it.matchReason
  ]);

  const summaryRows: Array<Array<CellValue | XlsxCellSpec>> = [
    ["File Sumber", "docs/stok_obat.xlsx", "Semua sheet (HF6 - CENTRAL, HF1 - HF5)"],
    ["Total Baris Obat di Sumber", { value: totalSourceRows, styleIndex: 2 }, "Gabungan seluruh outlet HF1–HF6"],
    ["Total Barang Unik", { value: sortedItems.length, styleIndex: 2 }, "Deduplikasi berdasarkan Nama Obat normalisasi"],
    ["Total Produk di PostgreSQL VPS", { value: vpsProducts.length, styleIndex: 2 }, "Live query PostgreSQL VPS"],
    ["Audit: SUDAH ADA (Cocok Nama)", { value: countAda, styleIndex: 4 }, "Nama obat sudah ada di tabel products VPS"],
    ["Audit: SKU SAMA / NAMA BEDA", { value: countBedaNama, styleIndex: 5 }, "PLU/SKU sama dengan VPS namun nama produk di VPS berbeda"],
    ["Audit: BELUM ADA", { value: countBelum, styleIndex: 6 }, "Belum ada di PostgreSQL VPS (baik nama maupun SKU/barcode)"],
    ["", "", ""],
    ["Rincian Klasifikasi Kecocokan", "Total Unik", "Sebaran Stok (Stok > 0 vs <= 0)"],
    ["BENAR-BENAR IDENTIK (Sudah di VPS)", { value: clsIdentik, styleIndex: 4 }, "Sudah ada persis di PG VPS (tinggal sinkron stok cabang)"],
    [
      "BENAR-BENAR IDENTIK (Beda Ejaan)",
      { value: clsIdentikEjaan, styleIndex: 7 },
      `${clsIdentikEjaanPos} item stok > 0 | ${clsIdentikEjaan - clsIdentikEjaanPos} item stok <= 0 (produk sama, beda penulisan)`
    ],
    [
      "MIRIP (Beda Pabrik / Ukuran / Sediaan)",
      { value: clsMirip, styleIndex: 5 },
      `${clsMiripPos} item stok > 0 | ${clsMirip - clsMiripPos} item stok <= 0 (tidak identik — perlu SKU baru jika diimport)`
    ],
    [
      "BEDA BARANG TOTAL",
      { value: clsBedaTotal, styleIndex: 6 },
      `${clsBedaTotalPos} item stok > 0 | ${clsBedaTotal - clsBedaTotalPos} item stok <= 0 (produk lain — wajib SKU baru jika diimport)`
    ],
    [
      "BELUM DI VPS (PLU Aman)",
      { value: clsBelumAman, styleIndex: 8 },
      `${clsBelumAmanPos} item stok > 0 | ${clsBelumAman - clsBelumAmanPos} item stok <= 0 (PLU belum terpakai di VPS maupun bentrok di Excel)`
    ],
    [
      "BELUM DI VPS (PLU Bentrok Excel)",
      { value: clsBelumBentrok, styleIndex: 9 },
      `${clsBelumBentrokPos} item stok > 0 | ${clsBelumBentrok - clsBelumBentrokPos} item stok <= 0 (belum di VPS tapi PLU ganda di Excel)`
    ],
    ["", "", ""],
    ["Sheet / Outlet", "Total Item", "Stok > 0 / Stok <= 0"],
    ...sheetParsedCounts.map((s) => [
      `${s.code} (${s.sheet})`,
      { value: s.rows, styleIndex: 2 },
      `${s.pos} item stok > 0 | ${s.zeroNeg} item stok <= 0`
    ])
  ];

  return {
    sheets: [
      {
        name: "Daftar Barang Unik",
        headers: [
          "PLU",
          "Nama Obat",
          "Satuan",
          "Stok",
          "Harga Beli (RP)",
          "Hrg umum (RP)",
          "Mgn (%)",
          "Harga Resep (RP)",
          "Mgn (%)",
          "Harga Grosir (RP)",
          "Mgn (%)",
          "Disc (%)",
          "Supplier",
          "Sumber",
          "Audit PostgreSQL VPS",
          "Klasifikasi Kecocokan",
          "Keterangan Klasifikasi"
        ],
        rows: dataRows,
        colWidths: [16, 44, 12, 10, 16, 16, 10, 16, 10, 16, 10, 10, 34, 24, 44, 38, 56],
        freezeTopRow: true,
        autoFilter: true
      },
      {
        name: "Ringkasan Audit",
        headers: ["Metrik", "Nilai", "Keterangan"],
        rows: summaryRows,
        colWidths: [40, 18, 64],
        freezeTopRow: true,
        autoFilter: false
      }
    ],
    stats: {
      totalSourceRows,
      uniqueItems: sortedItems.length,
      vpsTotalProducts: vpsProducts.length,
      countAda,
      countBedaNama,
      countBelum,
      classification: {
        clsIdentik,
        clsIdentikEjaan,
        clsIdentikEjaanPos,
        clsMirip,
        clsMiripPos,
        clsBedaTotal,
        clsBedaTotalPos,
        clsBelumAman,
        clsBelumAmanPos,
        clsBelumBentrok,
        clsBelumBentrokPos
      },
      sheets: sheetParsedCounts
    }
  };
}
