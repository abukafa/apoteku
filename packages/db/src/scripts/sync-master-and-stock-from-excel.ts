import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { randomUUID } from "node:crypto";
import { eq, and } from "drizzle-orm";
import { db, queryClient, schema } from "../index.js";
import { readXlsxWorkbook } from "./lib/xlsx-reader.js";

interface ExcelProductRow {
  sheet: string;
  branchCode: string;
  rowNum: number;
  rawPlu: string;
  cleanPlu: string;
  name: string;
  normName: string;
  compactName: string;
  unit: string;
  stock: number;
  buyPrice: number;
  saleGeneral: number;
  saleResep: number;
  saleGrosir: number;
  supplier: string;
}

interface DbUnitInfo {
  id: string;
  unitName: string;
  conversionFactor: number;
  buyPrice: number;
  salePriceGeneral: number;
  salePriceResep: number;
  salePriceGrosir: number;
  salePriceMember: number;
  salePriceDelivery: number;
  isBaseUnit: boolean;
  isSellable: boolean;
  isPurchaseUnit: boolean;
}

interface DbProductInfo {
  id: string;
  sku: string;
  barcode: string | null;
  name: string;
  baseUnit: string;
  referenceBuyPriceBase: number;
  units: DbUnitInfo[];
}

const SHEET_TO_BRANCH: Record<string, string> = {
  "HF6 - CENTRAL": "HF6",
  HF1: "HF1",
  HF2: "HF2",
  HF3: "HF3",
  HF4: "HF4",
  HF5: "HF5"
};

const OPENING_BATCH_NO = "STOK-AWAL-EXCEL";

function parseIdNumber(raw?: string): number {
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

function cleanPlu(raw?: string): string {
  return (raw || "")
    .trim()
    .replace(/^[\\`'"]+/, "")
    .trim();
}

function normalizeName(raw?: string): string {
  return (raw || "")
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function compactNameKey(raw?: string): string {
  return normalizeName(raw).replace(/\s+/g, "");
}

function csvEscape(v: unknown): string {
  const s = String(v ?? "");
  if (/[",\n\r]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

function writeCsv(filePath: string, headers: string[], rows: Array<Array<unknown>>) {
  const lines = [headers.map(csvEscape).join(",")];
  for (const row of rows) {
    lines.push(row.map(csvEscape).join(","));
  }
  writeFileSync(filePath, "\uFEFF" + lines.join("\n"), "utf-8");
}

function roundMoney(n: number): number {
  return Math.max(0, Math.round(n));
}

function resolveRepoRoot(): string {
  let dir = process.cwd();
  for (let i = 0; i < 6; i++) {
    if (existsSync(join(dir, "turbo.json"))) return dir;
    const parent = dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  return process.cwd();
}

async function main() {
  const args = process.argv.slice(2);
  const isApply = args.includes("--apply");
  const repoRoot = resolveRepoRoot();
  const fileArg = args.find((a) => a.startsWith("--file="))?.slice(7);
  const xlsxPath = fileArg ? resolve(process.cwd(), fileArg) : join(repoRoot, "docs", "stok_obat.xlsx");
  const outDir = join(repoRoot, "docs", "audit", "excel-sync-preview");
  mkdirSync(outDir, { recursive: true });

  console.log("========================================================================");
  console.log(`📊 [Apoteku Excel Sync] Mode: ${isApply ? "APPLY (WRITE DB)" : "DRY-RUN (PREVIEW ONLY)"}`);
  console.log(`📁 File: ${xlsxPath}`);
  console.log("========================================================================\n");

  // 1. Parse Excel workbook
  const sheets = readXlsxWorkbook(xlsxPath);
  const rowsBySheet = new Map<string, ExcelProductRow[]>();

  for (const sheet of sheets) {
    const branchCode = SHEET_TO_BRANCH[sheet.name];
    if (!branchCode) {
      console.warn(`⚠️ Skip unrecognized sheet: ${sheet.name}`);
      continue;
    }

    let headerSeen = false;
    const parsed: ExcelProductRow[] = [];
    for (const r of sheet.rows) {
      const a = r.cells["A"] || "";
      const b = r.cells["B"] || "";
      if (a === "PLU" && b === "Nama Obat") {
        headerSeen = true;
        continue;
      }
      if (!headerSeen || !b) continue;

      const cleanedPlu = cleanPlu(a);
      const unit = (r.cells["D"] || "PCS").toUpperCase().trim();
      parsed.push({
        sheet: sheet.name,
        branchCode,
        rowNum: r.rowNum,
        rawPlu: a,
        cleanPlu: cleanedPlu,
        name: b.trim(),
        normName: normalizeName(b),
        compactName: compactNameKey(b),
        unit,
        stock: parseIdNumber(r.cells["F"]),
        buyPrice: roundMoney(parseIdNumber(r.cells["G"])),
        saleGeneral: roundMoney(parseIdNumber(r.cells["H"])),
        saleResep: roundMoney(parseIdNumber(r.cells["J"])),
        saleGrosir: roundMoney(parseIdNumber(r.cells["L"])),
        supplier: (r.cells["O"] || "").trim()
      });
    }
    rowsBySheet.set(sheet.name, parsed);
    console.log(`  📄 Sheet [${sheet.name}] (${branchCode}): ${parsed.length} item obat terbaca.`);
  }

  const hf6Rows = rowsBySheet.get("HF6 - CENTRAL");
  if (!hf6Rows || hf6Rows.length === 0) {
    throw new Error("Sheet 'HF6 - CENTRAL' tidak ditemukan atau kosong!");
  }

  // 2. Load current DB state
  const [tenant] = await db.select().from(schema.tenants).limit(1);
  if (!tenant) throw new Error("Tenant tidak ditemukan di database!");

  const [adminUser] = await db
    .select({ id: schema.users.id })
    .from(schema.users)
    .limit(1);
  if (!adminUser) throw new Error("User tidak ditemukan di database!");

  const dbBranches = await db
    .select()
    .from(schema.branches)
    .where(eq(schema.branches.tenantId, tenant.id));
  const branchByCode = new Map(dbBranches.map((b) => [b.code.toUpperCase(), b]));

  const dbLocations = await db
    .select()
    .from(schema.inventoryLocations)
    .where(eq(schema.inventoryLocations.tenantId, tenant.id));
  const defaultLocByBranchId = new Map<string, string>();
  for (const loc of dbLocations) {
    if (loc.isDefault || !defaultLocByBranchId.has(loc.branchId)) {
      defaultLocByBranchId.set(loc.branchId, loc.id);
    }
  }

  const rawProducts = await db
    .select()
    .from(schema.products)
    .where(eq(schema.products.tenantId, tenant.id));
  const rawUnits = await db
    .select()
    .from(schema.productUnits)
    .where(eq(schema.productUnits.tenantId, tenant.id));

  const unitsByProd = new Map<string, DbUnitInfo[]>();
  for (const u of rawUnits) {
    const arr = unitsByProd.get(u.productId) || [];
    arr.push({
      id: u.id,
      unitName: u.unitName,
      conversionFactor: Number(u.conversionFactor || 1),
      buyPrice: Number(u.buyPrice || 0),
      salePriceGeneral: Number(u.salePriceGeneral || 0),
      salePriceResep: Number(u.salePriceResep || 0),
      salePriceGrosir: Number(u.salePriceGrosir || 0),
      salePriceMember: Number(u.salePriceMember || 0),
      salePriceDelivery: Number(u.salePriceDelivery || 0),
      isBaseUnit: Boolean(u.isBaseUnit),
      isSellable: Boolean(u.isSellable),
      isPurchaseUnit: Boolean(u.isPurchaseUnit)
    });
    unitsByProd.set(u.productId, arr);
  }

  const catalogById = new Map<string, DbProductInfo>();
  const bySku = new Map<string, DbProductInfo>();
  const byBarcode = new Map<string, DbProductInfo>();
  const byNormName = new Map<string, DbProductInfo>();
  const byCompactName = new Map<string, DbProductInfo>();
  const usedSkus = new Set<string>();

  function indexProduct(p: DbProductInfo) {
    catalogById.set(p.id, p);
    usedSkus.add(p.sku.toUpperCase());
    bySku.set(p.sku.toUpperCase(), p);
    if (p.barcode) byBarcode.set(p.barcode.toUpperCase(), p);
    const nn = normalizeName(p.name);
    if (nn && !byNormName.has(nn)) byNormName.set(nn, p);
    const cn = compactNameKey(p.name);
    if (cn && !byCompactName.has(cn)) byCompactName.set(cn, p);
  }

  for (const p of rawProducts) {
    indexProduct({
      id: p.id,
      sku: p.sku,
      barcode: p.barcode,
      name: p.name,
      baseUnit: p.baseUnit,
      referenceBuyPriceBase: Number(p.referenceBuyPriceBase || 0),
      units: unitsByProd.get(p.id) || []
    });
  }

  function isNameCompatible(a: string, b: string): boolean {
    const na = normalizeName(a);
    const nb = normalizeName(b);
    if (!na || !nb) return false;
    if (na === nb || na.replace(/\s+/g, "") === nb.replace(/\s+/g, "")) return true;
    const ta = new Set(na.split(" ").filter((t) => t.length > 1));
    const tb = new Set(nb.split(" ").filter((t) => t.length > 1));
    if (ta.size === 0 || tb.size === 0) return false;
    let common = 0;
    for (const t of ta) if (tb.has(t)) common++;
    const jaccard = common / (ta.size + tb.size - common);
    return jaccard >= 0.6;
  }

  function findMatch(row: ExcelProductRow): { product: DbProductInfo; via: string } | null {
    if (row.normName && byNormName.has(row.normName)) {
      return { product: byNormName.get(row.normName)!, via: "NAME" };
    }
    if (row.compactName && byCompactName.has(row.compactName)) {
      return { product: byCompactName.get(row.compactName)!, via: "COMPACT_NAME" };
    }
    const pluUpper = row.cleanPlu.toUpperCase();
    if (pluUpper && bySku.has(pluUpper)) {
      const hit = bySku.get(pluUpper)!;
      if (isNameCompatible(hit.name, row.name)) {
        return { product: hit, via: "SKU" };
      }
    }
    // Handle concatenated barcode+PLU in HF1 (e.g. 8999999568542000003 -> last 6 digits 000003)
    if (pluUpper.length >= 13 && /^\d+$/.test(pluUpper)) {
      const tail6 = pluUpper.slice(-6);
      const hitTail = bySku.get(tail6);
      if (hitTail && isNameCompatible(hitTail.name, row.name)) {
        return { product: hitTail, via: "SKU_TAIL6" };
      }
      if (byBarcode.has(pluUpper)) {
        const hitBc = byBarcode.get(pluUpper)!;
        if (isNameCompatible(hitBc.name, row.name)) {
          return { product: hitBc, via: "BARCODE" };
        }
      }
    }
    return null;
  }

  function allocateUniqueSku(preferredPlu: string, branchCode: string): string {
    const base = (preferredPlu || `XL-${branchCode}`).replace(/\s+/g, "").slice(0, 42);
    if (!usedSkus.has(base.toUpperCase())) {
      usedSkus.add(base.toUpperCase());
      return base;
    }
    let idx = 1;
    while (usedSkus.has(`${base}-${branchCode}${idx}`.toUpperCase())) idx++;
    const unique = `${base}-${branchCode}${idx}`.slice(0, 50);
    usedSkus.add(unique.toUpperCase());
    return unique;
  }

  // Audit report buckets
  const priceChangeRows: Array<Array<unknown>> = [];
  const newProductRows: Array<Array<unknown>> = [];
  const unitDiffRows: Array<Array<unknown>> = [];
  const negativeStockRows: Array<Array<unknown>> = [];

  // Staged DB operations
  let masterMatchedCount = 0;
  let masterUpdatedCount = 0;
  let masterMultiUnitRescaledCount = 0;
  let masterCreatedFromHf6 = 0;
  let masterCreatedFromBranches = 0;

  const stagedNewProducts: Array<{ product: DbProductInfo; sourceSheet: string; saleGeneral: number; saleResep: number; saleGrosir: number }> = [];
  const stagedMasterUpdates: Array<{
    product: DbProductInfo;
    excel: ExcelProductRow;
    rescaleMultiUnits: boolean;
  }> = [];

  // 3. PHASE 1: Revise Master Products from HF6 - CENTRAL
  const hf6ProcessedIds = new Set<string>();
  for (const row of hf6Rows) {
    const match = findMatch(row);
    if (match) {
      if (hf6ProcessedIds.has(match.product.id)) continue;
      hf6ProcessedIds.add(match.product.id);
      masterMatchedCount++;

      const p = match.product;
      const baseUnitRec = p.units.find((u) => u.isBaseUnit) || p.units[0];
      const oldUnit = p.baseUnit;
      const oldBuy = baseUnitRec ? baseUnitRec.buyPrice : p.referenceBuyPriceBase;
      const oldGeneral = baseUnitRec ? baseUnitRec.salePriceGeneral : 0;
      const oldResep = baseUnitRec ? baseUnitRec.salePriceResep : 0;
      const oldGrosir = baseUnitRec ? baseUnitRec.salePriceGrosir : 0;

      const changed =
        oldUnit.toUpperCase() !== row.unit.toUpperCase() ||
        Math.abs(oldBuy - row.buyPrice) > 0.01 ||
        Math.abs(oldGeneral - row.saleGeneral) > 0.01 ||
        Math.abs(oldResep - row.saleResep) > 0.01 ||
        Math.abs(oldGrosir - row.saleGrosir) > 0.01;

      if (changed) {
        masterUpdatedCount++;
        const hasMulti = p.units.length > 1;
        if (hasMulti) masterMultiUnitRescaledCount++;
        priceChangeRows.push([
          p.sku,
          row.cleanPlu,
          match.via,
          p.name,
          oldUnit,
          row.unit,
          oldBuy,
          row.buyPrice,
          oldGeneral,
          row.saleGeneral,
          oldResep,
          row.saleResep,
          oldGrosir,
          row.saleGrosir,
          p.units.length
        ]);
        stagedMasterUpdates.push({ product: p, excel: row, rescaleMultiUnits: hasMulti });

        // Keep in-memory catalog up-to-date for Phase 2 branch stock matching
        p.baseUnit = row.unit;
        p.referenceBuyPriceBase = row.buyPrice;
      }
    } else {
      masterCreatedFromHf6++;
      const newSku = allocateUniqueSku(row.cleanPlu, "HF6");
      const newProd: DbProductInfo = {
        id: randomUUID(),
        sku: newSku,
        barcode: /^\d{8,14}$/.test(row.cleanPlu) ? row.cleanPlu : null,
        name: row.name,
        baseUnit: row.unit,
        referenceBuyPriceBase: row.buyPrice,
        units: [
          {
            id: randomUUID(),
            unitName: row.unit,
            conversionFactor: 1,
            buyPrice: row.buyPrice,
            salePriceGeneral: row.saleGeneral,
            salePriceResep: row.saleResep,
            salePriceGrosir: row.saleGrosir,
            salePriceMember: row.saleGeneral,
            salePriceDelivery: row.saleGeneral,
            isBaseUnit: true,
            isSellable: true,
            isPurchaseUnit: true
          }
        ]
      };
      indexProduct(newProd);
      stagedNewProducts.push({
        product: newProd,
        sourceSheet: "HF6 - CENTRAL",
        saleGeneral: row.saleGeneral,
        saleResep: row.saleResep,
        saleGrosir: row.saleGrosir
      });
      newProductRows.push([
        "HF6 - CENTRAL",
        row.rowNum,
        row.cleanPlu,
        newSku,
        row.name,
        row.unit,
        row.stock,
        row.buyPrice,
        row.saleGeneral,
        row.saleResep,
        row.saleGrosir
      ]);
    }
  }

  // 4. PHASE 2: Collect Stock across ALL 6 branch sheets
  const branchStockStats: Record<
    string,
    { positive: number; negativeIgnored: number; matchedExisting: number; createdNew: number; unitDiff: number; totalQty: number }
  > = {};
  const stagedStocks: Array<{
    branchCode: string;
    branchId: string;
    locationId: string;
    productId: string;
    qtyBase: number;
    buyPrice: number;
    sheetName: string;
  }> = [];

  for (const [sheetName, rows] of rowsBySheet.entries()) {
    const branchCode = SHEET_TO_BRANCH[sheetName];
    const branchRec = branchByCode.get(branchCode);
    if (!branchRec) {
      throw new Error(`Cabang '${branchCode}' tidak ditemukan di tabel branches!`);
    }
    const locationId = defaultLocByBranchId.get(branchRec.id);
    if (!locationId) {
      throw new Error(`Lokasi inventori default untuk cabang '${branchCode}' tidak ditemukan!`);
    }

    const stat = { positive: 0, negativeIgnored: 0, matchedExisting: 0, createdNew: 0, unitDiff: 0, totalQty: 0 };
    const qtyByProductId = new Map<string, { qty: number; buyPrice: number }>();

    for (const row of rows) {
      if (row.stock < 0) {
        stat.negativeIgnored++;
        negativeStockRows.push([sheetName, branchCode, row.rowNum, row.cleanPlu, row.name, row.unit, row.stock]);
        continue;
      }
      if (row.stock === 0) continue;

      stat.positive++;
      let match = findMatch(row);
      let product: DbProductInfo;

      if (match) {
        stat.matchedExisting++;
        product = match.product;

        if (product.baseUnit.toUpperCase() !== row.unit.toUpperCase()) {
          stat.unitDiff++;
          const matchingSecondaryUnit = product.units.find(
            (u) => u.unitName.toUpperCase() === row.unit.toUpperCase()
          );
          unitDiffRows.push([
            sheetName,
            branchCode,
            row.cleanPlu,
            product.sku,
            product.name,
            row.unit,
            product.baseUnit,
            row.stock,
            matchingSecondaryUnit ? matchingSecondaryUnit.conversionFactor : "N/A",
            matchingSecondaryUnit ? row.stock * matchingSecondaryUnit.conversionFactor : row.stock
          ]);
        }
      } else {
        stat.createdNew++;
        masterCreatedFromBranches++;
        const newSku = allocateUniqueSku(row.cleanPlu, branchCode);
        product = {
          id: randomUUID(),
          sku: newSku,
          barcode: /^\d{8,14}$/.test(row.cleanPlu) ? row.cleanPlu : null,
          name: row.name,
          baseUnit: row.unit,
          referenceBuyPriceBase: row.buyPrice,
          units: [
            {
              id: randomUUID(),
              unitName: row.unit,
              conversionFactor: 1,
              buyPrice: row.buyPrice,
              salePriceGeneral: row.saleGeneral,
              salePriceResep: row.saleResep,
              salePriceGrosir: row.saleGrosir,
              salePriceMember: row.saleGeneral,
              salePriceDelivery: row.saleGeneral,
              isBaseUnit: true,
              isSellable: true,
              isPurchaseUnit: true
            }
          ]
        };
        indexProduct(product);
        stagedNewProducts.push({
          product,
          sourceSheet: sheetName,
          saleGeneral: row.saleGeneral,
          saleResep: row.saleResep,
          saleGrosir: row.saleGrosir
        });
        newProductRows.push([
          sheetName,
          row.rowNum,
          row.cleanPlu,
          newSku,
          row.name,
          row.unit,
          row.stock,
          row.buyPrice,
          row.saleGeneral,
          row.saleResep,
          row.saleGrosir
        ]);
      }

      const prev = qtyByProductId.get(product.id);
      qtyByProductId.set(product.id, {
        qty: (prev?.qty || 0) + row.stock,
        buyPrice: row.buyPrice > 0 ? row.buyPrice : product.referenceBuyPriceBase
      });
      stat.totalQty += row.stock;
    }

    for (const [productId, val] of qtyByProductId.entries()) {
      stagedStocks.push({
        branchCode,
        branchId: branchRec.id,
        locationId,
        productId,
        qtyBase: val.qty,
        buyPrice: val.buyPrice,
        sheetName
      });
    }
    branchStockStats[branchCode] = stat;
  }

  // 5. Write audit CSVs & Markdown summary
  writeCsv(
    resolve(outDir, "master_price_changes.csv"),
    [
      "DB_SKU", "Excel_PLU", "Match_Via", "Nama_Obat",
      "Satuan_Lama", "Satuan_HF6",
      "HPP_Lama", "HPP_HF6",
      "Umum_Lama", "Umum_HF6",
      "Resep_Lama", "Resep_HF6",
      "Grosir_Lama", "Grosir_HF6",
      "Jumlah_Satuan_DB"
    ],
    priceChangeRows
  );

  writeCsv(
    resolve(outDir, "new_products_created.csv"),
    ["Sheet_Sumber", "Baris_Excel", "PLU_Excel", "SKU_Baru", "Nama_Obat", "Satuan", "Stok", "HPP", "Hrg_Umum", "Hrg_Resep", "Hrg_Grosir"],
    newProductRows
  );

  writeCsv(
    resolve(outDir, "unit_differences.csv"),
    ["Sheet", "Cabang", "PLU_Excel", "SKU_Master", "Nama_Obat", "Satuan_Cabang", "Satuan_Dasar_Master", "Stok_Excel", "Faktor_Konversi_DB", "Estimasi_Jika_Dikonversi"],
    unitDiffRows
  );

  writeCsv(
    resolve(outDir, "negative_stock_ignored.csv"),
    ["Sheet", "Cabang", "Baris_Excel", "PLU_Excel", "Nama_Obat", "Satuan", "Stok_Minus_Excel"],
    negativeStockRows
  );

  const summaryLines = [
    `# Laporan ${isApply ? "Eksekusi" : "Dry-Run"} Sinkronisasi Master & Stok Excel`,
    ``,
    `- **Sumber:** \`docs/stok_obat.xlsx\``,
    `- **Mode:** \`${isApply ? "APPLY" : "DRY-RUN"}\``,
    `- **Total Produk DB Sebelumnya:** ${rawProducts.length}`,
    ``,
    `## 1. Revisi Master Produk (Basis Sheet \`HF6 - CENTRAL\`)`,
    `- Cocok dengan produk DB eksisting: **${masterMatchedCount}**`,
    `- Produk diperbarui (satuan/harga berubah): **${masterUpdatedCount}** (termasuk **${masterMultiUnitRescaledCount}** produk multi-satuan yang diskala ulang proporsional)`,
    `- Produk baru dibuat dari \`HF6 - CENTRAL\`: **${masterCreatedFromHf6}**`,
    `- Produk baru dibuat dari cabang \`HF1–HF5\` (berstok > 0, belum ada di HF6/DB): **${masterCreatedFromBranches}**`,
    ``,
    `## 2. Rekap Stok per Cabang`,
    `| Cabang | Item Stok > 0 | Cocok Master | Produk Baru | Beda Satuan | Stok Minus Diabaikan (0) | Total Qty |`,
    `| :--- | :---: | :---: | :---: | :---: | :---: | :---: |`
  ];

  for (const code of ["HF1", "HF2", "HF3", "HF4", "HF5", "HF6"]) {
    const s = branchStockStats[code];
    if (!s) continue;
    summaryLines.push(
      `| **${code}** | ${s.positive} | ${s.matchedExisting} | ${s.createdNew} | ${s.unitDiff} | ${s.negativeIgnored} | ${s.totalQty.toLocaleString("id-ID")} |`
    );
  }
  writeFileSync(resolve(outDir, "summary.md"), summaryLines.join("\n") + "\n", "utf-8");

  console.log("\n" + summaryLines.join("\n"));
  console.log(`\n📂 Laporan audit tersimpan di: ${outDir}`);

  if (!isApply) {
    console.log("\nℹ️ Mode DRY-RUN selesai. Belum ada perubahan pada database.");
    console.log("   Untuk menerapkan ke database, jalankan dengan flag: --apply");
    await queryClient.end();
    process.exit(0);
  }

  // 6. APPLY MODE: Write to PostgreSQL cleanly
  console.log("\n🚀 [APPLY] Menerapkan perubahan ke PostgreSQL...");

  // 6A. Insert newly created master products & base units
  for (const item of stagedNewProducts) {
    const p = item.product;
    await db.insert(schema.products).values({
      id: p.id,
      tenantId: tenant.id,
      sku: p.sku,
      barcode: p.barcode,
      name: p.name,
      baseUnit: p.baseUnit,
      defaultPurchaseUnit: p.baseUnit,
      referenceBuyPriceBase: String(p.referenceBuyPriceBase),
      isActive: true,
      createdBy: adminUser.id,
      updatedBy: adminUser.id
    });

    await db.insert(schema.productUnits).values({
      id: p.units[0].id,
      tenantId: tenant.id,
      productId: p.id,
      unitName: p.baseUnit,
      conversionFactor: "1",
      buyPrice: String(p.referenceBuyPriceBase),
      salePriceGeneral: String(item.saleGeneral),
      salePriceResep: String(item.saleResep),
      salePriceGrosir: String(item.saleGrosir),
      salePriceMember: String(item.saleGeneral),
      salePriceDelivery: String(item.saleGeneral),
      isBaseUnit: true,
      isSellable: true,
      isPurchaseUnit: true
    });
  }
  console.log(`  ✅ Produk master baru ditambahkan: ${stagedNewProducts.length}`);

  // 6B. Update matched master products & proportionally rescale multi-units
  for (const upd of stagedMasterUpdates) {
    const { product, excel } = upd;
    await db
      .update(schema.products)
      .set({
        baseUnit: excel.unit,
        referenceBuyPriceBase: String(excel.buyPrice),
        updatedBy: adminUser.id,
        updatedAt: new Date()
      })
      .where(eq(schema.products.id, product.id));

    const existingUnits = product.units;
    const baseUnitRow = existingUnits.find((u) => u.isBaseUnit) || existingUnits[0];
    if (!baseUnitRow) {
      await db.insert(schema.productUnits).values({
        tenantId: tenant.id,
        productId: product.id,
        unitName: excel.unit,
        conversionFactor: "1",
        buyPrice: String(excel.buyPrice),
        salePriceGeneral: String(excel.saleGeneral),
        salePriceResep: String(excel.saleResep),
        salePriceGrosir: String(excel.saleGrosir),
        salePriceMember: String(excel.saleGeneral),
        salePriceDelivery: String(excel.saleGeneral),
        isBaseUnit: true,
        isSellable: true,
        isPurchaseUnit: true
      });
    } else {
      // Check if renaming baseUnit would collide with a secondary unit of the same name
      const conflictingSecondary = existingUnits.find(
        (u) => u.id !== baseUnitRow.id && u.unitName.toUpperCase() === excel.unit.toUpperCase()
      );
      if (conflictingSecondary) {
        await db.delete(schema.productUnits).where(eq(schema.productUnits.id, conflictingSecondary.id));
      }

      const memberBase = baseUnitRow.salePriceMember > 0 ? roundMoney(baseUnitRow.salePriceMember) : excel.saleGeneral;
      const deliveryBase = baseUnitRow.salePriceDelivery > 0 ? roundMoney(baseUnitRow.salePriceDelivery) : excel.saleGeneral;

      await db
        .update(schema.productUnits)
        .set({
          unitName: excel.unit,
          conversionFactor: "1",
          buyPrice: String(excel.buyPrice),
          salePriceGeneral: String(excel.saleGeneral),
          salePriceResep: String(excel.saleResep),
          salePriceGrosir: String(excel.saleGrosir),
          salePriceMember: String(memberBase),
          salePriceDelivery: String(deliveryBase),
          isBaseUnit: true
        })
        .where(eq(schema.productUnits.id, baseUnitRow.id));

      // Rescale remaining multi-units proportionally by conversionFactor
      for (const sec of existingUnits) {
        if (sec.id === baseUnitRow.id || sec.id === conflictingSecondary?.id) continue;
        const factor = Math.max(1, sec.conversionFactor);
        await db
          .update(schema.productUnits)
          .set({
            buyPrice: String(roundMoney(excel.buyPrice * factor)),
            salePriceGeneral: String(roundMoney(excel.saleGeneral * factor)),
            salePriceResep: String(roundMoney(excel.saleResep * factor)),
            salePriceGrosir: String(roundMoney(excel.saleGrosir * factor)),
            salePriceMember: String(roundMoney(memberBase * factor)),
            salePriceDelivery: String(roundMoney(deliveryBase * factor))
          })
          .where(eq(schema.productUnits.id, sec.id));
      }
    }
  }
  console.log(`  ✅ Produk master diperbarui dari HF6 - CENTRAL: ${stagedMasterUpdates.length}`);

  // 6C. Upsert opening stock per branch into product_batches, branch_batch_stocks, branch_stocks & stock_ledger
  const batchIdByProduct = new Map<string, string>();
  const existingOpeningBatches = await db
    .select({ id: schema.productBatches.id, productId: schema.productBatches.productId })
    .from(schema.productBatches)
    .where(and(eq(schema.productBatches.tenantId, tenant.id), eq(schema.productBatches.batchNo, OPENING_BATCH_NO)));
  for (const b of existingOpeningBatches) {
    batchIdByProduct.set(b.productId, b.id);
  }

  let stockUpserted = 0;
  let ledgerWritten = 0;
  const syncRunRefId = randomUUID();

  for (const s of stagedStocks) {
    let batchId = batchIdByProduct.get(s.productId);
    if (!batchId) {
      const [insertedBatch] = await db
        .insert(schema.productBatches)
        .values({
          tenantId: tenant.id,
          productId: s.productId,
          batchNo: OPENING_BATCH_NO,
          expiredDate: null
        })
        .returning({ id: schema.productBatches.id });
      batchId = insertedBatch.id;
      batchIdByProduct.set(s.productId, batchId);
    }

    const [existingBs] = await db
      .select({ id: schema.branchStocks.id, totalQtyBase: schema.branchStocks.totalQtyBase })
      .from(schema.branchStocks)
      .where(and(eq(schema.branchStocks.locationId, s.locationId), eq(schema.branchStocks.productId, s.productId)))
      .limit(1);

    const prevQty = existingBs ? Number(existingBs.totalQtyBase || 0) : 0;
    const delta = s.qtyBase - prevQty;

    await db
      .insert(schema.branchBatchStocks)
      .values({
        tenantId: tenant.id,
        branchId: s.branchId,
        locationId: s.locationId,
        productId: s.productId,
        batchId,
        qtyBase: String(s.qtyBase),
        buyPrice: String(s.buyPrice)
      })
      .onConflictDoUpdate({
        target: [
          schema.branchBatchStocks.locationId,
          schema.branchBatchStocks.productId,
          schema.branchBatchStocks.batchId
        ],
        set: {
          qtyBase: String(s.qtyBase),
          buyPrice: String(s.buyPrice),
          updatedAt: new Date()
        }
      });

    await db
      .insert(schema.branchStocks)
      .values({
        tenantId: tenant.id,
        branchId: s.branchId,
        locationId: s.locationId,
        productId: s.productId,
        totalQtyBase: String(s.qtyBase),
        unbatchedQtyBase: "0"
      })
      .onConflictDoUpdate({
        target: [schema.branchStocks.locationId, schema.branchStocks.productId],
        set: {
          totalQtyBase: String(s.qtyBase),
          unbatchedQtyBase: "0",
          updatedAt: new Date()
        }
      });

    stockUpserted++;

    if (Math.abs(delta) > 0.0001) {
      await db.insert(schema.stockLedger).values({
        tenantId: tenant.id,
        branchId: s.branchId,
        productId: s.productId,
        locationId: s.locationId,
        batchId,
        mutationType: "ADJUSTMENT",
        quantityBase: String(delta),
        costPerUnit: String(s.buyPrice),
        referenceId: syncRunRefId,
        notes: `Import Stok Awal Excel (${s.sheetName}): ${prevQty} -> ${s.qtyBase}`,
        createdBy: adminUser.id
      });
      ledgerWritten++;
    }
  }

  console.log(`  ✅ Stok cabang di-upsert: ${stockUpserted} baris (ledger delta tercatat: ${ledgerWritten})`);
  console.log("\n🎉 SELESAI! Seluruh revisi master & stok awal per cabang berhasil diterapkan.");
  await queryClient.end();
  process.exit(0);
}

main().catch(async (err) => {
  console.error("❌ Error during Excel sync:", err);
  try {
    await queryClient.end();
  } catch {}
  process.exit(1);
});
