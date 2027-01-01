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
  },
  {
    id: "20261209_01_branch_shifts_master",
    description:
      "Create per-branch shift schedules table (branch_shifts) and link optional branch_shift_id + shift_name snapshot on cashier_shifts",
    up: async () => {
      await queryClient.unsafe(`
        CREATE TABLE IF NOT EXISTS branch_shifts (
          id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
          tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
          branch_id uuid NOT NULL REFERENCES branches(id) ON DELETE CASCADE,
          name varchar(100) NOT NULL,
          start_time varchar(10) NOT NULL,
          end_time varchar(10) NOT NULL,
          sort_order integer NOT NULL DEFAULT 1,
          is_active boolean NOT NULL DEFAULT true,
          created_at timestamptz NOT NULL DEFAULT now(),
          updated_at timestamptz NOT NULL DEFAULT now()
        );
      `);

      await queryClient.unsafe(`
        CREATE UNIQUE INDEX IF NOT EXISTS uq_branch_shift_name
          ON branch_shifts (branch_id, name);
      `);

      await queryClient.unsafe(`
        CREATE INDEX IF NOT EXISTS idx_branch_shift_branch_sort
          ON branch_shifts (branch_id, sort_order);
      `);

      await queryClient.unsafe(`
        ALTER TABLE cashier_shifts
          ADD COLUMN IF NOT EXISTS branch_shift_id uuid REFERENCES branch_shifts(id) ON DELETE SET NULL,
          ADD COLUMN IF NOT EXISTS shift_name varchar(150);
      `);
    }
  },
  {
    id: "20261210_01_purchase_item_price_growth",
    description: "Add price growth & catalog HNA/HJA sync audit columns to purchase_invoice_items",
    up: async () => {
      await queryClient.unsafe(`
        ALTER TABLE purchase_invoice_items
          ADD COLUMN IF NOT EXISTS price_growth_amount numeric(24, 8) NOT NULL DEFAULT 0,
          ADD COLUMN IF NOT EXISTS price_growth_percent numeric(10, 4) NOT NULL DEFAULT 0,
          ADD COLUMN IF NOT EXISTS hna_updated_to_catalog boolean NOT NULL DEFAULT false,
          ADD COLUMN IF NOT EXISTS sale_price_updated boolean NOT NULL DEFAULT false;
      `);
    }
  },
  {
    id: "20261214_01_tenant_subdomain",
    description: "Add unique subdomain slug column to tenants and backfill from website/code",
    up: async () => {
      await queryClient.unsafe(`
        ALTER TABLE tenants
          ADD COLUMN IF NOT EXISTS subdomain varchar(100);

        UPDATE tenants
        SET subdomain = CASE
          WHEN website ~* '^https?://(www\\.)?[^./]+\\.apoteku\\.id([:/?#]|$)'
            THEN regexp_replace(lower(website), '^https?://(www\\.)?([^./]+)\\.apoteku\\.id.*$', '\\2')
          ELSE NULLIF(regexp_replace(lower(code), '[^a-z0-9-]', '', 'g'), '')
        END
        WHERE subdomain IS NULL;

        CREATE UNIQUE INDEX IF NOT EXISTS uq_tenants_subdomain_lower
          ON tenants (lower(subdomain))
          WHERE subdomain IS NOT NULL;
      `);
    }
  },
  {
    id: "20261219_01_platform_console_tables",
    description:
      "Create subscription_plans, tenant_subscriptions, billing_invoices, platform_settings, and platform_audit_logs with default seed",
    up: async () => {
      await queryClient.unsafe(`
        CREATE TABLE IF NOT EXISTS subscription_plans (
          id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
          code varchar(50) NOT NULL UNIQUE,
          name varchar(120) NOT NULL,
          billing_cycle varchar(30) NOT NULL,
          price numeric(14, 2) NOT NULL DEFAULT 0.00,
          max_branches integer NOT NULL DEFAULT 1,
          trial_days integer NOT NULL DEFAULT 0,
          is_active boolean NOT NULL DEFAULT true,
          created_at timestamptz NOT NULL DEFAULT now()
        );

        CREATE TABLE IF NOT EXISTS tenant_subscriptions (
          id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
          tenant_id uuid NOT NULL UNIQUE REFERENCES tenants(id) ON DELETE CASCADE,
          plan_id uuid NOT NULL REFERENCES subscription_plans(id),
          status varchar(40) NOT NULL DEFAULT 'ACTIVE',
          payment_gateway varchar(40) NOT NULL DEFAULT 'MANUAL_QRIS',
          max_branches integer NOT NULL DEFAULT 1,
          current_period_start timestamptz NOT NULL DEFAULT now(),
          current_period_end timestamptz,
          auto_renew boolean NOT NULL DEFAULT true,
          created_at timestamptz NOT NULL DEFAULT now(),
          updated_at timestamptz NOT NULL DEFAULT now()
        );
        CREATE INDEX IF NOT EXISTS idx_tenant_sub_status ON tenant_subscriptions (status);

        CREATE TABLE IF NOT EXISTS billing_invoices (
          id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
          tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
          subscription_id uuid REFERENCES tenant_subscriptions(id) ON DELETE SET NULL,
          invoice_no varchar(80) NOT NULL UNIQUE,
          amount numeric(14, 2) NOT NULL DEFAULT 0.00,
          status varchar(40) NOT NULL DEFAULT 'UNPAID',
          payment_method varchar(50) NOT NULL DEFAULT 'QRIS',
          gateway_ref varchar(120),
          paid_at timestamptz,
          verified_by uuid REFERENCES users(id) ON DELETE SET NULL,
          notes text,
          created_at timestamptz NOT NULL DEFAULT now()
        );
        CREATE INDEX IF NOT EXISTS idx_billing_inv_tenant ON billing_invoices (tenant_id);
        CREATE INDEX IF NOT EXISTS idx_billing_inv_status ON billing_invoices (status);

        CREATE TABLE IF NOT EXISTS platform_settings (
          id varchar(30) PRIMARY KEY DEFAULT 'global',
          maintenance_mode boolean NOT NULL DEFAULT false,
          maintenance_message text NOT NULL DEFAULT 'Sistem sedang dalam pemeliharaan terjadwal. Silakan coba beberapa saat lagi.',
          maintenance_scheduled_at timestamptz,
          updated_by uuid REFERENCES users(id) ON DELETE SET NULL,
          updated_at timestamptz NOT NULL DEFAULT now()
        );

        CREATE TABLE IF NOT EXISTS platform_audit_logs (
          id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
          actor_user_id uuid REFERENCES users(id) ON DELETE SET NULL,
          actor_role varchar(50) NOT NULL,
          action varchar(60) NOT NULL,
          target_tenant_id uuid REFERENCES tenants(id) ON DELETE SET NULL,
          metadata jsonb DEFAULT '{}'::jsonb,
          created_at timestamptz NOT NULL DEFAULT now()
        );
        CREATE INDEX IF NOT EXISTS idx_platform_audit_action ON platform_audit_logs (action);
        CREATE INDEX IF NOT EXISTS idx_platform_audit_created ON platform_audit_logs (created_at);

        INSERT INTO subscription_plans (code, name, billing_cycle, price, max_branches, trial_days, is_active)
        VALUES
          ('FOUNDING_LIFETIME', 'Founding (Lifetime)', 'LIFETIME', 0.00, 10, 0, true),
          ('BASIC_MONTHLY', 'Basic Monthly', 'MONTHLY', 299000.00, 1, 0, true),
          ('PREMIUM_ANNUAL', 'Premium Annual', 'ANNUAL', 5988000.00, 5, 0, true),
          ('TRIAL_7D', 'Trial (7 Hari)', 'TRIAL', 0.00, 1, 7, true)
        ON CONFLICT (code) DO NOTHING;

        INSERT INTO platform_settings (id, maintenance_mode, maintenance_message)
        VALUES ('global', false, 'Sistem sedang dalam pemeliharaan terjadwal. Silakan coba beberapa saat lagi.')
        ON CONFLICT (id) DO NOTHING;

        INSERT INTO tenant_subscriptions (tenant_id, plan_id, status, payment_gateway, max_branches)
        SELECT
          t.id,
          sp.id,
          CASE WHEN t.is_active THEN 'ACTIVE' ELSE 'SUSPENDED' END,
          'MANUAL_QRIS',
          GREATEST(1, COALESCE((SELECT count(*)::int FROM branches b WHERE b.tenant_id = t.id), 1))
        FROM tenants t
        CROSS JOIN LATERAL (
          SELECT id FROM subscription_plans WHERE code = 'BASIC_MONTHLY' LIMIT 1
        ) sp
        WHERE NOT EXISTS (
          SELECT 1 FROM tenant_subscriptions ts WHERE ts.tenant_id = t.id
        );
      `);
    }
  },
  {
    id: "20261219_02_superadmin_nullable_tenant",
    description: "Allow NULL tenant_id on users for root-domain platform SUPERADMIN accounts",
    up: async () => {
      await queryClient.unsafe(`
        ALTER TABLE users ALTER COLUMN tenant_id DROP NOT NULL;
      `);
    }
  },
  {
    id: "20261219_03_platform_qris_billing_config",
    description: "Add dynamic QRIS static payload and auto-billing config to platform_settings",
    up: async () => {
      await queryClient.unsafe(`
        ALTER TABLE platform_settings
          ADD COLUMN IF NOT EXISTS qris_static_payload text,
          ADD COLUMN IF NOT EXISTS qris_merchant_name varchar(120) DEFAULT 'APOTEKU INDONESIA',
          ADD COLUMN IF NOT EXISTS billing_auto_generate_days_before integer NOT NULL DEFAULT 7;
      `);
    }
  },
  {
    id: "20261219_04_multi_tenant_constraints",
    description:
      "Add global unique lower(email) on users, per-tenant unique return numbers, and tenant query performance indexes",
    up: async () => {
      await queryClient.unsafe(`
        UPDATE users
        SET email = NULL
        WHERE email IS NOT NULL AND btrim(email) = '';

        CREATE UNIQUE INDEX IF NOT EXISTS uq_users_email_lower
          ON users (lower(email))
          WHERE email IS NOT NULL;

        CREATE INDEX IF NOT EXISTS idx_user_tenant
          ON users (tenant_id);

        CREATE UNIQUE INDEX IF NOT EXISTS uq_customer_return_tenant_no
          ON customer_returns (tenant_id, return_number);

        CREATE UNIQUE INDEX IF NOT EXISTS uq_supplier_return_tenant_no
          ON supplier_returns (tenant_id, return_number);

        CREATE INDEX IF NOT EXISTS idx_sales_trx_tenant_created
          ON sales_transactions (tenant_id, created_at);

        CREATE INDEX IF NOT EXISTS idx_purchase_inv_tenant_date
          ON purchase_invoices (tenant_id, invoice_date);

        CREATE INDEX IF NOT EXISTS idx_cashier_shift_tenant_branch
          ON cashier_shifts (tenant_id, branch_id, start_time);
      `);
    }
  },
  {
    id: "20261221_01_three_tier_plans_and_discounts",
    description:
      "Add 3-tier plans (Starter, Growth, Pro per-branch) with user sub-account quotas and tenant subscription discount/voucher columns",
    up: async () => {
      await queryClient.unsafe(`
        ALTER TABLE subscription_plans
          ADD COLUMN IF NOT EXISTS pricing_model varchar(30) NOT NULL DEFAULT 'FLAT',
          ADD COLUMN IF NOT EXISTS max_users integer NOT NULL DEFAULT 3,
          ADD COLUMN IF NOT EXISTS user_quota_per_branch integer NOT NULL DEFAULT 0;

        ALTER TABLE tenant_subscriptions
          ADD COLUMN IF NOT EXISTS max_users integer NOT NULL DEFAULT 3,
          ADD COLUMN IF NOT EXISTS user_quota_per_branch integer NOT NULL DEFAULT 0,
          ADD COLUMN IF NOT EXISTS discount_type varchar(20) NOT NULL DEFAULT 'NONE',
          ADD COLUMN IF NOT EXISTS discount_value numeric(14, 2) NOT NULL DEFAULT 0.00,
          ADD COLUMN IF NOT EXISTS voucher_code varchar(60),
          ADD COLUMN IF NOT EXISTS discount_notes text;

        ALTER TABLE billing_invoices
          ADD COLUMN IF NOT EXISTS base_amount numeric(14, 2) NOT NULL DEFAULT 0.00,
          ADD COLUMN IF NOT EXISTS discount_amount numeric(14, 2) NOT NULL DEFAULT 0.00,
          ADD COLUMN IF NOT EXISTS voucher_code varchar(60);

        UPDATE billing_invoices
        SET base_amount = amount
        WHERE base_amount = 0 AND amount > 0;

        INSERT INTO subscription_plans (
          code, name, billing_cycle, pricing_model, price, max_branches, max_users, user_quota_per_branch, trial_days, is_active
        )
        VALUES
          ('STARTER_MONTHLY', 'Starter', 'MONTHLY', 'FLAT', 250000.00, 1, 3, 0, 0, true),
          ('STARTER_ANNUAL', 'Starter', 'ANNUAL', 'FLAT', 2500000.00, 1, 3, 0, 0, true),
          ('GROWTH_MONTHLY', 'Growth', 'MONTHLY', 'FLAT', 850000.00, 5, 15, 0, 0, true),
          ('GROWTH_ANNUAL', 'Growth', 'ANNUAL', 'FLAT', 8500000.00, 5, 15, 0, 0, true),
          ('PRO_MONTHLY', 'Pro (Per Cabang)', 'MONTHLY', 'PER_BRANCH', 150000.00, 0, 0, 3, 0, true),
          ('PRO_ANNUAL', 'Pro (Per Cabang)', 'ANNUAL', 'PER_BRANCH', 1500000.00, 0, 0, 3, 0, true)
        ON CONFLICT (code) DO UPDATE SET
          name = EXCLUDED.name,
          billing_cycle = EXCLUDED.billing_cycle,
          pricing_model = EXCLUDED.pricing_model,
          price = EXCLUDED.price,
          max_branches = EXCLUDED.max_branches,
          max_users = EXCLUDED.max_users,
          user_quota_per_branch = EXCLUDED.user_quota_per_branch,
          trial_days = EXCLUDED.trial_days,
          is_active = true;

        -- Migrasikan langganan tenant lama ke 3 tier baru sambil mempertahankan kapasitas aktual cabang & user aktif
        UPDATE tenant_subscriptions ts
        SET
          plan_id = target_sp.id,
          max_branches = GREATEST(
            ts.max_branches,
            target_sp.max_branches,
            COALESCE((SELECT count(*)::int FROM branches b WHERE b.tenant_id = ts.tenant_id), 1)
          ),
          max_users = GREATEST(
            ts.max_users,
            target_sp.max_users,
            COALESCE((SELECT count(*)::int FROM users u WHERE u.tenant_id = ts.tenant_id AND u.is_active = true), 3)
          ),
          user_quota_per_branch = GREATEST(ts.user_quota_per_branch, target_sp.user_quota_per_branch),
          updated_at = now()
        FROM subscription_plans old_sp
        JOIN subscription_plans target_sp ON target_sp.code = CASE old_sp.code
          WHEN 'BASIC_MONTHLY' THEN 'STARTER_MONTHLY'
          WHEN 'TRIAL_7D' THEN 'STARTER_MONTHLY'
          WHEN 'PREMIUM_ANNUAL' THEN 'GROWTH_ANNUAL'
          WHEN 'FOUNDING_LIFETIME' THEN 'PRO_ANNUAL'
          ELSE NULL
        END
        WHERE ts.plan_id = old_sp.id
          AND old_sp.code IN ('BASIC_MONTHLY', 'TRIAL_7D', 'PREMIUM_ANNUAL', 'FOUNDING_LIFETIME');

        -- Nonaktifkan 4 kode paket legacy
        UPDATE subscription_plans
        SET is_active = false
        WHERE code IN ('FOUNDING_LIFETIME', 'BASIC_MONTHLY', 'PREMIUM_ANNUAL', 'TRIAL_7D');
      `);
    }
  },
  {
    id: "20261221_02_trial_3d_plan",
    description: "Seed paket Uji Coba Gratis 3 Hari (TRIAL_3D) aktif untuk onboarding tenant baru",
    up: async () => {
      await queryClient.unsafe(`
        INSERT INTO subscription_plans (
          code, name, billing_cycle, pricing_model, price, max_branches, max_users, user_quota_per_branch, trial_days, is_active
        )
        VALUES
          ('TRIAL_3D', 'Uji Coba Gratis (3 Hari)', 'TRIAL', 'FLAT', 0.00, 1, 3, 0, 3, true)
        ON CONFLICT (code) DO UPDATE SET
          name = EXCLUDED.name,
          billing_cycle = EXCLUDED.billing_cycle,
          pricing_model = EXCLUDED.pricing_model,
          price = EXCLUDED.price,
          max_branches = EXCLUDED.max_branches,
          max_users = EXCLUDED.max_users,
          user_quota_per_branch = EXCLUDED.user_quota_per_branch,
          trial_days = EXCLUDED.trial_days,
          is_active = true;
      `);
    }
  },
  {
    id: "20261222_01_billing_qris_gateway_columns",
    description: "Tambah kolom QRIS payment gateway (Midtrans/EMVCo) pada tabel billing_invoices",
    up: async () => {
      await queryClient.unsafe(`
        ALTER TABLE billing_invoices
          ADD COLUMN IF NOT EXISTS gateway_provider varchar(40),
          ADD COLUMN IF NOT EXISTS gateway_transaction_id varchar(120),
          ADD COLUMN IF NOT EXISTS qr_string text,
          ADD COLUMN IF NOT EXISTS qr_url text,
          ADD COLUMN IF NOT EXISTS qr_expires_at timestamptz;
      `);
    }
  },
  {
    id: "20261222_02_multi_channel_billing_payments",
    description: "Tambah kolom multi-channel payment (VA, E-Wallet, Manual) pada billing_invoices dan platform_settings",
    up: async () => {
      await queryClient.unsafe(`
        ALTER TABLE billing_invoices
          ADD COLUMN IF NOT EXISTS payment_channel varchar(40),
          ADD COLUMN IF NOT EXISTS payment_instructions jsonb;

        ALTER TABLE platform_settings
          ADD COLUMN IF NOT EXISTS enabled_payment_channels jsonb,
          ADD COLUMN IF NOT EXISTS manual_bank_accounts jsonb;

        UPDATE billing_invoices
        SET payment_channel = COALESCE(payment_channel, NULLIF(payment_method, ''), 'QRIS')
        WHERE payment_channel IS NULL;
      `);
    }
  },
  {
    id: "20261224_01_subscription_transitions",
    description: "Tambah kolom scheduled_plan_id/scheduled_at pada tenant_subscriptions dan proration_credit pada billing_invoices",
    up: async () => {
      await queryClient.unsafe(`
        ALTER TABLE tenant_subscriptions
          ADD COLUMN IF NOT EXISTS scheduled_plan_id uuid REFERENCES subscription_plans(id) ON DELETE SET NULL,
          ADD COLUMN IF NOT EXISTS scheduled_at timestamptz;

        ALTER TABLE billing_invoices
          ADD COLUMN IF NOT EXISTS proration_credit numeric(14, 2) NOT NULL DEFAULT 0.00;
      `);
    }
  },
  {
    id: "20261225_01_platform_general_config",
    description: "Tambah kolom konfigurasi umum platform SaaS pada tabel platform_settings",
    up: async () => {
      await queryClient.unsafe(`
        ALTER TABLE platform_settings
          ADD COLUMN IF NOT EXISTS platform_name varchar(120) NOT NULL DEFAULT 'Apoteku.id',
          ADD COLUMN IF NOT EXISTS base_domain varchar(120) NOT NULL DEFAULT 'apoteku.id',
          ADD COLUMN IF NOT EXISTS support_email varchar(160) DEFAULT 'support@apoteku.id',
          ADD COLUMN IF NOT EXISTS support_whatsapp varchar(30) DEFAULT '',
          ADD COLUMN IF NOT EXISTS default_trial_days integer NOT NULL DEFAULT 3,
          ADD COLUMN IF NOT EXISTS allow_public_registration boolean NOT NULL DEFAULT true,
          ADD COLUMN IF NOT EXISTS impersonation_max_minutes integer NOT NULL DEFAULT 60;
      `);
    }
  },
  {
    id: "20261225_02_rbac_role_overrides",
    description: "Tambah kolom rbac_role_overrides (JSONB) pada platform_settings untuk kustomisasi matriks RBAC",
    up: async () => {
      await queryClient.unsafe(`
        ALTER TABLE platform_settings
          ADD COLUMN IF NOT EXISTS rbac_role_overrides jsonb;
      `);
    }
  },
  {
    id: "20261230_01_subscription_rules_vouchers_manual_pay",
    description:
      "Add min_branches, tenant discount duration/cycles, manual payment proof columns, and billing_vouchers table",
    up: async () => {
      await queryClient.unsafe(`
        ALTER TABLE subscription_plans
          ADD COLUMN IF NOT EXISTS min_branches integer NOT NULL DEFAULT 1;

        ALTER TABLE tenant_subscriptions
          ADD COLUMN IF NOT EXISTS discount_duration varchar(30) NOT NULL DEFAULT 'FIRST_MONTH',
          ADD COLUMN IF NOT EXISTS discount_remaining_cycles integer NOT NULL DEFAULT 0;

        ALTER TABLE billing_invoices
          ADD COLUMN IF NOT EXISTS payer_name varchar(120),
          ADD COLUMN IF NOT EXISTS payment_ref varchar(120),
          ADD COLUMN IF NOT EXISTS proof_image_url text,
          ADD COLUMN IF NOT EXISTS due_date timestamptz;

        CREATE TABLE IF NOT EXISTS billing_vouchers (
          id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
          code varchar(50) NOT NULL UNIQUE,
          description text,
          discount_type varchar(20) NOT NULL DEFAULT 'PERCENT',
          discount_value numeric(14, 2) NOT NULL DEFAULT 0.00,
          duration varchar(30) NOT NULL DEFAULT 'FIRST_MONTH',
          max_uses integer NOT NULL DEFAULT 0,
          used_count integer NOT NULL DEFAULT 0,
          expires_at timestamptz,
          is_active boolean NOT NULL DEFAULT true,
          created_at timestamptz NOT NULL DEFAULT now()
        );
      `);
    }
  },
  {
    id: "20270101_01_user_branches_multi_outlet",
    description:
      "Tambah tabel relasi user_branches untuk penugasan multi-cabang spesifik per karyawan",
    up: async () => {
      await queryClient.unsafe(`
        CREATE TABLE IF NOT EXISTS user_branches (
          id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
          tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
          user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          branch_id uuid NOT NULL REFERENCES branches(id) ON DELETE CASCADE,
          is_default boolean NOT NULL DEFAULT false,
          created_at timestamptz NOT NULL DEFAULT now()
        );

        CREATE UNIQUE INDEX IF NOT EXISTS uq_user_branch
          ON user_branches (user_id, branch_id);

        CREATE INDEX IF NOT EXISTS idx_user_branches_user
          ON user_branches (user_id);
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
