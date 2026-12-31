import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { writeXlsxWorkbook } from "./lib/xlsx-writer.js";
import { buildUniqueAuditSheets, type VpsAuditProduct } from "./lib/stok-audit-builder.js";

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

function loadVpsProductsFromTsv(tsvPath: string): VpsAuditProduct[] {
  const lines = readFileSync(tsvPath, "utf-8").split(/\r?\n/).filter(Boolean);
  return lines.map((line) => {
    const [sku = "", barcode = "", name = "", baseUnit = ""] = line.split("\t");
    return {
      sku: sku.trim(),
      barcode: barcode.trim(),
      name: name.trim(),
      baseUnit: baseUnit.trim()
    };
  });
}

function main() {
  const args = process.argv.slice(2);
  const vpsArg = args.find((a) => a.startsWith("--vps-tsv="))?.slice(10);
  if (!vpsArg) {
    throw new Error("Harap sertakan --vps-tsv=<path-ke-tsv-vps>");
  }

  const repoRoot = resolveRepoRoot();
  const sourcePath = join(repoRoot, "docs", "stok_obat.xlsx");
  const outArg = args.find((a) => a.startsWith("--out="))?.slice(6);
  const outPath = outArg
    ? resolve(process.cwd(), outArg)
    : join(repoRoot, "docs", "stok_obat_unik_audit_vps.xlsx");

  const vpsProducts = loadVpsProductsFromTsv(resolve(process.cwd(), vpsArg));
  const { sheets, stats } = buildUniqueAuditSheets(sourcePath, vpsProducts);

  writeXlsxWorkbook(outPath, sheets);
  console.log(JSON.stringify({ outPath, ...stats }, null, 2));
}

main();
