import { queryClient } from "../client.js";

async function main() {
  console.log("Starting migration for Bundles, Delivery Couriers, and Services...");

  // 1. Column product_type in products
  await queryClient`
    ALTER TABLE products 
    ADD COLUMN IF NOT EXISTS product_type VARCHAR(20) DEFAULT 'REGULAR' NOT NULL;
  `;
  console.log("✓ products.product_type verified");

  // 2. Table product_bundle_items
  await queryClient`
    CREATE TABLE IF NOT EXISTS product_bundle_items (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
      bundle_product_id UUID NOT NULL REFERENCES products(id) ON DELETE CASCADE,
      component_product_id UUID NOT NULL REFERENCES products(id) ON DELETE CASCADE,
      quantity NUMERIC(24, 8) NOT NULL,
      sort_order INTEGER DEFAULT 0 NOT NULL,
      created_at TIMESTAMPTZ DEFAULT now() NOT NULL
    );
  `;
  await queryClient`
    CREATE UNIQUE INDEX IF NOT EXISTS uq_bundle_component 
    ON product_bundle_items (bundle_product_id, component_product_id);
  `;
  await queryClient`
    CREATE INDEX IF NOT EXISTS idx_bundle_items 
    ON product_bundle_items (bundle_product_id);
  `;
  console.log("✓ table product_bundle_items verified");

  // 3. Columns in sales_transactions
  await queryClient`
    ALTER TABLE sales_transactions 
    ADD COLUMN IF NOT EXISTS shipping_cost NUMERIC(24, 8) DEFAULT 0 NOT NULL,
    ADD COLUMN IF NOT EXISTS shipping_courier VARCHAR(50),
    ADD COLUMN IF NOT EXISTS service_fee NUMERIC(24, 8) DEFAULT 0 NOT NULL,
    ADD COLUMN IF NOT EXISTS service_fee_note TEXT;
  `;
  console.log("✓ sales_transactions shipping & service fee columns verified");

  // 4. Table delivery_couriers
  await queryClient`
    CREATE TABLE IF NOT EXISTS delivery_couriers (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
      code VARCHAR(50) NOT NULL,
      name VARCHAR(100) NOT NULL,
      default_fee NUMERIC(24, 8) DEFAULT 0 NOT NULL,
      is_active BOOLEAN DEFAULT true NOT NULL,
      created_at TIMESTAMPTZ DEFAULT now() NOT NULL
    );
  `;
  await queryClient`
    CREATE UNIQUE INDEX IF NOT EXISTS uq_delivery_courier_code 
    ON delivery_couriers (tenant_id, code);
  `;
  console.log("✓ table delivery_couriers verified");

  // 5. Table clinic_services
  await queryClient`
    CREATE TABLE IF NOT EXISTS clinic_services (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
      code VARCHAR(50) NOT NULL,
      name VARCHAR(255) NOT NULL,
      category VARCHAR(100) DEFAULT 'TINDAKAN' NOT NULL,
      tariff NUMERIC(24, 8) DEFAULT 0 NOT NULL,
      description TEXT,
      is_active BOOLEAN DEFAULT true NOT NULL,
      created_at TIMESTAMPTZ DEFAULT now() NOT NULL
    );
  `;
  await queryClient`
    CREATE UNIQUE INDEX IF NOT EXISTS uq_clinic_service_code 
    ON clinic_services (tenant_id, code);
  `;
  console.log("✓ table clinic_services verified");

  // 6. Seed defaults for all active tenants
  const tenants = await queryClient`SELECT id FROM tenants LIMIT 5`;
  for (const t of tenants) {
    const tenantId = t.id;

    // Seed couriers
    const defaultCouriers = [
      { code: "JNT", name: "J&T Express", defaultFee: 10000 },
      { code: "JNE", name: "JNE Express", defaultFee: 10000 },
      { code: "GOJEK", name: "Gojek (Gosend)", defaultFee: 15000 },
      { code: "GRAB", name: "GrabExpress", defaultFee: 15000 },
      { code: "MAXIM", name: "Maxim Delivery", defaultFee: 8000 },
      { code: "KURIR_TOKO", name: "Kurir Internal Apotek", defaultFee: 5000 }
    ];

    for (const c of defaultCouriers) {
      await queryClient`
        INSERT INTO delivery_couriers (tenant_id, code, name, default_fee, is_active)
        VALUES (${tenantId}, ${c.code}, ${c.name}, ${c.defaultFee}, true)
        ON CONFLICT (tenant_id, code) DO NOTHING;
      `;
    }

    // Seed clinic services
    const defaultServices = [
      { code: "GULA_DARAH", name: "Cek Gula Darah Sewaktu (GDS)", category: "PEMERIKSAAN", tariff: 15000, description: "Pemeriksaan kadar glukosa darah kapiler menggunakan strip tes." },
      { code: "KOLESTEROL", name: "Cek Kolesterol Total", category: "PEMERIKSAAN", tariff: 25000, description: "Pemeriksaan kolesterol total kapiler." },
      { code: "ASAM_URAT", name: "Cek Asam Urat (Uric Acid)", category: "PEMERIKSAAN", tariff: 15000, description: "Pemeriksaan kadar asam urat kapiler." },
      { code: "TENSI_DARAH", name: "Pemeriksaan Tekanan Darah (Tensi)", category: "PEMERIKSAAN", tariff: 5000, description: "Pemeriksaan tekanan darah digital/tensimeter." },
      { code: "INJEKSI_VIT", name: "Jasa Injeksi / Suntik Vitamin", category: "TINDAKAN", tariff: 20000, description: "Jasa penyuntikan obat/vitamin oleh tenaga medis berizin." },
      { code: "GANTI_VERBAND", name: "Perawatan Luka & Ganti Verband", category: "TINDAKAN", tariff: 30000, description: "Pembersihan luka minor dan penggantian perban." },
      { code: "KONSULTASI_PIO", name: "Konsultasi Apoteker Khusus (PIO)", category: "KONSULTASI", tariff: 10000, description: "Konseling mendalam mengenai polifarmasi, kepatuhan, & efek samping obat." }
    ];

    for (const s of defaultServices) {
      await queryClient`
        INSERT INTO clinic_services (tenant_id, code, name, category, tariff, description, is_active)
        VALUES (${tenantId}, ${s.code}, ${s.name}, ${s.category}, ${s.tariff}, ${s.description}, true)
        ON CONFLICT (tenant_id, code) DO NOTHING;
      `;
    }
  }
  console.log("✓ Seeded default couriers and clinic services");

  // 6. Columns default_tuslah & default_embalase in tenants
  await queryClient`
    ALTER TABLE tenants 
    ADD COLUMN IF NOT EXISTS default_tuslah NUMERIC(12, 2) DEFAULT 1000.00 NOT NULL,
    ADD COLUMN IF NOT EXISTS default_embalase NUMERIC(12, 2) DEFAULT 500.00 NOT NULL;
  `;
  console.log("✓ tenants default_tuslah & default_embalase columns verified");

  console.log("Migration completed successfully!");
  process.exit(0);
}

main().catch((err) => {
  console.error("Migration error:", err);
  process.exit(1);
});
