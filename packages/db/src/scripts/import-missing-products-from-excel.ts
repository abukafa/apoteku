import { existsSync, mkdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { randomUUID } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { db, queryClient, schema } from "../index.js";
import { readXlsxWorkbook } from "./lib/xlsx-reader.js";
import { writeXlsxWorkbook, type CellValue, type XlsxCellSpec } from "./lib/xlsx-writer.js";
import { classifyProductPair } from "./lib/product-name-classifier.js";
import {
  AUDIT_SHEET_ORDER,
  AUDIT_SHEET_TO_CODE,
  buildUniqueAuditSheets,
  cleanPlu,
  compactNameKey,
  normalizeName,
  parseIdNumber,
  type VpsAuditProduct
} from "./lib/stok-audit-builder.js";

const OPENING_BATCH_NO_V2 = "BATCH-OPENING-V2";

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

function roundMoney(n: number): number {
  return Math.max(0, Math.round(n));
}

function getBucketKeys(name: string): string[] {
  const toks = normalizeName(name).split(" ").filter(Boolean);
  if (toks.length === 0) return [];
  const longest = [...toks].sort((a, b) => b.length - a.length)[0];
  return longest && longest !== toks[0] ? [toks[0], longest] : [toks[0]];
}

interface CandidateOutletEntry {
  branchCode: string;
  sheetName: string;
  rowNum: number;
  plu: string;
  unit: string;
  stock: number;
  buyPrice: number;
  saleGeneral: number;
  saleResep: number;
  saleGrosir: number;
}

interface StagedNewProduct {
  id: string;
  sku: string;
  barcode: string | null;
  sourcePlu: string;
  firstOutlet: string;
  name: string;
  compactKey: string;
  baseUnit: string;
  buyPrice: number;
  saleGeneral: number;
  saleResep: number;
  saleGrosir: number;
  outlets: CandidateOutletEntry[];
  hasPositiveStock: boolean;
  totalPositiveStock: number;
}

interface LogEntry {
  status: string;
  statusStyle: number;
  sku: string;
  plu: string;
  name: string;
  unit: string;
  firstOutlet: string;
  allOutlets: string;
  stockSummary: string;
  note: string;
}

async function main() {
  const args = process.argv.slice(2);
  const isApply = args.includes("--apply");
  const isMasterOnly = args.includes("--master-only");
  const repoRoot = resolveRepoRoot();
  const sourcePath = join(repoRoot, "docs", "stok_obat.xlsx");
  const auditXlsxPath = join(repoRoot, "docs", "stok_obat_unik_audit_vps.xlsx");
  const previewDir = join(repoRoot, "docs", "audit", "excel-sync-preview");
  mkdirSync(previewDir, { recursive: true });
  const outXlsxPath = isApply
    ? auditXlsxPath
    : join(previewDir, "stok_obat_import_sisa_preview.xlsx");

  console.log("========================================================================");
  console.log(`📦 [Apoteku Import Sisa Master Obat] Mode: ${isApply ? "APPLY (INSERT ONLY)" : "DRY-RUN (READ-ONLY)"}`);
  console.log(`🏷️  Pola SKU Baru : <PLU>-<OUTLET>`);
  console.log(`📊 Kebijakan Stok : ${isMasterOnly ? "Master Only (Stok 0 semua)" : "Opsi A (Stok <= 0 tanpa stok/ledger, Stok > 0 isi stok awal produk baru)"}`);
  console.log(`📁 Sumber Excel   : ${sourcePath}`);
  console.log(`📄 Output Workbook: ${outXlsxPath}`);
  console.log("========================================================================\n");

  // 1. Read existing DB state (READ-ONLY — existing products/stocks are NEVER modified)
  const [tenant] = await db.select().from(schema.tenants).limit(1);
  if (!tenant) throw new Error("Tenant tidak ditemukan di database!");

  const [adminUser] = await db.select({ id: schema.users.id }).from(schema.users).limit(1);
  if (!adminUser) throw new Error("User admin tidak ditemukan di database!");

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

  for (const code of ["HF1", "HF2", "HF3", "HF4", "HF5", "HF6"]) {
    const br = branchByCode.get(code);
    if (!br) throw new Error(`Cabang '${code}' tidak ditemukan di tabel branches!`);
    if (!defaultLocByBranchId.has(br.id)) {
      throw new Error(`Lokasi inventori default cabang '${code}' tidak ditemukan!`);
    }
  }

  const existingProducts = await db
    .select({
      id: schema.products.id,
      sku: schema.products.sku,
      barcode: schema.products.barcode,
      name: schema.products.name,
      baseUnit: schema.products.baseUnit
    })
    .from(schema.products)
    .where(eq(schema.products.tenantId, tenant.id));

  console.log(`🔎 Produk eksisting di DB: ${existingProducts.length}`);

  const usedSkus = new Set<string>();
  const usedBarcodes = new Set<string>();
  const vpsByCompact = new Map<string, VpsAuditProduct>();
  const vpsByBucket = new Map<string, VpsAuditProduct[]>();

  for (const p of existingProducts) {
    const rec: VpsAuditProduct = {
      sku: p.sku.trim(),
      barcode: (p.barcode || "").trim(),
      name: p.name.trim(),
      baseUnit: p.baseUnit.trim()
    };
    usedSkus.add(cleanPlu(rec.sku).toUpperCase());
    if (rec.barcode) usedBarcodes.add(cleanPlu(rec.barcode).toUpperCase());
    const ck = compactNameKey(rec.name);
    if (ck && !vpsByCompact.has(ck)) vpsByCompact.set(ck, rec);
    for (const bk of getBucketKeys(rec.name)) {
      const arr = vpsByBucket.get(bk) || [];
      arr.push(rec);
      vpsByBucket.set(bk, arr);
    }
  }

  function findIdenticalInVps(name: string, compactKey: string): { via: string; vpsName: string; vpsSku: string } | null {
    const exact = vpsByCompact.get(compactKey);
    if (exact) {
      return { via: "EXACT", vpsName: exact.name, vpsSku: exact.sku };
    }
    const seen = new Set<string>();
    for (const bk of getBucketKeys(name)) {
      for (const v of vpsByBucket.get(bk) || []) {
        if (seen.has(v.sku)) continue;
        seen.add(v.sku);
        if (classifyProductPair(name, v.name).cls === "IDENTIK") {
          return { via: "SPELLING", vpsName: v.name, vpsSku: v.sku };
        }
      }
    }
    return null;
  }

  function allocateOutletSku(plu: string, outletCode: string): string {
    const clean = (plu || "NOPLU").replace(/\s+/g, "").slice(0, 42);
    const primary = `${clean}-${outletCode}`.slice(0, 50);
    if (!usedSkus.has(primary.toUpperCase())) {
      usedSkus.add(primary.toUpperCase());
      return primary;
    }
    let idx = 2;
    while (usedSkus.has(`${clean}-${outletCode}-${idx}`.toUpperCase())) idx++;
    const fallback = `${clean}-${outletCode}-${idx}`.slice(0, 50);
    usedSkus.add(fallback.toUpperCase());
    return fallback;
  }

  function allocateSafeBarcode(plu: string): string | null {
    const up = cleanPlu(plu).toUpperCase();
    if (!/^\d{8,14}$/.test(up)) return null;
    if (usedSkus.has(up) || usedBarcodes.has(up)) return null;
    usedBarcodes.add(up);
    return up;
  }

  // 2. Parse stok_obat.xlsx & build deduplicated candidate queue
  const workbookSheets = readXlsxWorkbook(sourcePath);
  const sheetByName = new Map(workbookSheets.map((s) => [s.name, s]));

  const candidateByCompact = new Map<string, StagedNewProduct>();
  const candidateByBucket = new Map<string, StagedNewProduct[]>();
  const stagedProducts: StagedNewProduct[] = [];
  const logEntries: LogEntry[] = [];

  const skippedExactSet = new Set<string>();
  const skippedSpellingSet = new Set<string>();
  let mergedInternalExact = 0;
  let mergedInternalSpelling = 0;
  let totalRowsParsed = 0;

  const perOutletStats: Record<string, { rows: number; created: number; stockPos: number; stockZeroNeg: number; skippedVps: number }> = {};
  for (const code of ["HF6", "HF1", "HF2", "HF3", "HF4", "HF5"]) {
    perOutletStats[code] = { rows: 0, created: 0, stockPos: 0, stockZeroNeg: 0, skippedVps: 0 };
  }

  for (const sheetName of AUDIT_SHEET_ORDER) {
    const sheet = sheetByName.get(sheetName);
    if (!sheet) continue;
    const outletCode = AUDIT_SHEET_TO_CODE[sheetName];
    let headerSeen = false;

    for (const r of sheet.rows) {
      const a = r.cells["A"] || "";
      const b = r.cells["B"] || "";
      if (a === "PLU" && b === "Nama Obat") {
        headerSeen = true;
        continue;
      }
      if (!headerSeen || !b.trim()) continue;

      totalRowsParsed++;
      perOutletStats[outletCode].rows++;

      const plu = cleanPlu(a);
      const name = b.trim();
      const ck = compactNameKey(name) || plu.toUpperCase() || `${outletCode}-${r.rowNum}`;
      const unit = (r.cells["D"] || "PCS").trim().toUpperCase() || "PCS";
      const stock = parseIdNumber(r.cells["F"]);
      const buyPrice = roundMoney(parseIdNumber(r.cells["G"]));
      const saleGeneral = roundMoney(parseIdNumber(r.cells["H"]));
      const saleResep = roundMoney(parseIdNumber(r.cells["J"]));
      const saleGrosir = roundMoney(parseIdNumber(r.cells["L"]));

      // Guard 1 & 2: Identical in existing PG VPS (Exact or Spelling across all SKUs) -> SKIP
      const vpsHit = findIdenticalInVps(name, ck);
      if (vpsHit) {
        perOutletStats[outletCode].skippedVps++;
        if (vpsHit.via === "EXACT") {
          skippedExactSet.add(ck);
        } else if (!skippedSpellingSet.has(ck)) {
          skippedSpellingSet.add(ck);
          logEntries.push({
            status: "SKIPPED_IDENTIK_VPS",
            statusStyle: 7,
            sku: vpsHit.vpsSku,
            plu,
            name,
            unit,
            firstOutlet: outletCode,
            allOutlets: outletCode,
            stockSummary: String(stock),
            note: `Identik (beda ejaan) dengan produk VPS [${vpsHit.vpsSku}] ${vpsHit.vpsName}`
          });
        }
        continue;
      }

      const outletEntry: CandidateOutletEntry = {
        branchCode: outletCode,
        sheetName,
        rowNum: r.rowNum,
        plu,
        unit,
        stock,
        buyPrice,
        saleGeneral,
        saleResep,
        saleGrosir
      };

      // Guard 3A: Already in candidate queue by exact compact key -> merge outlet
      const existingExact = candidateByCompact.get(ck);
      if (existingExact) {
        mergedInternalExact++;
        existingExact.outlets.push(outletEntry);
        if (stock > 0) {
          existingExact.hasPositiveStock = true;
          existingExact.totalPositiveStock += stock;
        }
        continue;
      }

      // Guard 3B: Already in candidate queue by spelling/typo IDENTIK -> merge outlet
      let matchedCand: StagedNewProduct | undefined;
      const seenCand = new Set<string>();
      for (const bk of getBucketKeys(name)) {
        for (const c of candidateByBucket.get(bk) || []) {
          if (seenCand.has(c.id)) continue;
          seenCand.add(c.id);
          if (classifyProductPair(name, c.name).cls === "IDENTIK") {
            matchedCand = c;
            break;
          }
        }
        if (matchedCand) break;
      }

      if (matchedCand) {
        mergedInternalSpelling++;
        matchedCand.outlets.push(outletEntry);
        if (stock > 0) {
          matchedCand.hasPositiveStock = true;
          matchedCand.totalPositiveStock += stock;
        }
        logEntries.push({
          status: "MERGED_DUPLIKAT_EXCEL",
          statusStyle: 8,
          sku: matchedCand.sku,
          plu,
          name,
          unit,
          firstOutlet: outletCode,
          allOutlets: outletCode,
          stockSummary: String(stock),
          note: `Digabung ke kandidat baru [${matchedCand.sku}] ${matchedCand.name}`
        });
        continue;
      }

      // New unique candidate product!
      const newSku = allocateOutletSku(plu, outletCode);
      const safeBarcode = allocateSafeBarcode(plu);
      const staged: StagedNewProduct = {
        id: randomUUID(),
        sku: newSku,
        barcode: safeBarcode,
        sourcePlu: plu,
        firstOutlet: outletCode,
        name,
        compactKey: ck,
        baseUnit: unit,
        buyPrice,
        saleGeneral,
        saleResep,
        saleGrosir,
        outlets: [outletEntry],
        hasPositiveStock: stock > 0,
        totalPositiveStock: stock > 0 ? stock : 0
      };

      stagedProducts.push(staged);
      candidateByCompact.set(ck, staged);
      for (const bk of getBucketKeys(name)) {
        const arr = candidateByBucket.get(bk) || [];
        arr.push(staged);
        candidateByBucket.set(bk, arr);
      }

      perOutletStats[outletCode].created++;
      if (stock > 0) perOutletStats[outletCode].stockPos++;
      else perOutletStats[outletCode].stockZeroNeg++;
    }
  }

  // Build final INSERT log entries & stock write plan
  const stagedBranchStocks: Array<{
    productId: string;
    sku: string;
    branchCode: string;
    branchId: string;
    locationId: string;
    qtyBase: number;
    buyPrice: number;
    sheetName: string;
  }> = [];

  for (const prod of stagedProducts) {
    // Aggregate positive stock per branch for this new product (Opsi A)
    const posByBranch = new Map<string, { qty: number; buyPrice: number; sheetName: string }>();
    for (const o of prod.outlets) {
      if (o.stock > 0) {
        const prev = posByBranch.get(o.branchCode);
        posByBranch.set(o.branchCode, {
          qty: (prev?.qty || 0) + o.stock,
          buyPrice: prev?.buyPrice || o.buyPrice || prod.buyPrice,
          sheetName: prev?.sheetName || o.sheetName
        });
      }
    }

    if (!isMasterOnly) {
      for (const [bCode, info] of posByBranch.entries()) {
        const br = branchByCode.get(bCode)!;
        const locId = defaultLocByBranchId.get(br.id)!;
        stagedBranchStocks.push({
          productId: prod.id,
          sku: prod.sku,
          branchCode: bCode,
          branchId: br.id,
          locationId: locId,
          qtyBase: info.qty,
          buyPrice: info.buyPrice,
          sheetName: info.sheetName
        });
      }
    }

    const stockNotes = prod.outlets.map((o) => `${o.branchCode}:${o.stock}`).join(", ");
    logEntries.push({
      status: isApply ? "INSERTED" : "PLANNED_INSERT",
      statusStyle: prod.hasPositiveStock ? 4 : 5,
      sku: prod.sku,
      plu: prod.sourcePlu,
      name: prod.name,
      unit: prod.baseUnit,
      firstOutlet: prod.firstOutlet,
      allOutlets: Array.from(new Set(prod.outlets.map((o) => o.branchCode))).join(", "),
      stockSummary: stockNotes,
      note:
        !isMasterOnly && posByBranch.size > 0
          ? `Produk baru + stok awal di ${posByBranch.size} cabang (total +${prod.totalPositiveStock})`
          : "Produk baru (stok <= 0, tanpa adjust stok)"
    });
  }

  const newWithPosStockCount = stagedProducts.filter((p) => p.hasPositiveStock).length;
  const newZeroNegOnlyCount = stagedProducts.length - newWithPosStockCount;

  console.log(`\n📋 Ringkasan Rencana Import (${isApply ? "APPLY" : "DRY-RUN"}):`);
  console.log(`   - Produk eksisting di DB (TIDAK DISENTUH) : ${existingProducts.length}`);
  console.log(`   - Skip identik persis dengan VPS          : ${skippedExactSet.size}`);
  console.log(`   - Skip identik beda ejaan dengan VPS      : ${skippedSpellingSet.size}`);
  console.log(`   - Digabung duplikat internal Excel        : ${mergedInternalExact + mergedInternalSpelling} (exact: ${mergedInternalExact}, ejaan: ${mergedInternalSpelling})`);
  console.log(`   - TOTAL PRODUK BARU SIAP INSERT           : ${stagedProducts.length}`);
  console.log(`     • Stok > 0 (di >=1 cabang)              : ${newWithPosStockCount} produk (${stagedBranchStocks.length} baris stok cabang)`);
  console.log(`     • Stok <= 0 (tanpa adjust stok)         : ${newZeroNegOnlyCount} produk`);

  // 3. APPLY MODE: Execute INSERT-ONLY inside batched transactions
  if (isApply) {
    console.log("\n🚀 [APPLY] Memulai INSERT produk baru ke PostgreSQL...");
    const CHUNK = 200;
    for (let i = 0; i < stagedProducts.length; i += CHUNK) {
      const slice = stagedProducts.slice(i, i + CHUNK);
      await db.transaction(async (tx) => {
        await tx.insert(schema.products).values(
          slice.map((p) => ({
            id: p.id,
            tenantId: tenant.id,
            sku: p.sku,
            barcode: p.barcode,
            name: p.name,
            baseUnit: p.baseUnit,
            defaultPurchaseUnit: p.baseUnit,
            referenceBuyPriceBase: String(p.buyPrice),
            isActive: true,
            createdBy: adminUser.id,
            updatedBy: adminUser.id
          }))
        );

        await tx.insert(schema.productUnits).values(
          slice.map((p) => ({
            tenantId: tenant.id,
            productId: p.id,
            unitName: p.baseUnit,
            conversionFactor: "1",
            buyPrice: String(p.buyPrice),
            salePriceGeneral: String(p.saleGeneral),
            salePriceResep: String(p.saleResep),
            salePriceGrosir: String(p.saleGrosir),
            salePriceMember: String(p.saleGeneral),
            salePriceDelivery: String(p.saleGeneral),
            isBaseUnit: true,
            isSellable: true,
            isPurchaseUnit: true
          }))
        );
      });
    }
    console.log(`   ✅ Berhasil INSERT ${stagedProducts.length} produk baru + product_units.`);

    if (!isMasterOnly && stagedBranchStocks.length > 0) {
      // Create 1 opening batch per newly inserted product that has positive stock
      const batchIdByProd = new Map<string, string>();
      const uniqueProdIdsWithStock = Array.from(new Set(stagedBranchStocks.map((s) => s.productId)));
      for (let i = 0; i < uniqueProdIdsWithStock.length; i += CHUNK) {
        const pidSlice = uniqueProdIdsWithStock.slice(i, i + CHUNK);
        const batchValues = pidSlice.map((pid) => {
          const bid = randomUUID();
          batchIdByProd.set(pid, bid);
          return {
            id: bid,
            tenantId: tenant.id,
            productId: pid,
            batchNo: OPENING_BATCH_NO_V2,
            expiredDate: null
          };
        });
        await db.insert(schema.productBatches).values(batchValues);
      }

      const syncRefId = randomUUID();
      for (let i = 0; i < stagedBranchStocks.length; i += CHUNK) {
        const stockSlice = stagedBranchStocks.slice(i, i + CHUNK);
        await db.transaction(async (tx) => {
          await tx.insert(schema.branchBatchStocks).values(
            stockSlice.map((s) => ({
              tenantId: tenant.id,
              branchId: s.branchId,
              locationId: s.locationId,
              productId: s.productId,
              batchId: batchIdByProd.get(s.productId)!,
              qtyBase: String(s.qtyBase),
              buyPrice: String(s.buyPrice)
            }))
          );

          await tx.insert(schema.branchStocks).values(
            stockSlice.map((s) => ({
              tenantId: tenant.id,
              branchId: s.branchId,
              locationId: s.locationId,
              productId: s.productId,
              totalQtyBase: String(s.qtyBase),
              unbatchedQtyBase: "0"
            }))
          );

          await tx.insert(schema.stockLedger).values(
            stockSlice.map((s) => ({
              tenantId: tenant.id,
              branchId: s.branchId,
              productId: s.productId,
              locationId: s.locationId,
              batchId: batchIdByProd.get(s.productId)!,
              mutationType: "ADJUSTMENT",
              quantityBase: String(s.qtyBase),
              costPerUnit: String(s.buyPrice),
              referenceId: syncRefId,
              notes: `Import Sisa Master Excel (${s.sku} @ ${s.branchCode}): 0 -> ${s.qtyBase}`,
              createdBy: adminUser.id
            }))
          );
        });
      }
      console.log(`   ✅ Berhasil INSERT stok awal ${stagedBranchStocks.length} baris cabang (khusus produk baru stok > 0).`);
    }
  }

  // 4. Refresh base audit sheets + append new summary & detail sheets to Excel
  const refreshedProducts = await db
    .select({
      sku: schema.products.sku,
      barcode: schema.products.barcode,
      name: schema.products.name,
      baseUnit: schema.products.baseUnit
    })
    .from(schema.products)
    .where(eq(schema.products.tenantId, tenant.id));

  const auditBundle = buildUniqueAuditSheets(
    sourcePath,
    refreshedProducts.map((p) => ({
      sku: p.sku.trim(),
      barcode: (p.barcode || "").trim(),
      name: p.name.trim(),
      baseUnit: p.baseUnit.trim()
    }))
  );

  const importSummaryRows: Array<Array<CellValue | XlsxCellSpec>> = [
    ["Waktu Eksekusi", new Date().toISOString(), isApply ? "APPLY (Database VPS/Target diperbarui)" : "DRY-RUN (Simulasi saja)"],
    ["Pola SKU Baru", "<PLU>-<OUTLET>", "Contoh: 900001464-HF2 (membedakan dengan import 16 Des)"],
    ["Kebijakan Data Lama", "TIDAK DISENTUH", `${existingProducts.length} produk eksisting & stok lamanya 100% utuh`],
    ["Kebijakan Stok <= 0", "INSERT MASTER SAJA", "Produk tetap diupload tanpa membuat batch/branch_stocks/stock_ledger"],
    ["Total Baris Sumber Diproses", { value: totalRowsParsed, styleIndex: 2 }, "Gabungan 6 sheet (HF6, HF1–HF5)"],
    ["Total Produk DB Sebelum Import", { value: existingProducts.length, styleIndex: 2 }, "Sebelum eksekusi skrip ini"],
    ["Total Produk DB Sesudah Import", { value: refreshedProducts.length, styleIndex: 2 }, isApply ? "Live query DB sesudah INSERT" : "Simulasi (belum berubah)"],
    ["Skip: Identik Persis di DB", { value: skippedExactSet.size, styleIndex: 4 }, "Tidak di-double-input"],
    ["Skip: Identik Beda Ejaan (Lintas-SKU)", { value: skippedSpellingSet.size, styleIndex: 7 }, "Cocok produk eksisting lewat normalisasi singkatan/typo"],
    ["Digabung Duplikat Internal Excel", { value: mergedInternalExact + mergedInternalSpelling, styleIndex: 8 }, `${mergedInternalExact} sama persis + ${mergedInternalSpelling} beda ejaan`],
    ["Produk Baru Di-insert", { value: stagedProducts.length, styleIndex: 4 }, `${newWithPosStockCount} berstok > 0 | ${newZeroNegOnlyCount} berstok <= 0`],
    ["Baris Stok Awal Cabang Ditulis", { value: isMasterOnly ? 0 : stagedBranchStocks.length, styleIndex: 2 }, `Batch: ${OPENING_BATCH_NO_V2} (khusus produk baru stok > 0)`],
    ["", "", ""],
    ["Outlet Pertama", "Total Baris", "Produk Baru | Stok > 0 | Stok <= 0 | Skip VPS"],
    ...(["HF6", "HF1", "HF2", "HF3", "HF4", "HF5"] as const).map((code) => {
      const st = perOutletStats[code];
      return [
        code,
        { value: st.rows, styleIndex: 2 },
        `${st.created} baru (${st.stockPos} stok > 0, ${st.stockZeroNeg} stok <= 0) | ${st.skippedVps} skip identik VPS`
      ];
    })
  ];

  const importLogRows: Array<Array<CellValue | XlsxCellSpec>> = logEntries.map((e) => [
    { value: e.status, styleIndex: e.statusStyle },
    e.sku,
    e.plu,
    e.name,
    e.unit,
    e.firstOutlet,
    e.allOutlets,
    e.stockSummary,
    e.note
  ]);

  writeXlsxWorkbook(outXlsxPath, [
    ...auditBundle.sheets,
    {
      name: "Ringkasan Import Baru",
      headers: ["Metrik", "Nilai", "Keterangan"],
      rows: importSummaryRows,
      colWidths: [40, 22, 66],
      freezeTopRow: true,
      autoFilter: false
    },
    {
      name: "Log Produk Baru & Skip",
      headers: [
        "Status",
        "SKU Baru / VPS",
        "PLU Asal",
        "Nama Obat",
        "Satuan",
        "Outlet Pertama",
        "Semua Outlet",
        "Stok Sumber",
        "Keterangan"
      ],
      rows: importLogRows,
      colWidths: [24, 22, 16, 44, 12, 14, 20, 28, 56],
      freezeTopRow: true,
      autoFilter: true
    }
  ]);

  console.log(`\n✅ Workbook summary berhasil ditulis ke: ${outXlsxPath}`);
  await queryClient.end();
}

main().catch(async (err) => {
  console.error("❌ Error during missing products import:", err);
  try {
    await queryClient.end();
  } catch {}
  process.exit(1);
});
