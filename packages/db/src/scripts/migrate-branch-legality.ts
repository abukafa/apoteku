import { db, schema } from "../index.js";
import { sql } from "drizzle-orm";

async function main() {
  console.log("1. Menambahkan kolom legalitas farmasi & array Apoteker/SIPA ke tabel branches...");

  await db.execute(sql`
    ALTER TABLE branches
      ADD COLUMN IF NOT EXISTS pharmacist_name text[] NOT NULL DEFAULT '{}'::text[],
      ADD COLUMN IF NOT EXISTS sipa_number text[] NOT NULL DEFAULT '{}'::text[],
      ADD COLUMN IF NOT EXISTS sipa_expiry varchar(50),
      ADD COLUMN IF NOT EXISTS sia_number varchar(100),
      ADD COLUMN IF NOT EXISTS nib varchar(100),
      ADD COLUMN IF NOT EXISTS npwp varchar(50);
  `);

  console.log("2. Memeriksa apakah kolom lama masih ada di tabel tenants untuk backfill data cabang...");

  const tenantCols = await db.execute(sql`
    SELECT column_name
    FROM information_schema.columns
    WHERE table_name = 'tenants'
      AND column_name IN ('pharmacist_name', 'responsible_person', 'sipa_number', 'sipa_expiry', 'sia_number', 'nib', 'npwp');
  `);

  const existingCols = new Set((tenantCols as any[]).map((r: any) => String(r.column_name)));

  if (existingCols.has("pharmacist_name") || existingCols.has("sipa_number") || existingCols.has("sia_number")) {
    console.log("   Menyalin data legalitas lama dari tenants ke seluruh cabang yang belum terisi...");

    await db.execute(sql`
      UPDATE branches b
      SET
        pharmacist_name = CASE
          WHEN cardinality(b.pharmacist_name) = 0 AND t.pharmacist_name IS NOT NULL AND btrim(t.pharmacist_name) <> ''
            THEN ARRAY[btrim(t.pharmacist_name)]
          ELSE b.pharmacist_name
        END,
        sipa_number = CASE
          WHEN cardinality(b.sipa_number) = 0 AND t.sipa_number IS NOT NULL AND btrim(t.sipa_number) <> ''
            THEN ARRAY[btrim(t.sipa_number)]
          ELSE b.sipa_number
        END,
        sipa_expiry = COALESCE(NULLIF(btrim(b.sipa_expiry), ''), t.sipa_expiry),
        sia_number = COALESCE(NULLIF(btrim(b.sia_number), ''), t.sia_number),
        nib = COALESCE(NULLIF(btrim(b.nib), ''), t.nib),
        npwp = COALESCE(NULLIF(btrim(b.npwp), ''), t.npwp)
      FROM tenants t
      WHERE b.tenant_id = t.id;
    `);
  }

  console.log("3. Menghapus kolom legalitas & responsible_person dari tabel tenants...");

  await db.execute(sql`
    ALTER TABLE tenants
      DROP COLUMN IF EXISTS pharmacist_name,
      DROP COLUMN IF EXISTS responsible_person,
      DROP COLUMN IF EXISTS sipa_number,
      DROP COLUMN IF EXISTS sipa_expiry,
      DROP COLUMN IF EXISTS sia_number,
      DROP COLUMN IF EXISTS nib,
      DROP COLUMN IF EXISTS npwp;
  `);

  const branches = await db
    .select({
      id: schema.branches.id,
      code: schema.branches.code,
      name: schema.branches.name,
      pharmacistName: schema.branches.pharmacistName,
      sipaNumber: schema.branches.sipaNumber,
      sipaExpiry: schema.branches.sipaExpiry,
      siaNumber: schema.branches.siaNumber,
      nib: schema.branches.nib,
      npwp: schema.branches.npwp
    })
    .from(schema.branches);

  console.log("4. Verifikasi hasil migrasi tabel branches:");
  console.log(JSON.stringify(branches, null, 2));
  process.exit(0);
}

main().catch((err) => {
  console.error("Migrasi legalitas cabang gagal:", err);
  process.exit(1);
});
