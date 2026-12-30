---
name: migrasi-db
description: >-
  Standard procedure for safe PostgreSQL schema changes in Apoteku using Drizzle ORM,
  the idempotent migration runner (packages/db/src/scripts/run-migrations.ts), local verification,
  and VPS auto-migration via deploy/deploy.sh. Use whenever adding, modifying, or dropping tables/columns.
---

# SOP Migrasi Database & Sinkronisasi Server (`/migrasi-db`)

## Langkah Wajib

1. **Analisa Dampak Skema:**
   - Jalankan `git grep` untuk setiap kolom/tabel yang akan diubah atau dihapus di seluruh repo (`packages/`, `apps/backend/`, `apps/web/`).
2. **Update Definisi Schema Drizzle:**
   - Edit file di `packages/db/src/schema/<modul>.ts`.
3. **Tambahkan Migrasi Idempotent di `packages/db/src/scripts/run-migrations.ts`:**
   - Format ID berurut: `YYYYMMDD_NN_deskripsi_singkat` (misal `20261209_01_add_branch_notes`).
   - Wajib gunakan `ADD COLUMN IF NOT EXISTS`, `CREATE TABLE IF NOT EXISTS`, `DROP COLUMN IF EXISTS`.
   - Bila memindahkan atau menghapus kolom yang sudah berisi data produksi:
     - Langkah 1: Tambah kolom tujuan (`IF NOT EXISTS`).
     - Langkah 2: Cek eksistensi kolom lama via `information_schema.columns`, lalu lakukan `UPDATE` backfill data aman.
     - Langkah 3: Baru `DROP COLUMN IF EXISTS` kolom lama.
4. **Verifikasi Lokal (Wajib 2x Run):**
   ```powershell
   bun run db:migrate:all
   bun run db:migrate:all
   ```
   - Run 1: Migrasi baru terekam di `app_schema_migrations`.
   - Run 2: Harus melaporkan `0 newly applied` (idempotent 100%).
5. **Verifikasi Typecheck & Tests:**
   ```powershell
   bun test
   bun x turbo run check
   ```
6. **Deploy ke VPS:**
   - Saat push ke `develop`, `.github/workflows/deploy-vps.yml` + `deploy/deploy.sh` otomatis menjalankan `run-migrations.ts` setelah `postgres` healthy dan sebelum restart `backend`/`web`.
   - Sebelum migrasi destruktif (`DROP COLUMN` / `DROP TABLE`) di produksi, selalu buat backup `pg_dump` ke `/opt/apoteku/backups/` terlebih dahulu.
