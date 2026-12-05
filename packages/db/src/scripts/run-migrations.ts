import { queryClient } from "../client.js";

interface SchemaMigration {
  id: string;
  description: string;
  up: () => Promise<void>;
}

const MIGRATIONS: SchemaMigration[] = [
  {
    id: "20261204_01_products_detail_columns",
    description: "Add image_url, description, composition columns to products",
    up: async () => {
      await queryClient.unsafe(`
        ALTER TABLE products
          ADD COLUMN IF NOT EXISTS image_url text,
          ADD COLUMN IF NOT EXISTS description text,
          ADD COLUMN IF NOT EXISTS composition text;
      `);
    }
  },
  {
    id: "20261204_02_branch_legality_arrays",
    description:
      "Move pharmacy legality fields from tenants to branches with array pharmacist_name & sipa_number, drop responsible_person",
    up: async () => {
      await queryClient.unsafe(`
        ALTER TABLE branches
          ADD COLUMN IF NOT EXISTS pharmacist_name text[] NOT NULL DEFAULT '{}'::text[],
          ADD COLUMN IF NOT EXISTS sipa_number text[] NOT NULL DEFAULT '{}'::text[],
          ADD COLUMN IF NOT EXISTS sipa_expiry varchar(50),
          ADD COLUMN IF NOT EXISTS sia_number varchar(100),
          ADD COLUMN IF NOT EXISTS nib varchar(100),
          ADD COLUMN IF NOT EXISTS npwp varchar(50);
      `);

      const tenantCols = await queryClient`
        SELECT column_name
        FROM information_schema.columns
        WHERE table_schema = 'public'
          AND table_name = 'tenants'
          AND column_name IN (
            'pharmacist_name',
            'responsible_person',
            'sipa_number',
            'sipa_expiry',
            'sia_number',
            'nib',
            'npwp'
          );
      `;

      const existing = new Set(tenantCols.map((r) => String(r.column_name)));

      if (existing.has("pharmacist_name") || existing.has("sipa_number") || existing.has("sia_number")) {
        await queryClient.unsafe(`
          UPDATE branches b
          SET
            pharmacist_name = CASE
              WHEN cardinality(b.pharmacist_name) = 0
                   AND t.pharmacist_name IS NOT NULL
                   AND btrim(t.pharmacist_name) <> ''
                THEN ARRAY[btrim(t.pharmacist_name)]
              ELSE b.pharmacist_name
            END,
            sipa_number = CASE
              WHEN cardinality(b.sipa_number) = 0
                   AND t.sipa_number IS NOT NULL
                   AND btrim(t.sipa_number) <> ''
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

      await queryClient.unsafe(`
        ALTER TABLE tenants
          DROP COLUMN IF EXISTS pharmacist_name,
          DROP COLUMN IF EXISTS responsible_person,
          DROP COLUMN IF EXISTS sipa_number,
          DROP COLUMN IF EXISTS sipa_expiry,
          DROP COLUMN IF EXISTS sia_number,
          DROP COLUMN IF EXISTS nib,
          DROP COLUMN IF EXISTS npwp;
      `);
    }
  },
  {
    id: "20261205_01_branch_printing_cleanup",
    description:
      "Move signature_url & stamp_url from tenants to branches and drop redundant receipt_header & receipt_footer columns",
    up: async () => {
      await queryClient.unsafe(`
        ALTER TABLE branches
          ADD COLUMN IF NOT EXISTS signature_url text,
          ADD COLUMN IF NOT EXISTS stamp_url text;
      `);

      const tenantCols = await queryClient`
        SELECT column_name
        FROM information_schema.columns
        WHERE table_schema = 'public'
          AND table_name = 'tenants'
          AND column_name IN ('signature_url', 'stamp_url');
      `;

      const existing = new Set(tenantCols.map((r) => String(r.column_name)));

      if (existing.has("signature_url") || existing.has("stamp_url")) {
        await queryClient.unsafe(`
          UPDATE branches b
          SET
            signature_url = COALESCE(NULLIF(btrim(b.signature_url), ''), t.signature_url),
            stamp_url = COALESCE(NULLIF(btrim(b.stamp_url), ''), t.stamp_url)
          FROM tenants t
          WHERE b.tenant_id = t.id;
        `);
      }

      await queryClient.unsafe(`
        ALTER TABLE tenants
          DROP COLUMN IF EXISTS signature_url,
          DROP COLUMN IF EXISTS stamp_url,
          DROP COLUMN IF EXISTS receipt_header,
          DROP COLUMN IF EXISTS receipt_footer;
      `);

      await queryClient.unsafe(`
        ALTER TABLE branches
          DROP COLUMN IF EXISTS receipt_header,
          DROP COLUMN IF EXISTS receipt_footer;
      `);
    }
  }
];

async function main() {
  console.log("🔄 [DB Migration Runner] Checking schema migrations...");

  await queryClient.unsafe(`
    CREATE TABLE IF NOT EXISTS app_schema_migrations (
      id text PRIMARY KEY,
      description text,
      applied_at timestamptz NOT NULL DEFAULT now()
    );
  `);

  const appliedRows = await queryClient`SELECT id FROM app_schema_migrations`;
  const applied = new Set(appliedRows.map((r) => String(r.id)));

  let appliedCount = 0;

  for (const m of MIGRATIONS) {
    if (applied.has(m.id)) {
      console.log(`  ✓ [SKIP] ${m.id} (already applied)`);
      continue;
    }

    console.log(`  ▶ [APPLY] ${m.id}: ${m.description}`);
    await m.up();
    await queryClient`
      INSERT INTO app_schema_migrations (id, description)
      VALUES (${m.id}, ${m.description})
      ON CONFLICT (id) DO NOTHING
    `;
    appliedCount++;
    console.log(`  ✅ [DONE] ${m.id}`);
  }

  console.log(
    `✅ [DB Migration Runner] Completed (${appliedCount} newly applied, ${MIGRATIONS.length - appliedCount} skipped).`
  );
  await queryClient.end();
  process.exit(0);
}

main().catch(async (err) => {
  console.error("❌ [DB Migration Runner] Migration failed:", err);
  try {
    await queryClient.end();
  } catch {}
  process.exit(1);
});
