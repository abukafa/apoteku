# Apoteku Architecture Map (2-Minute Programmer Guide)

Panduan cepat untuk memahami struktur monorepo, alur data end-to-end, RBAC, cabang aktif, komponen UI reusable, dan migrasi database.

---

## 1. Struktur Monorepo

| Paket / App | Path | Tanggung Jawab |
|---|---|---|
| **Core Domain & RBAC** | `packages/core/src/` | Rumus bisnis (POS, FEFO, harga, margin, SIPNAP, Pareto), formatter, generator nomor dokumen, validator, dan **RBAC Single Source of Truth** (`rbac/`). |
| **Database & Migrations** | `packages/db/src/` | Drizzle ORM PostgreSQL schema (`schema/*.ts`), client (`client.ts`), IndexedDB offline POS (`client-indexeddb`), dan **Idempotent Migration Runner** (`scripts/run-migrations.ts`). |
| **Backend REST API** | `apps/backend/src/` | Server Bun + Elysia.js (port `3001`), global RBAC middleware (`middleware/rbac.guard.ts`), modul REST API (`modules/`), static media uploads (`alwaysStatic: false`). |
| **Frontend Web App** | `apps/web/src/` | SvelteKit 5 (Runes, port `3000`/`5173`), API client (`lib/services/api.ts`), stores (`lib/stores/`), reusable UI (`lib/components/ui/`), halaman fitur (`routes/`). |

---

## 2. Alur Data End-to-End

```mermaid
flowchart LR
  UI["Svelte 5 Route & Controller"] --> API["lib/services/api.ts<br/>(Headers: role, userId, branchId)"]
  API --> CADDY["Caddy Reverse Proxy<br/>(/api/*, /uploads/*)"]
  CADDY --> GUARD["rbac.guard.ts<br/>(Cek DB custom_permissions + api-rules.ts)"]
  GUARD --> ROUTE["modules/*/*.routes.ts"]
  ROUTE --> SVC["modules/*/*.service.ts<br/>(db.transaction)"]
  SVC --> PG[("PostgreSQL 16<br/>(Drizzle ORM)")]
```

---

## 3. Peta Modul Backend & Tabel Database

| Domain | Backend Module (`apps/backend/src/modules/`) | Schema DB (`packages/db/src/schema/`) |
|---|---|---|
| Auth, Tenant, Cabang, User | `auth/auth.routes.ts` | `auth.ts` (`tenants`, `branches`, `users`, `inventory_locations`) |
| Master Obat, ERP, Konsinyasi | `erp/erp.routes.ts`, `erp/consignment.service.ts` | `products.ts`, `procurement.ts` |
| Kasir POS & Shift | `pos/pos.{routes,service,schema}.ts`, `shift/shift.{routes,service}.ts` | `sales.ts` (`sales`, `sale_items`, `cashier_shifts`, `held_carts`) |
| Stok, Opname, Transfer, Rekonsiliasi Minus | `inventory/{opname,transfer,reconciliation}.routes.ts` | `inventory.ts` (`branch_stocks`, `branch_batch_stocks`, `stock_ledger`, `stock_adjustments`, `stock_transfers`) |
| Resep & Pelayanan Klinis | `prescription/prescription.{routes,service}.ts` | `clinical.ts` |
| Retur Pelanggan & PBF | `returns/returns.{routes,service}.ts` | `returns.ts` |
| Keuangan, Arus Kas & Hutang | `finance/finance.{routes,service}.ts` | `procurement.ts`, `sales.ts` |
| Laporan & SIPNAP | `reports/reports.routes.ts` | Agregasi lintas `sales`, `inventory`, `procurement`, `clinical` |
| Notifikasi & Media | `notifications/notification.{routes,service}.ts`, `media/media.routes.ts` | `notifications.ts` + disk `uploads/` |

---

## 4. Aturan Arsitektur Kritis (Wajib Tahu)

1. **Identitas & Legalitas per Cabang:**
   - `pharmacist_name` (`text[]`), `sipa_number` (`text[]`), `sipa_expiry`, `sia_number`, `nib`, `npwp`, `signature_url`, dan `stamp_url` tersimpan di tabel **`branches`** (bukan `tenants`).
   - Semua kop cetak (struk, laporan, SP, surat jalan, faktur B2B, retur) mengambil dari **branch aktif**, fallback ke `tenantStore` hanya untuk nama brand/logo global.
2. **RBAC & Izin Explicit-Grant:**
   - Single source of truth di `packages/core/src/rbac/` (`permissions.ts`, `matrix.ts`, `api-rules.ts`, `route-rules.ts`, `engine.ts`).
   - `inventory:adjust` (`requiresExplicitGrant: true`) **tidak diberikan otomatis ke role mana pun termasuk `OWNER` dan `SUPERADMIN`** — wajib dicentang di Custom Akses pada Pengaturan Pengguna.
   - `POST /inventory/opname` (`exact: true`) memerlukan `inventory:adjust`, sedangkan `POST /inventory/opname/:id/approve|reject|recount` memakai `inventory:opname`.
3. **Global Branch Context (`authStore`):**
   - Pilihan cabang `SUPERADMIN` / `OWNER` disimpan per akun di `localStorage` (`apoteku_preferred_branch_<userId>`) dan disinkronkan antar-tab via `BroadcastChannel`.
   - Memisahkan `preferredBranchId` (1 cabang operasional: `/pos`, `/stok`, `/stok/opname`) vs `preferredAnalyticsBranchId` (`"ALL"` atau 1 cabang untuk monitoring).
   - Staf cabang tunggal (`!canSelectBranch`) selalu terkunci ke `assignedBranchId`.
4. **Komponen UI Reusable (`apps/web/src/lib/components/ui/`):**
   - Wajib pakai: `alertStore` (`AlertHost`), `PageHeader`, `MetricCard`, `DataTable` + `SortableTh`, `Select`, `SearchableSelect`, `Badge`, `Modal` / `use:portal`, `ThermalReceiptSheet`.
5. **Migrasi Database & Deploy VPS:**
   - Semua perubahan skema wajib didaftarkan idempotent di `packages/db/src/scripts/run-migrations.ts` (tercatat di tabel `app_schema_migrations`).
   - Setiap push ke `develop` menjalankan `.github/workflows/deploy-vps.yml` → `deploy/deploy.sh` (build Docker → `run-migrations.ts` → restart services → healthcheck `/health`).

---

## 5. Perintah Harian Programmer

```bash
bun test                     # Jalankan seluruh unit test
bun x turbo run check        # Typecheck & svelte-check seluruh 4 paket
bun run db:migrate:all       # Jalankan migrasi DB idempotent di lokal
bun run audit:health         # Scan file >500 baris, native alert, & cakupan RBAC
```
