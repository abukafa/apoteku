---
description: Backend & Database rules for apps/backend and packages/db — Elysia route hygiene, RBAC synchronization, atomic Drizzle transactions, and idempotent DB migrations.
---

# Backend & Database Rules (`apps/backend` & `packages/db`)

## 1. Struktur Modul & Pedoman ~500 Baris

- Pisahkan routing/validasi dari logika bisnis:
  - `<modul>.routes.ts`: definisi endpoint Elysia, validasi schema `t.Object(...)`, dan pemanggilan service (pedoman lunak ≤ 500 baris; diizinkan lebih bila kohesif untuk satu domain route terpadu).
  - `<modul>.service.ts`: transaksi Drizzle, kalkulasi mutasi stok/kas, dan query database (**diizinkan >500 baris** untuk modul transaksi kompleks agar alur atomik tetap mudah ditelusuri; beri rekomendasi refaktoring helper pasca-update bila ada blok independen yang mulai gemuk).
  - Rumus domain murni (harga, diskon, FEFO, SIPNAP, nomor dokumen) **wajib** ditaruh di `packages/core/src/`, bukan di-copy di backend.
- Mutasi stok (`branch_stocks`, `branch_batch_stocks`, `stock_ledger`) dan mutasi kas/hutang/piutang **wajib** berjalan di dalam `await db.transaction(async (tx) => { ... })`.

---

## 2. Sinkronisasi RBAC Wajib (Anti 403 Tak Terduga & Anti Kebocoran Akses)

Setiap kali menambah, mengubah path, atau mengubah method endpoint di `apps/backend/src/modules/`:
1. Periksa `packages/core/src/rbac/api-rules.ts`:
   - Pastikan path prefix & HTTP method sudah terdaftar dengan permission yang tepat.
   - Jika path exact (misal `POST /inventory/opname`) memiliki izin berbeda dari subpath (`POST /inventory/opname/:id/approve`), wajib gunakan `exact: true`.
2. Periksa `packages/core/src/rbac/matrix.ts` dan `permissions.ts`:
   - Pastikan role yang memang berhak memiliki izin tersebut, dan izin high-risk `requiresExplicitGrant` (seperti `inventory:adjust`) **tidak** masuk ke matriks role mana pun.
3. Periksa `apps/backend/src/middleware/rbac.guard.ts`:
   - Ingat `rbac.guard.ts` membaca `custom_permissions` dari PostgreSQL sebagai Source of Truth. Jika mengubah `custom_permissions` user, wajib panggil `invalidateUserPermsCache(userId)`.
4. Tambahkan unit test positif & negatif di `packages/core/src/__tests__/rbac.test.ts`.

---

## 3. Perubahan Database & Migrasi Idempotent

- Setiap perubahan skema di `packages/db/src/schema/*.ts` **WAJIB** diikuti:
  1. Menambahkan 1 entry migrasi baru berurutan (`YYYYMMDD_NN_nama_singkat`) di `packages/db/src/scripts/run-migrations.ts`.
  2. Migrasi wajib **idempotent** (`ADD COLUMN IF NOT EXISTS`, `DROP COLUMN IF EXISTS`, backfill data aman sebelum drop kolom).
  3. Uji lokal dengan menjalankan `bun run db:migrate:all` **2 kali berturut-turut** (run ke-1 apply, run ke-2 `0 newly applied` / skip bersih).
- Jangan pernah menghapus kolom yang masih berisi data penting tanpa langkah `UPDATE` backfill di migrasi yang sama.

---

## 4. Media Upload & Static Serving

- Semua upload media harus melalui `UPLOADS_ROOT` (`apps/backend/src/modules/media/media.routes.ts`).
- `staticPlugin` di `apps/backend/src/index.ts` **wajib** mempertahankan `alwaysStatic: false` agar file yang di-upload di production Docker langsung dapat diakses (`HTTP 200`) tanpa restart container.

---

## 5. Invarian Akuntansi Stok Batch, Kartu Stok & Opname Delta

- **Invarian Tiga Arah:** `Running Balance stock_ledger === branch_stocks.total_qty_base === sum(branch_batch_stocks.qty_base) - branch_stocks.unbatched_qty_base`.
- **Dilarang Potong `unbatched` Diam-Diam (`POS_SALE`):** Bila backend menerima item penjualan tanpa `batchId`, sistem wajib mengalokasikan batch FEFO yang masih memiliki `qty_base > 0` terlebih dahulu; hanya sisa yang benar-benar tidak punya saldo batch fisik yang boleh masuk ke `unbatched_qty_base` + `DEFICIT_OVERSELL`.
- **Query Kartu Stok (`/inventory/ledger`):** Query kartu stok per produk wajib memfilter `product_id` atau mengambil mutasi **terbaru** (`ORDER BY created_at DESC LIMIT ...` baru dibalik kronologis untuk running balance) — jangan pernah memakai `ASC LIMIT 500` global cabang yang memotong mutasi terbaru.
- **Sinkronisasi Opname Delta:** Perhitungan `Stok Sistem Sekarang` & `Rekomendasi Saldo (Delta)` pada review SO Pending serta eksekusi `/opname/:id/approve` wajib menjaga `branch_stocks.total_qty_base` tetap selaras dengan `sum(branch_batch_stocks.qty_base) - unbatched_qty_base` termasuk jika ada mutasi `unbatched` pasca-hitung.
