import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import Papa from "papaparse";
import { eq } from "drizzle-orm";
import { queryClient } from "../client.js";
import { db, schema } from "../index.js";

function resolveRepoRoot(): string {
  const candidates = [
    process.cwd(),
    resolve(process.cwd(), "../.."),
    resolve(import.meta.dir, "../../../..")
  ];
  for (const dir of candidates) {
    if (existsSync(join(dir, "turbo.json"))) return dir;
  }
  return process.cwd();
}

/**
 * Decode Python bytes literal string like `b'\xff\xd8\xff\xe0...'` into a Buffer.
 */
function decodePythonBytesLiteral(raw: string): Buffer | null {
  const trimmed = raw.trim();
  if (!(trimmed.startsWith("b'") || trimmed.startsWith('b"'))) return null;
  const quote = trimmed[1];
  if (!trimmed.endsWith(quote)) return null;
  const inner = trimmed.slice(2, -1);

  const bytes: number[] = [];
  for (let i = 0; i < inner.length; i++) {
    const ch = inner[i];
    if (ch === "\\" && i + 1 < inner.length) {
      const next = inner[i + 1];
      if (next === "x" && i + 3 < inner.length) {
        const hex = inner.slice(i + 2, i + 4);
        const val = parseInt(hex, 16);
        if (!Number.isNaN(val)) {
          bytes.push(val);
          i += 3;
          continue;
        }
      } else if (next === "n") {
        bytes.push(0x0a);
        i++;
        continue;
      } else if (next === "r") {
        bytes.push(0x0d);
        i++;
        continue;
      } else if (next === "t") {
        bytes.push(0x09);
        i++;
        continue;
      } else if (next === "\\") {
        bytes.push(0x5c);
        i++;
        continue;
      } else if (next === "'") {
        bytes.push(0x27);
        i++;
        continue;
      } else if (next === '"') {
        bytes.push(0x22);
        i++;
        continue;
      }
    }
    bytes.push(inner.charCodeAt(i) & 0xff);
  }
  return bytes.length > 0 ? Buffer.from(bytes) : null;
}

function detectImageExtension(buf: Buffer): string {
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return "jpg";
  if (buf.length >= 4 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return "png";
  if (buf.length >= 4 && buf[0] === 0x47 && buf[1] === 0x49 && buf[2] === 0x46) return "gif";
  return "jpg";
}

function parseCsv<T>(filePath: string): T[] {
  if (!existsSync(filePath)) return [];
  const content = readFileSync(filePath, "utf-8");
  const parsed = Papa.parse<T>(content, {
    header: true,
    skipEmptyLines: true,
    dynamicTyping: false
  });
  return parsed.data;
}

async function run() {
  console.log("1. Adding image_url, description, composition columns to products...");
  await queryClient.unsafe(`
    ALTER TABLE products ADD COLUMN IF NOT EXISTS image_url text;
    ALTER TABLE products ADD COLUMN IF NOT EXISTS description text;
    ALTER TABLE products ADD COLUMN IF NOT EXISTS composition text;
  `);
  console.log("   Columns ensured.");

  const repoRoot = resolveRepoRoot();
  const legacyDir = join(repoRoot, "docs", "legacy_database");
  if (!existsSync(legacyDir)) {
    console.log("   No legacy_database directory found, skipping backfill.");
    process.exit(0);
  }

  console.log("2. Backfilling product details from GampangApotek CSV...");
  const uploadsDir = join(repoRoot, "uploads", "products");
  mkdirSync(uploadsDir, { recursive: true });

  // Build parent map from BARANG.csv (child ID_BARANG -> parent ID_BARANG) & fungsiObat map
  const barangRows = parseCsv<any>(join(legacyDir, "BARANG.csv"));
  const fungsiRows = parseCsv<any>(join(legacyDir, "FUNGSIOBAT.csv"));
  const descRows = parseCsv<any>(join(legacyDir, "DESKRIPSIBARANG.csv"));

  const fungsiMap = new Map<string, string>();
  for (const f of fungsiRows) {
    if (f.ID_FUNGSIOBAT && f.NAMA_FUNGSIOBAT) {
      const idKey = String(Math.round(Number(f.ID_FUNGSIOBAT)));
      fungsiMap.set(idKey, String(f.NAMA_FUNGSIOBAT).trim());
    }
  }

  const childToParent = new Map<number, number>();
  const barangFungsiMap = new Map<number, string>();
  for (const b of barangRows) {
    const id = parseInt(String(b.ID_BARANG || ""), 10);
    if (!Number.isFinite(id)) continue;
    const parentRaw = String(b.ID_SATUAN_DARI || "").trim();
    const parentId = parentRaw && parentRaw !== "0" ? parseInt(parentRaw, 10) : NaN;
    if (Number.isFinite(parentId) && parentId !== id) {
      childToParent.set(id, parentId);
    }
    const fungsiRaw = String(b.ID_FUNGSIOBAT || "").trim();
    if (fungsiRaw) {
      const fungsiName = fungsiMap.get(String(Math.round(Number(fungsiRaw))));
      if (fungsiName) {
        const targetLegacyId = Number.isFinite(parentId) && parentId !== id ? parentId : id;
        if (!barangFungsiMap.has(targetLegacyId)) {
          barangFungsiMap.set(targetLegacyId, fungsiName);
        }
      }
    }
  }

  // Load existing products keyed by legacyIdBarang
  const existingProducts = await db
    .select({
      id: schema.products.id,
      legacyIdBarang: schema.products.legacyIdBarang,
      imageUrl: schema.products.imageUrl,
      description: schema.products.description,
      composition: schema.products.composition,
      activeSubstance: schema.products.activeSubstance,
      dosageForm: schema.products.dosageForm,
      defaultDosage: schema.products.defaultDosage,
      indications: schema.products.indications,
      sideEffects: schema.products.sideEffects
    })
    .from(schema.products);

  const byLegacyId = new Map<number, (typeof existingProducts)[number]>();
  for (const p of existingProducts) {
    if (p.legacyIdBarang !== null && p.legacyIdBarang !== undefined) {
      byLegacyId.set(p.legacyIdBarang, p);
    }
  }

  let updatedDescCount = 0;
  let extractedImagesCount = 0;

  for (const d of descRows) {
    const rawId = parseInt(String(d.ID_BARANG || ""), 10);
    if (!Number.isFinite(rawId)) continue;
    const targetLegacyId = byLegacyId.has(rawId) ? rawId : childToParent.get(rawId) ?? rawId;
    const prod = byLegacyId.get(targetLegacyId);
    if (!prod) continue;

    const patch: Record<string, any> = {};

    const rawImg = String(d.GAMBAR || "").trim();
    if (rawImg && !prod.imageUrl) {
      const buf = decodePythonBytesLiteral(rawImg);
      if (buf && buf.length > 100) {
        const ext = detectImageExtension(buf);
        const filename = `legacy_${targetLegacyId}.${ext}`;
        writeFileSync(join(uploadsDir, filename), buf);
        patch.imageUrl = `/uploads/products/${filename}`;
        prod.imageUrl = patch.imageUrl;
        extractedImagesCount++;
      }
    }

    const description = String(d.DESKRIPSI || "").trim();
    if (description && !prod.description) {
      patch.description = description;
      prod.description = description;
    }

    const composition = String(d.KOMPOSISI || "").trim();
    if (composition && !prod.composition) {
      patch.composition = composition;
      prod.composition = composition;
    }

    const activeSubstance = String(d.ZAT_AKTIF || "").trim();
    if (activeSubstance && !prod.activeSubstance) {
      patch.activeSubstance = activeSubstance;
      prod.activeSubstance = activeSubstance;
    }

    const dosageForm = String(d.BENTUK_SEDIAAN || "").trim();
    if (dosageForm && !prod.dosageForm) {
      patch.dosageForm = dosageForm;
      prod.dosageForm = dosageForm;
    }

    const defaultDosage = String(d.DOSIS || "").trim();
    if (defaultDosage && !prod.defaultDosage) {
      patch.defaultDosage = defaultDosage;
      prod.defaultDosage = defaultDosage;
    }

    const indications = String(d.INDIKASI || "").trim();
    if (indications && !prod.indications) {
      patch.indications = indications;
      prod.indications = indications;
    }

    const sideEffects = String(d.EFEK_SAMPING || "").trim();
    if (sideEffects && !prod.sideEffects) {
      patch.sideEffects = sideEffects;
      prod.sideEffects = sideEffects;
    }

    if (Object.keys(patch).length > 0) {
      await db.update(schema.products).set(patch).where(eq(schema.products.id, prod.id));
      updatedDescCount++;
    }
  }

  // Backfill indications from FUNGSIOBAT.csv where indications is still empty
  let fungsiBackfillCount = 0;
  for (const [legacyId, fungsiName] of barangFungsiMap.entries()) {
    const prod = byLegacyId.get(legacyId);
    if (!prod || prod.indications) continue;
    await db
      .update(schema.products)
      .set({ indications: fungsiName })
      .where(eq(schema.products.id, prod.id));
    prod.indications = fungsiName;
    fungsiBackfillCount++;
  }

  console.log(
    `Migration & backfill SUCCESS: ${extractedImagesCount} images extracted, ${updatedDescCount} products enriched from DESKRIPSIBARANG, ${fungsiBackfillCount} indications backfilled from FUNGSIOBAT.`
  );
  process.exit(0);
}

run().catch((err) => {
  console.error("Migration failed:", err);
  process.exit(1);
});
