---
name: fitur-e2e
description: >-
  Standard Operating Procedure for building or modifying any feature end-to-end in Apoteku
  (Impact analysis -> DB & idempotent migration -> Backend & RBAC -> Reusable Frontend UI ->
  Thorough QA -> Mandatory Data Flow & DB Delta Report). Use when implementing a new feature
  or cross-layer enhancement.
---

# SOP Eksekusi Fitur End-to-End (`/fitur-e2e`)

Ikuti 5 tahap berikut secara berurutan tanpa melompati satu lapisan pun:

## Tahap 1 — Analisa Dampak & Kontrak (Sebelum Edit)
1. Panggil subagent **`impact-rbac-auditor`** (atau sisir langsung untuk perubahan kecil) untuk memetakan:
   - Semua file/fitur terdampak (`git grep` lintas `packages/`, `apps/backend/`, `apps/web/`).
   - Tabel/kolom DB yang terlibat & apakah butuh migrasi.
   - Aturan RBAC (`permissions.ts`, `matrix.ts`, `api-rules.ts`, `route-rules.ts`, `rbac.guard.ts`) dan isolasi cabang (`branchId`).
   - Komponen reusable di `apps/web/src/lib/components/ui/` & helper di `packages/core/src/` yang sudah ada agar **tidak ditulis ulang**.

## Tahap 2 — Database & Migrasi (Jika Ada Perubahan Skema)
1. Update schema Drizzle di `packages/db/src/schema/`.
2. Wajib tambahkan entry migrasi idempotent berurut (`YYYYMMDD_NN_nama`) di `packages/db/src/scripts/run-migrations.ts` (termasuk backfill data sebelum drop kolom).
3. Jalankan `bun run db:migrate:all` **2 kali** (uji apply + uji idempotensi `0 newly applied`).

## Tahap 3 — Core Logic, RBAC & Backend API
1. Taruh rumus domain murni, formatter, validator, & generator di `packages/core/src/`.
2. Update `packages/core/src/rbac/` (`api-rules.ts` dengan `exact: true` bila perlu, `matrix.ts`, `permissions.ts`).
3. Implementasikan service (`<modul>.service.ts` dengan `db.transaction` untuk multi-write) & route (`<modul>.routes.ts`, pedoman lunak ≤ 500 baris — diizinkan lebih bila kohesif).
4. Tambahkan unit test positif & negatif di `packages/core/src/__tests__/`.

## Tahap 4 — Frontend Client, Store & Reusable UI
1. Tambahkan/perbarui metode di `apps/web/src/lib/services/api.ts`.
2. Gunakan komponen wajib di `$lib/components/ui/` (`alertStore`, `DataTable`, `SortableTh`, `Select`, `SearchableSelect`, `Modal`, `PageHeader`, `Badge`, `MetricCard`). Dilarang `alert()`/`confirm()`/`prompt()` native.
3. Jaga file baru tetap ringkas (pedoman lunak ≤ 500 baris; ekstrak `*Controller.svelte.ts`, `tabs/`, `modals/`, `components/`, `utils.ts` bila independen, namun basecode kohesif diizinkan >500 baris tanpa pemecahan paksa).
4. Gunakan `authStore.getInitialBranchId` / `resolveBranchSelection` / `setPreferredBranch` untuk cabang, dan `authStore.can(...)` fail-closed untuk aksi sensitif.

## Tahap 5 — QA Menyeluruh & Laporan Wajib
1. Panggil subagent **`qa-e2e-verifier`** (atau jalankan `bun run audit:health`, `bun test`, `bun x turbo run check`).
2. Wajib tutup laporan akhir dengan 4 bagian baku:
   - **Alur Data End-to-End** (`UI → API → RBAC → Service/DB → UI`)
   - **Perubahan Database & Migrasi** (tabel/kolom + ID migrasi)
   - **Dampak ke Fitur Lain**
   - **Hasil Verifikasi**
   - **Rekomendasi Refaktoring (Kondisional — Bila Menambah/Mengubah File >500 Baris)**
