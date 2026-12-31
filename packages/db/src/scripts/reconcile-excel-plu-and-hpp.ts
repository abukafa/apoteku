import { existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { randomUUID } from "node:crypto";
import { eq, and, sql } from "drizzle-orm";
import { db, queryClient, schema } from "../index.js";
import { readXlsxWorkbook } from "./lib/xlsx-reader.js";

interface ExcelRowData {
  sheet: string;
  branchCode: string;
  plu: string;
  name: string;
  normName: string;
  compactName: string;
  unit: string;
  stock: number;
  buyPrice: number;
  saleGeneral: number;
  saleResep: number;
  saleGrosir: number;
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
  const xlsxPath = join(repoRoot, "docs", "stok_obat.xlsx");

  console.log("========================================================================");
  console.log(`🔧 [Apoteku Rekonsiliasi PLU & HPP] Mode: ${isApply ? "APPLY (WRITE DB)" : "DRY-RUN (PREVIEW)"}`);
  console.log(`📁 File: ${xlsxPath}`);
  console.log("========================================================================\n");

  // 1. Parse Excel
  const sheets = readXlsxWorkbook(xlsxPath);
  const excelByBranchName = new Map<string, ExcelRowData>();
  const excelMasterByName = new Map<string, ExcelRowData>();
  const excelMasterByCompact = new Map<string, ExcelRowData>();

  for (const sheet of sheets) {
    const branchCode = SHEET_TO_BRANCH[sheet.name];
    if (!branchCode) continue;
    for (const r of sheet.rows) {
      if (r.rowNum <= 2) continue;
      const name = (r.cells?.B || "").trim();
      if (!name) continue;
      const normName = normalizeName(name);
      const compactName = normName.replace(/\s+/g, "");
      const stock = Math.max(0, parseIdNumber(r.cells?.F));
      const buyPrice = Math.max(0, parseIdNumber(r.cells?.G));
      const saleGeneral = Math.max(0, parseIdNumber(r.cells?.H));
      const saleResep = Math.max(0, parseIdNumber(r.cells?.J)) || saleGeneral;
      const saleGrosir = Math.max(0, parseIdNumber(r.cells?.L)) || saleGeneral;
      const unit = (r.cells?.D || "PCS").trim().toUpperCase() || "PCS";
      const plu = cleanPlu(r.cells?.A);

      const key = `${branchCode}::${normName}`;
      const prev = excelByBranchName.get(key);
      if (prev) {
        prev.stock += stock;
        if (prev.buyPrice <= 0 && buyPrice > 0) prev.buyPrice = buyPrice;
      } else {
        excelByBranchName.set(key, {
          sheet: sheet.name,
          branchCode,
          plu,
          name,
          normName,
          compactName,
          unit,
          stock,
          buyPrice,
          saleGeneral,
          saleResep,
          saleGrosir
        });
      }

      // Master reference: prefer HF6 - CENTRAL, else first with buyPrice > 0
      const existingMaster = excelMasterByName.get(normName);
      if (!existingMaster || branchCode === "HF6" || (existingMaster.buyPrice <= 0 && buyPrice > 0)) {
        const entry = excelByBranchName.get(key)!;
        excelMasterByName.set(normName, entry);
        if (!excelMasterByCompact.has(compactName) || branchCode === "HF6") {
          excelMasterByCompact.set(compactName, entry);
        }
      }
    }
  }

  // 2. Load DB context
  const [tenant] = await db.select().from(schema.tenants).limit(1);
  if (!tenant) throw new Error("Tenant tidak ditemukan");
  const [adminUser] = await db.select().from(schema.users).where(eq(schema.users.tenantId, tenant.id)).limit(1);
  if (!adminUser) throw new Error("User admin tidak ditemukan");

  const branches = await db.select().from(schema.branches).where(eq(schema.branches.tenantId, tenant.id));
  const branchByCode = new Map(branches.map((b) => [b.code, b]));
  const branchById = new Map(branches.map((b) => [b.id, b]));

  const locations = await db.select().from(schema.inventoryLocations).where(eq(schema.inventoryLocations.tenantId, tenant.id));
  const defaultLocByBranchId = new Map<string, string>();
  for (const loc of locations) {
    if (loc.isDefault || !defaultLocByBranchId.has(loc.branchId)) {
      defaultLocByBranchId.set(loc.branchId, loc.id);
    }
  }

  const rawProducts = await db.select().from(schema.products).where(eq(schema.products.tenantId, tenant.id));
  const rawUnits = await db.select().from(schema.productUnits).where(eq(schema.productUnits.tenantId, tenant.id));
  const unitsByProdId = new Map<string, Array<typeof schema.productUnits.$inferSelect>>();
  for (const u of rawUnits) {
    const list = unitsByProdId.get(u.productId) || [];
    list.push(u);
    unitsByProdId.set(u.productId, list);
  }

  const prodById = new Map(rawProducts.map((p) => [p.id, p]));
  const prodByNormName = new Map<string, typeof schema.products.$inferSelect>();
  const prodByCompactName = new Map<string, typeof schema.products.$inferSelect>();
  const usedSkus = new Set<string>();
  for (const p of rawProducts) {
    usedSkus.add(p.sku.toUpperCase());
    const nn = normalizeName(p.name);
    const cn = compactNameKey(p.name);
    if (nn && !prodByNormName.has(nn)) prodByNormName.set(nn, p);
    if (cn && !prodByCompactName.has(cn)) prodByCompactName.set(cn, p);
  }

  function allocateUniqueSku(preferredPlu: string, branchCode: string): string {
    const base = (preferredPlu || `XL-${branchCode}`).replace(/\s+/g, "").slice(0, 40);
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

  // Post-Dec-16 ledger analysis per (branchId, productId)
  const ledgerStats = await db.execute(sql.raw(`
    SELECT 
      branch_id,
      product_id,
      BOOL_OR(notes LIKE 'Penyesuaian Stok SO-20261230%') as had_so_dec30,
      BOOL_OR(mutation_type IN ('PURCHASE_RECEIPT', 'CONSIGNMENT_IN') AND created_at > '2026-12-16 18:00:00+07') as had_purchase_after,
      COALESCE(SUM(
        CASE WHEN created_at > '2026-12-16 18:00:00+07' AND notes NOT LIKE 'Import Stok Awal Excel%'
        THEN CAST(quantity_base AS numeric) ELSE 0 END
      ), 0) as post_sync_delta
    FROM stock_ledger
    WHERE tenant_id = '${tenant.id}'
    GROUP BY branch_id, product_id
  `));

  const pairFlags = new Map<string, { hadSoDec30: boolean; hadPurchaseAfter: boolean; postSyncDelta: number }>();
  const productsWithPurchaseAfter = new Set<string>();
  for (const r of ledgerStats as any[]) {
    pairFlags.set(`${r.branch_id}::${r.product_id}`, {
      hadSoDec30: Boolean(r.had_so_dec30),
      hadPurchaseAfter: Boolean(r.had_purchase_after),
      postSyncDelta: Number(r.post_sync_delta || 0)
    });
    if (r.had_purchase_after) {
      productsWithPurchaseAfter.add(r.product_id);
    }
  }

  // Load STOK-AWAL-EXCEL batch stocks & all batch stocks
  const allBatchStocks = await db
    .select({
      id: schema.branchBatchStocks.id,
      branchId: schema.branchBatchStocks.branchId,
      locationId: schema.branchBatchStocks.locationId,
      productId: schema.branchBatchStocks.productId,
      batchId: schema.branchBatchStocks.batchId,
      qtyBase: schema.branchBatchStocks.qtyBase,
      buyPrice: schema.branchBatchStocks.buyPrice,
      batchNo: schema.productBatches.batchNo,
      updatedAt: schema.branchBatchStocks.updatedAt
    })
    .from(schema.branchBatchStocks)
    .innerJoin(schema.productBatches, eq(schema.branchBatchStocks.batchId, schema.productBatches.id))
    .where(eq(schema.branchBatchStocks.tenantId, tenant.id));

  const openingBatchByProduct = new Map<string, string>();
  const existingOpeningBatches = await db
    .select({ id: schema.productBatches.id, productId: schema.productBatches.productId })
    .from(schema.productBatches)
    .where(and(eq(schema.productBatches.tenantId, tenant.id), eq(schema.productBatches.batchNo, OPENING_BATCH_NO)));
  for (const b of existingOpeningBatches) {
    openingBatchByProduct.set(b.productId, b.id);
  }

  // Track stats
  let ghostZeroedCount = 0;
  let ghostZeroedValue = 0;
  let createdMissingProducts = 0;
  let restoredBranchStocks = 0;
  let restoredBranchValue = 0;
  let fixedMasterHppCount = 0;
  let fixedBatchHppCount = 0;

  const affectedBranchProducts = new Set<string>(); // `${branchId}::${productId}`
  const syncRunRefId = randomUUID();

  // STEP A: Zero out ghost STOK-AWAL-EXCEL (not in branch Excel & not touched by SO-20261230)
  for (const bbs of allBatchStocks) {
    if (bbs.batchNo !== OPENING_BATCH_NO) continue;
    const qty = Number(bbs.qtyBase || 0);
    if (qty <= 0) continue;

    const branch = branchById.get(bbs.branchId);
    const prod = prodById.get(bbs.productId);
    if (!branch || !prod) continue;

    const norm = normalizeName(prod.name);
    const ex = excelByBranchName.get(`${branch.code}::${norm}`);
    const flags = pairFlags.get(`${bbs.branchId}::${bbs.productId}`);

    if ((!ex || ex.stock === 0) && !flags?.hadSoDec30) {
      ghostZeroedCount++;
      ghostZeroedValue += qty * Number(bbs.buyPrice || prod.referenceBuyPriceBase || 0);
      affectedBranchProducts.add(`${bbs.branchId}::${bbs.productId}`);

      if (isApply) {
        await db
          .update(schema.branchBatchStocks)
          .set({ qtyBase: "0", updatedAt: new Date() })
          .where(eq(schema.branchBatchStocks.id, bbs.id));

        await db.insert(schema.stockLedger).values({
          tenantId: tenant.id,
          branchId: bbs.branchId,
          productId: bbs.productId,
          locationId: bbs.locationId,
          batchId: bbs.batchId,
          mutationType: "ADJUSTMENT",
          quantityBase: String(-qty),
          costPerUnit: String(Number(bbs.buyPrice || 0)),
          referenceId: syncRunRefId,
          notes: `Rekonsiliasi PLU Excel: hapus stok hantu (${qty} -> 0)`,
          createdBy: adminUser.id
        });
      }
    }
  }

  // STEP B: Create missing products from Excel & restore missing/wrong STOK-AWAL-EXCEL
  const openingStockMap = new Map<string, typeof allBatchStocks[number]>();
  for (const bbs of allBatchStocks) {
    if (bbs.batchNo === OPENING_BATCH_NO) {
      openingStockMap.set(`${bbs.branchId}::${bbs.productId}`, bbs);
    }
  }

  for (const [key, ex] of excelByBranchName.entries()) {
    if (ex.stock <= 0) continue;
    const branch = branchByCode.get(ex.branchCode);
    if (!branch) continue;
    const locationId = defaultLocByBranchId.get(branch.id);
    if (!locationId) continue;

    let prod = prodByNormName.get(ex.normName) || prodByCompactName.get(ex.compactName);
    if (!prod) {
      createdMissingProducts++;
      const newId = randomUUID();
      const newSku = allocateUniqueSku(ex.plu, ex.branchCode);
      const newProdObj = {
        id: newId,
        tenantId: tenant.id,
        sku: newSku,
        barcode: /^\d{8,14}$/.test(ex.plu) ? ex.plu : null,
        name: ex.name,
        baseUnit: ex.unit,
        defaultPurchaseUnit: ex.unit,
        referenceBuyPriceBase: String(ex.buyPrice),
        isActive: true,
        createdBy: adminUser.id,
        updatedBy: adminUser.id
      };

      if (isApply) {
        await db.insert(schema.products).values(newProdObj);
        await db.insert(schema.productUnits).values({
          tenantId: tenant.id,
          productId: newId,
          unitName: ex.unit,
          conversionFactor: "1",
          buyPrice: String(ex.buyPrice),
          salePriceGeneral: String(ex.saleGeneral),
          salePriceResep: String(ex.saleResep),
          salePriceGrosir: String(ex.saleGrosir),
          salePriceMember: String(ex.saleGeneral),
          salePriceDelivery: String(ex.saleGeneral),
          isBaseUnit: true,
          isSellable: true,
          isPurchaseUnit: true
        });
      }

      prod = newProdObj as any;
      prodById.set(newId, prod!);
      prodByNormName.set(ex.normName, prod!);
      prodByCompactName.set(ex.compactName, prod!);
    }

    const pairKey = `${branch.id}::${prod!.id}`;
    const flags = pairFlags.get(pairKey);
    const existingBbs = openingStockMap.get(pairKey);
    const currentQty = existingBbs ? Number(existingBbs.qtyBase || 0) : 0;

    // Only restore opening stock if NOT already counted in SO-20261230 and NOT matching
    if (!flags?.hadSoDec30 && !existingBbs) {
      const targetQty = Math.max(0, ex.stock + (flags?.postSyncDelta || 0));
      if (targetQty > 0) {
        restoredBranchStocks++;
        restoredBranchValue += targetQty * ex.buyPrice;
        affectedBranchProducts.add(pairKey);

        if (isApply) {
          let batchId = openingBatchByProduct.get(prod!.id);
          if (!batchId) {
            const [insBatch] = await db
              .insert(schema.productBatches)
              .values({
                tenantId: tenant.id,
                productId: prod!.id,
                batchNo: OPENING_BATCH_NO,
                expiredDate: null
              })
              .returning({ id: schema.productBatches.id });
            batchId = insBatch.id;
            openingBatchByProduct.set(prod!.id, batchId);
          }

          await db
            .insert(schema.branchBatchStocks)
            .values({
              tenantId: tenant.id,
              branchId: branch.id,
              locationId,
              productId: prod!.id,
              batchId,
              qtyBase: String(targetQty),
              buyPrice: String(ex.buyPrice)
            })
            .onConflictDoUpdate({
              target: [
                schema.branchBatchStocks.locationId,
                schema.branchBatchStocks.productId,
                schema.branchBatchStocks.batchId
              ],
              set: {
                qtyBase: String(targetQty),
                buyPrice: String(ex.buyPrice),
                updatedAt: new Date()
              }
            });

          await db.insert(schema.stockLedger).values({
            tenantId: tenant.id,
            branchId: branch.id,
            productId: prod!.id,
            locationId,
            batchId,
            mutationType: "ADJUSTMENT",
            quantityBase: String(targetQty - currentQty),
            costPerUnit: String(ex.buyPrice),
            referenceId: syncRunRefId,
            notes: `Rekonsiliasi PLU Excel: pulihkan stok asli (${currentQty} -> ${targetQty})`,
            createdBy: adminUser.id
          });
        }
      }
    }
  }

  // STEP C: Fix Real HPP on products (referenceBuyPriceBase + productUnits) & branchBatchStocks
  for (const prod of rawProducts) {
    if (productsWithPurchaseAfter.has(prod.id)) continue;
    const norm = normalizeName(prod.name);
    const exMaster = excelMasterByName.get(norm) || excelMasterByCompact.get(norm.replace(/\s+/g, ""));
    if (!exMaster || exMaster.buyPrice <= 0) continue;

    const currentRef = Number(prod.referenceBuyPriceBase || 0);
    if (Math.abs(currentRef - exMaster.buyPrice) > 1) {
      fixedMasterHppCount++;
      if (isApply) {
        await db
          .update(schema.products)
          .set({
            referenceBuyPriceBase: String(exMaster.buyPrice),
            updatedAt: new Date()
          })
          .where(eq(schema.products.id, prod.id));

        const pUnits = unitsByProdId.get(prod.id) || [];
        for (const u of pUnits) {
          const factor = Math.max(1, Number(u.conversionFactor || 1));
          await db
            .update(schema.productUnits)
            .set({ buyPrice: String(roundMoney(exMaster.buyPrice * factor)) })
            .where(eq(schema.productUnits.id, u.id));
        }
      }
    }
  }

  // Fix buyPrice on STOK-AWAL-EXCEL (and NON-BATCH / BATCH-OPENING-V2) in branch_batch_stocks
  for (const bbs of allBatchStocks) {
    if (bbs.batchNo !== OPENING_BATCH_NO && bbs.batchNo !== "NON-BATCH" && bbs.batchNo !== "BATCH-OPENING-V2") continue;
    const flags = pairFlags.get(`${bbs.branchId}::${bbs.productId}`);
    if (flags?.hadPurchaseAfter) continue;

    const branch = branchById.get(bbs.branchId);
    const prod = prodById.get(bbs.productId);
    if (!branch || !prod) continue;

    const norm = normalizeName(prod.name);
    const exBranch = excelByBranchName.get(`${branch.code}::${norm}`);
    const exMaster = excelMasterByName.get(norm) || excelMasterByCompact.get(norm.replace(/\s+/g, ""));
    const realHpp =
      exBranch && exBranch.buyPrice > 0
        ? exBranch.buyPrice
        : exMaster && exMaster.buyPrice > 0
          ? exMaster.buyPrice
          : 0;

    if (realHpp <= 0) continue;
    const currentBp = Number(bbs.buyPrice || 0);
    if (Math.abs(currentBp - realHpp) > 1) {
      fixedBatchHppCount++;
      if (isApply) {
        await db
          .update(schema.branchBatchStocks)
          .set({ buyPrice: String(realHpp), updatedAt: new Date() })
          .where(eq(schema.branchBatchStocks.id, bbs.id));
      }
    }
  }

  // STEP D: Resync branch_stocks.total_qty_base for all affected (branchId, productId)
  if (isApply && affectedBranchProducts.size > 0) {
    for (const pairKey of affectedBranchProducts) {
      const [branchId, productId] = pairKey.split("::");
      const locationId = defaultLocByBranchId.get(branchId);
      if (!locationId) continue;

      const sumRes = await db
        .select({
          total: sql<string>`COALESCE(SUM(CAST(${schema.branchBatchStocks.qtyBase} AS numeric)), 0)`
        })
        .from(schema.branchBatchStocks)
        .where(and(eq(schema.branchBatchStocks.branchId, branchId), eq(schema.branchBatchStocks.productId, productId)));

      const newTotal = Number(sumRes[0]?.total || 0);

      await db
        .insert(schema.branchStocks)
        .values({
          tenantId: tenant.id,
          branchId,
          locationId,
          productId,
          totalQtyBase: String(newTotal),
          unbatchedQtyBase: "0"
        })
        .onConflictDoUpdate({
          target: [schema.branchStocks.locationId, schema.branchStocks.productId],
          set: {
            totalQtyBase: String(newTotal),
            unbatchedQtyBase: "0",
            updatedAt: new Date()
          }
        });
    }
  }

  console.log("=== RINGKASAN REKONSILIASI ===");
  console.log(`1. Stok hantu (bentrok PLU) dinolkan : ${ghostZeroedCount} batch (Rp ${Math.round(ghostZeroedValue).toLocaleString("id-ID")})`);
  console.log(`2. Produk master hilang dibuat baru   : ${createdMissingProducts} produk`);
  console.log(`3. Stok asli cabang dipulihkan        : ${restoredBranchStocks} batch (Rp ${Math.round(restoredBranchValue).toLocaleString("id-ID")})`);
  console.log(`4. Master HPP (referenceBuyPrice) fix : ${fixedMasterHppCount} produk`);
  console.log(`5. Batch HPP (buyPrice) diperbaiki    : ${fixedBatchHppCount} batch`);
  console.log(`6. Total (branch, product) disinkron  : ${affectedBranchProducts.size} pasangan`);

  await queryClient.end();
  process.exit(0);
}

main().catch(async (e) => {
  console.error("❌ Error:", e);
  try {
    await queryClient.end();
  } catch {}
  process.exit(1);
});
