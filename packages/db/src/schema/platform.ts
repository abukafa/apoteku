import {
  pgTable,
  uuid,
  varchar,
  text,
  boolean,
  timestamp,
  integer,
  numeric,
  jsonb,
  index
} from "drizzle-orm/pg-core";
import { tenants, users } from "./auth.js";

// 1. SUBSCRIPTION PLANS (Paket Langganan SaaS Apoteku: Starter, Growth, Pro)
export const subscriptionPlans = pgTable("subscription_plans", {
  id: uuid("id").defaultRandom().primaryKey(),
  code: varchar("code", { length: 50 }).notNull().unique(), // STARTER_MONTHLY | STARTER_ANNUAL | GROWTH_MONTHLY | GROWTH_ANNUAL | PRO_MONTHLY | PRO_ANNUAL
  name: varchar("name", { length: 120 }).notNull(),
  billingCycle: varchar("billing_cycle", { length: 30 }).notNull(), // MONTHLY | ANNUAL | LIFETIME | TRIAL
  pricingModel: varchar("pricing_model", { length: 30 }).default("FLAT").notNull(), // FLAT | PER_BRANCH
  price: numeric("price", { precision: 14, scale: 2 }).default("0.00").notNull(),
  minBranches: integer("min_branches").default(1).notNull(),
  maxBranches: integer("max_branches").default(1).notNull(), // <= 0 berarti Unlimited cabang
  maxUsers: integer("max_users").default(3).notNull(), // <= 0 menggunakan userQuotaPerBranch atau unlimited
  userQuotaPerBranch: integer("user_quota_per_branch").default(0).notNull(), // > 0 (mis. Pro = 3 sub-akun per cabang)
  trialDays: integer("trial_days").default(0).notNull(),
  isActive: boolean("is_active").default(true).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull()
});

// 2. TENANT SUBSCRIPTIONS (Langganan Aktif per Tenant + Diskon / Voucher)
export const tenantSubscriptions = pgTable(
  "tenant_subscriptions",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    tenantId: uuid("tenant_id")
      .references(() => tenants.id, { onDelete: "cascade" })
      .notNull()
      .unique(),
    planId: uuid("plan_id")
      .references(() => subscriptionPlans.id)
      .notNull(),
    status: varchar("status", { length: 40 }).default("ACTIVE").notNull(), // ACTIVE | TRIAL | VERIFICATION_PENDING | PAST_DUE | SUSPENDED
    paymentGateway: varchar("payment_gateway", { length: 40 }).default("MANUAL_QRIS").notNull(), // MIDTRANS | XENDIT | MANUAL_QRIS
    maxBranches: integer("max_branches").default(1).notNull(), // <= 0 berarti Unlimited
    maxUsers: integer("max_users").default(3).notNull(),
    userQuotaPerBranch: integer("user_quota_per_branch").default(0).notNull(),
    discountType: varchar("discount_type", { length: 20 }).default("NONE").notNull(), // NONE | PERCENT | FIXED
    discountValue: numeric("discount_value", { precision: 14, scale: 2 }).default("0.00").notNull(),
    discountDuration: varchar("discount_duration", { length: 30 }).default("FIRST_MONTH").notNull(), // FIRST_MONTH | RECURRING | ONCE
    discountRemainingCycles: integer("discount_remaining_cycles").default(0).notNull(),
    voucherCode: varchar("voucher_code", { length: 60 }),
    discountNotes: text("discount_notes"),
    currentPeriodStart: timestamp("current_period_start", { withTimezone: true }).defaultNow().notNull(),
    currentPeriodEnd: timestamp("current_period_end", { withTimezone: true }),
    scheduledPlanId: uuid("scheduled_plan_id").references(() => subscriptionPlans.id, { onDelete: "set null" }),
    scheduledAt: timestamp("scheduled_at", { withTimezone: true }),
    autoRenew: boolean("auto_renew").default(true).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull()
  },
  (t) => [index("idx_tenant_sub_status").on(t.status)]
);

// 3. BILLING INVOICES (Tagihan & Verifikasi Pembayaran)
export const billingInvoices = pgTable(
  "billing_invoices",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    tenantId: uuid("tenant_id")
      .references(() => tenants.id, { onDelete: "cascade" })
      .notNull(),
    subscriptionId: uuid("subscription_id").references(() => tenantSubscriptions.id, {
      onDelete: "set null"
    }),
    invoiceNo: varchar("invoice_no", { length: 80 }).notNull().unique(),
    baseAmount: numeric("base_amount", { precision: 14, scale: 2 }).default("0.00").notNull(),
    discountAmount: numeric("discount_amount", { precision: 14, scale: 2 }).default("0.00").notNull(),
    prorationCredit: numeric("proration_credit", { precision: 14, scale: 2 }).default("0.00").notNull(),
    voucherCode: varchar("voucher_code", { length: 60 }),
    amount: numeric("amount", { precision: 14, scale: 2 }).default("0.00").notNull(),
    status: varchar("status", { length: 40 }).default("UNPAID").notNull(), // PAID | PENDING_VERIFICATION | UNPAID | EXPIRED
    paymentMethod: varchar("payment_method", { length: 50 }).default("QRIS").notNull(),
    paymentChannel: varchar("payment_channel", { length: 40 }),
    paymentInstructions: jsonb("payment_instructions").$type<Record<string, unknown>>(),
    gatewayRef: varchar("gateway_ref", { length: 120 }),
    gatewayProvider: varchar("gateway_provider", { length: 40 }),
    gatewayTransactionId: varchar("gateway_transaction_id", { length: 120 }),
    qrString: text("qr_string"),
    qrUrl: text("qr_url"),
    qrExpiresAt: timestamp("qr_expires_at", { withTimezone: true }),
    payerName: varchar("payer_name", { length: 120 }),
    paymentRef: varchar("payment_ref", { length: 120 }),
    proofImageUrl: text("proof_image_url"),
    dueDate: timestamp("due_date", { withTimezone: true }),
    paidAt: timestamp("paid_at", { withTimezone: true }),
    verifiedBy: uuid("verified_by").references(() => users.id, { onDelete: "set null" }),
    notes: text("notes"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull()
  },
  (t) => [
    index("idx_billing_inv_tenant").on(t.tenantId),
    index("idx_billing_inv_status").on(t.status)
  ]
);

// 4. PLATFORM SETTINGS (Singleton Pengaturan Global Console & Maintenance Mode)
export const platformSettings = pgTable("platform_settings", {
  id: varchar("id", { length: 30 }).primaryKey().default("global"),
  maintenanceMode: boolean("maintenance_mode").default(false).notNull(),
  maintenanceMessage: text("maintenance_message")
    .default("Sistem sedang dalam pemeliharaan terjadwal. Silakan coba beberapa saat lagi.")
    .notNull(),
  maintenanceScheduledAt: timestamp("maintenance_scheduled_at", { withTimezone: true }),
  qrisStaticPayload: text("qris_static_payload"),
  qrisMerchantName: varchar("qris_merchant_name", { length: 120 }).default("APOTEKU INDONESIA"),
  billingAutoGenerateDaysBefore: integer("billing_auto_generate_days_before").default(7).notNull(),
  enabledPaymentChannels: jsonb("enabled_payment_channels").$type<string[]>(),
  manualBankAccounts: jsonb("manual_bank_accounts").$type<
    Array<{ bankName: string; accountNumber: string; accountHolder: string; isActive?: boolean }>
  >(),
  platformName: varchar("platform_name", { length: 120 }).default("Apoteku.id").notNull(),
  baseDomain: varchar("base_domain", { length: 120 }).default("apoteku.id").notNull(),
  supportEmail: varchar("support_email", { length: 160 }).default("support@apoteku.id"),
  supportWhatsapp: varchar("support_whatsapp", { length: 30 }).default(""),
  defaultTrialDays: integer("default_trial_days").default(3).notNull(),
  allowPublicRegistration: boolean("allow_public_registration").default(true).notNull(),
  impersonationMaxMinutes: integer("impersonation_max_minutes").default(60).notNull(),
  rbacRoleOverrides: jsonb("rbac_role_overrides").$type<Record<string, string[]>>(),
  updatedBy: uuid("updated_by").references(() => users.id, { onDelete: "set null" }),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull()
});

// 5. PLATFORM AUDIT LOGS (Jejak Aktivitas Console & Support Impersonation)
export const platformAuditLogs = pgTable(
  "platform_audit_logs",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    actorUserId: uuid("actor_user_id").references(() => users.id, { onDelete: "set null" }),
    actorRole: varchar("actor_role", { length: 50 }).notNull(),
    action: varchar("action", { length: 60 }).notNull(), // IMPERSONATE_ENTER | TENANT_CREATE | TENANT_UPDATE | BILLING_VERIFY | MAINTENANCE_TOGGLE | BACKUP_TRIGGER | CACHE_CLEAR | DOCKER_CHECK
    targetTenantId: uuid("target_tenant_id").references(() => tenants.id, { onDelete: "set null" }),
    metadata: jsonb("metadata").$type<Record<string, unknown>>().default({}),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull()
  },
  (t) => [
    index("idx_platform_audit_action").on(t.action),
    index("idx_platform_audit_created").on(t.createdAt)
  ]
);

// 6. BILLING VOUCHERS (Kode Promo & Diskon Langganan)
export const billingVouchers = pgTable("billing_vouchers", {
  id: uuid("id").defaultRandom().primaryKey(),
  code: varchar("code", { length: 50 }).notNull().unique(),
  description: text("description"),
  discountType: varchar("discount_type", { length: 20 }).default("PERCENT").notNull(), // PERCENT | FIXED
  discountValue: numeric("discount_value", { precision: 14, scale: 2 }).default("0.00").notNull(),
  duration: varchar("duration", { length: 30 }).default("FIRST_MONTH").notNull(), // FIRST_MONTH | RECURRING | ONCE
  maxUses: integer("max_uses").default(0).notNull(), // 0 = Unlimited
  usedCount: integer("used_count").default(0).notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }),
  isActive: boolean("is_active").default(true).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull()
});
