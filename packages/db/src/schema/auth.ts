import {
  pgTable,
  uuid,
  varchar,
  text,
  boolean,
  timestamp,
  integer,
  numeric,
  uniqueIndex,
  index,
  jsonb
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";

export interface BankAccountItem {
  id?: string;
  bank: string;
  accountNumber: string;
  accountHolder: string;
  isDefault?: boolean;
  branch?: string;
}

// 1. TENANTS & CABANG
export const tenants = pgTable("tenants", {
  id: uuid("id").defaultRandom().primaryKey(),
  code: varchar("code", { length: 50 }).notNull().unique(),
  subdomain: varchar("subdomain", { length: 100 }).unique(),
  name: varchar("name", { length: 255 }).notNull(),
  legalName: varchar("legal_name", { length: 255 }),
  tagline: varchar("tagline", { length: 255 }),
  logoUrl: text("logo_url"),

  // Kontak & Lokasi Domisili
  address: text("address"),
  city: varchar("city", { length: 100 }),
  province: varchar("province", { length: 100 }),
  postalCode: varchar("postal_code", { length: 20 }),
  phone: varchar("phone", { length: 50 }),
  whatsapp: varchar("whatsapp", { length: 50 }),
  email: varchar("email", { length: 100 }),
  website: varchar("website", { length: 100 }),

  // Rekening Bank (Multi Akun JSONB)
  bankAccounts: jsonb("bank_accounts").$type<BankAccountItem[]>().default([]),

  taxPercent: numeric("tax_percent", { precision: 5, scale: 2 }).default("11.00").notNull(),
  defaultTuslah: numeric("default_tuslah", { precision: 12, scale: 2 }).default("1000.00").notNull(),
  defaultEmbalase: numeric("default_embalase", { precision: 12, scale: 2 }).default("500.00").notNull(),

  // Kebijakan Transaksi Kasir Saat Stok 0 / Stok Minus
  allowZeroStockNonSipnap: boolean("allow_zero_stock_non_sipnap").default(false).notNull(),
  allowZeroStockSipnap: boolean("allow_zero_stock_sipnap").default(false).notNull(),

  isActive: boolean("is_active").default(true).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull()
});

export const branches = pgTable(
  "branches",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    tenantId: uuid("tenant_id")
      .references(() => tenants.id, { onDelete: "cascade" })
      .notNull(),
    code: varchar("code", { length: 50 }).notNull(),
    name: varchar("name", { length: 255 }).notNull(),
    address: text("address"),
    phone: varchar("phone", { length: 50 }),
    // Legalitas Farmasi & SIPA Kemenkes / BPOM per Cabang
    pharmacistName: text("pharmacist_name").array().default([]).notNull(),
    sipaNumber: text("sipa_number").array().default([]).notNull(),
    sipaExpiry: varchar("sipa_expiry", { length: 50 }),
    siaNumber: varchar("sia_number", { length: 100 }),
    nib: varchar("nib", { length: 100 }),
    npwp: varchar("npwp", { length: 50 }),
    // Legalitas Percetakan & Tanda Tangan Digital per Cabang
    signatureUrl: text("signature_url"),
    stampUrl: text("stamp_url"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull()
  },
  (t) => [
    uniqueIndex("uq_branch_tenant_code").on(t.tenantId, t.code)
  ]
);

export const users = pgTable(
  "users",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    tenantId: uuid("tenant_id")
      .references(() => tenants.id, { onDelete: "cascade" }),
    branchId: uuid("branch_id")
      .references(() => branches.id, { onDelete: "set null" }),
    username: varchar("username", { length: 100 }).notNull(),
    fullName: varchar("full_name", { length: 255 }).notNull(),
    email: varchar("email", { length: 255 }),
    phone: varchar("phone", { length: 50 }),
    role: varchar("role", { length: 50 }).notNull(), // 'SUPERADMIN' | 'OWNER' | 'PHARMACIST' | 'CASHIER' | 'INVENTORY' | 'FINANCE'
    customPermissions: jsonb("custom_permissions").$type<string[]>(),
    pin: varchar("pin", { length: 20 }),
    passwordHash: text("password_hash"),
    avatarUrl: text("avatar_url"),
    isActive: boolean("is_active").default(true).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull()
  },
  (t) => [
    uniqueIndex("uq_user_tenant_username").on(t.tenantId, t.username),
    uniqueIndex("uq_users_email_lower").on(sql`lower(${t.email})`).where(sql`${t.email} IS NOT NULL`),
    index("idx_user_tenant").on(t.tenantId),
    index("idx_user_branch").on(t.branchId)
  ]
);

export const userBranches = pgTable(
  "user_branches",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    tenantId: uuid("tenant_id")
      .references(() => tenants.id, { onDelete: "cascade" })
      .notNull(),
    userId: uuid("user_id")
      .references(() => users.id, { onDelete: "cascade" })
      .notNull(),
    branchId: uuid("branch_id")
      .references(() => branches.id, { onDelete: "cascade" })
      .notNull(),
    isDefault: boolean("is_default").default(false).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull()
  },
  (t) => [
    uniqueIndex("uq_user_branch").on(t.userId, t.branchId),
    index("idx_user_branches_user").on(t.userId)
  ]
);

export const inventoryLocations = pgTable(
  "inventory_locations",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    tenantId: uuid("tenant_id")
      .references(() => tenants.id, { onDelete: "cascade" })
      .notNull(),
    branchId: uuid("branch_id")
      .references(() => branches.id, { onDelete: "cascade" })
      .notNull(),
    code: varchar("code", { length: 50 }).notNull(),
    name: varchar("name", { length: 255 }).notNull(),
    isDefault: boolean("is_default").default(false).notNull(),
    isActive: boolean("is_active").default(true).notNull()
  },
  (t) => [
    uniqueIndex("uq_location_branch_code").on(t.branchId, t.code)
  ]
);

export const legacyIdMap = pgTable(
  "legacy_id_map",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    tenantId: uuid("tenant_id")
      .references(() => tenants.id, { onDelete: "cascade" })
      .notNull(),
    sourceDatabase: varchar("source_database", { length: 255 }).notNull(),
    sourceTable: varchar("source_table", { length: 100 }).notNull(),
    legacyKey: varchar("legacy_key", { length: 255 }).notNull(),
    entityType: varchar("entity_type", { length: 100 }).notNull(),
    entityId: uuid("entity_id").notNull()
  },
  (t) => [
    uniqueIndex("uq_legacy_source_key").on(
      t.tenantId,
      t.sourceDatabase,
      t.sourceTable,
      t.legacyKey
    ),
    index("idx_legacy_entity").on(
      t.tenantId,
      t.entityType,
      t.entityId
    )
  ]
);

export const branchShifts = pgTable(
  "branch_shifts",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    tenantId: uuid("tenant_id")
      .references(() => tenants.id, { onDelete: "cascade" })
      .notNull(),
    branchId: uuid("branch_id")
      .references(() => branches.id, { onDelete: "cascade" })
      .notNull(),
    name: varchar("name", { length: 100 }).notNull(),
    startTime: varchar("start_time", { length: 10 }).notNull(),
    endTime: varchar("end_time", { length: 10 }).notNull(),
    sortOrder: integer("sort_order").default(1).notNull(),
    isActive: boolean("is_active").default(true).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull()
  },
  (t) => [
    uniqueIndex("uq_branch_shift_name").on(t.branchId, t.name),
    index("idx_branch_shift_branch_sort").on(t.branchId, t.sortOrder)
  ]
);

export const cashierShifts = pgTable(
  "cashier_shifts",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    tenantId: uuid("tenant_id")
      .references(() => tenants.id, { onDelete: "cascade" })
      .notNull(),
    branchId: uuid("branch_id")
      .references(() => branches.id, { onDelete: "cascade" })
      .notNull(),
    branchShiftId: uuid("branch_shift_id").references(() => branchShifts.id, { onDelete: "set null" }),
    shiftName: varchar("shift_name", { length: 150 }),
    userId: uuid("user_id").notNull(),
    shiftNumber: integer("shift_number").notNull(),
    startTime: timestamp("start_time", { withTimezone: true }).defaultNow().notNull(),
    endTime: timestamp("end_time", { withTimezone: true }),
    initialCash: numeric("initial_cash", { precision: 24, scale: 8 }).notNull(),
    expectedCash: numeric("expected_cash", { precision: 24, scale: 8 }).default("0").notNull(),
    actualCash: numeric("actual_cash", { precision: 24, scale: 8 }).default("0").notNull(),
    cashDifference: numeric("cash_difference", { precision: 24, scale: 8 }).default("0").notNull(),
    totalNonCash: numeric("total_non_cash", { precision: 24, scale: 8 }).default("0").notNull(),
    totalSales: numeric("total_sales", { precision: 24, scale: 8 }).default("0").notNull(),
    notes: text("notes"),
    isOpen: boolean("is_open").default(true).notNull()
  },
  (t) => [
    index("idx_shift_branch_date").on(t.branchId, t.startTime)
  ]
);
