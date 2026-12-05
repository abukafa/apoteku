import { db, schema } from "../index.js";
import { sql } from "drizzle-orm";

async function main() {
  console.log("1. Menambahkan kolom signature_url & stamp_url ke tabel branches...");

  await db.execute(sql`
    ALTER TABLE branches
      ADD COLUMN IF NOT EXISTS signature_url text,
      ADD COLUMN IF NOT EXISTS stamp_url text;
  `);

  console.log("2. Memeriksa apakah kolom signature_url / stamp_url masih ada di tabel tenants untuk backfill...");

  const tenantCols = await db.execute(sql`
    SELECT column_name
    FROM information_schema.columns
    WHERE table_name = 'tenants'
      AND column_name IN ('signature_url', 'stamp_url', 'receipt_header', 'receipt_footer');
  `);

  const existingCols = new Set((tenantCols as any[]).map((r: any) => String(r.column_name)));

  if (existingCols.has("signature_url") || existingCols.has("stamp_url")) {
    console.log("   Menyalin TTD Digital & Cap Stempel lama dari tenants ke cabang yang belum terisi...");

    await db.execute(sql`
      UPDATE branches b
      SET
        signature_url = COALESCE(NULLIF(btrim(b.signature_url), ''), t.signature_url),
        stamp_url = COALESCE(NULLIF(btrim(b.stamp_url), ''), t.stamp_url)
      FROM tenants t
      WHERE b.tenant_id = t.id;
    `);
  }

  console.log("3. Menghapus signature_url, stamp_url, receipt_header, receipt_footer dari tabel tenants...");

  await db.execute(sql`
    ALTER TABLE tenants
      DROP COLUMN IF EXISTS signature_url,
      DROP COLUMN IF EXISTS stamp_url,
      DROP COLUMN IF EXISTS receipt_header,
      DROP COLUMN IF EXISTS receipt_footer;
  `);

  console.log("4. Menghapus receipt_header & receipt_footer dari tabel branches (kini digenerate otomatis)...");

  await db.execute(sql`
    ALTER TABLE branches
      DROP COLUMN IF EXISTS receipt_header,
      DROP COLUMN IF EXISTS receipt_footer;
  `);

  const branches = await db
    .select({
      id: schema.branches.id,
      code: schema.branches.code,
      name: schema.branches.name,
      signatureUrl: schema.branches.signatureUrl,
      stampUrl: schema.branches.stampUrl
    })
    .from(schema.branches);

  console.log("5. Verifikasi hasil migrasi tabel branches:");
  console.log(JSON.stringify(branches, null, 2));
  process.exit(0);
}

main().catch((err) => {
  console.error("Migrasi TTD/stempel cabang gagal:", err);
  process.exit(1);
});
