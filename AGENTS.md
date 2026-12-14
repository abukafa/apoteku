---
description: Core engineering SOP, End-to-End delivery standards, RBAC & Branch rules, pragmatic modularity guidelines, logic centralization, and mandatory reporting format for the Apoteku monorepo.
---

# Apoteku Engineering SOP & Workspace Rules

Monorepo stack: **Bun + Turborepo + SvelteKit 5 (Runes) + Elysia.js + Drizzle ORM (PostgreSQL)**.
Packages: `packages/core` (shared domain logic & RBAC), `packages/db` (schema & migrations), `apps/backend` (Elysia REST API), `apps/web` (SvelteKit UI).

---

## 1. End-to-End Delivery Rule (Wajib Utuh)

Setiap fitur atau perbaikan **HARUS** ditelusuri dan disinkronkan utuh dari hulu ke hilir — jangan berhenti di satu lapisan:
1. **Database Schema & Migration:** `packages/db/src/schema/*` → wajib tambah entry idempotent di `packages/db/src/scripts/run-migrations.ts` bila ada perubahan tabel/kolom.
2. **Core Logic & RBAC:** `packages/core/src/rbac/` (`permissions.ts`, `matrix.ts`, `api-rules.ts`, `route-rules.ts`, `engine.ts`) & rumus/formatter di `packages/core/src/`.
3. **Backend API:** `apps/backend/src/modules/*` + verifikasi tidak terblokir atau bocor oleh `apps/backend/src/middleware/rbac.guard.ts`.
4. **Frontend API Client:** `apps/web/src/lib/services/api.ts` (dan `mock-api.ts` bila modul memakai cache katalog).
5. **State & UI:** Store global (`$lib/stores/*`) → `*Controller.svelte.ts` → Komponen UI reusable (`$lib/components/ui/*`).
6. **Verification:** Jalankan `bun run audit:health <path>`, `bun test`, dan `bun x turbo run check`.

---

## 2. Impact Analysis Sebelum Mengubah Kode

Sebelum memodifikasi schema DB, endpoint API, RBAC, store global, atau komponen bersama:
- Wajib `git grep` seluruh pemanggil (*callers/consumers*) lintas `packages/`, `apps/backend/`, dan `apps/web/`.
- Untuk perubahan besar/lintas-modul, delegasikan analisa awal ke subagent `impact-rbac-auditor`.
- Pastikan fitur lain yang bergantung pada tabel/endpoint/store yang sama tidak mengalami regresi (misal: header cetak struk/laporan/SP/surat jalan, stok minus rekonsiliasi, shift kasir, transfer cabang).

---

## 3. Aturan Ketat RBAC & Global Branch Context

- **RBAC Single Source of Truth:** Semua aturan izin berada di `packages/core/src/rbac/`.
  - Setiap endpoint baru/berubah di `apps/backend` **wajib** diperiksa terhadap `api-rules.ts` (gunakan `exact: true` bila path parent & subpath punya izin berbeda).
  - Izin explicit-grant (seperti `inventory:adjust`) **tidak pernah** otomatis diberikan ke role mana pun termasuk `OWNER` dan `SUPERADMIN` — hanya aktif via ceklis `customPermissions` di Pengaturan Pengguna.
  - UI aksi sensitif wajib fail-closed (`canX = false` sebagai default prop) dan dicocokkan dengan `authStore.can(...)`.
- **Global Branch Context:**
  - Gunakan `authStore.getInitialBranchId()`, `authStore.resolveBranchSelection()`, dan `authStore.setPreferredBranch()` — jangan buat logika fallback cabang manual sendiri-sendiri.
  - Staf cabang tunggal (`!authStore.canSelectBranch`) **harus selalu dikunci** ke `assignedBranchId`.
  - Halaman operasional `/pos` dan `/stok/opname` **tidak** menampilkan dropdown switcher cabang (otomatis mengikuti cabang tersimpan di `localStorage` atau `?branch_id=` dari QR Opname).

---

## 4. Pedoman Modularitas (~500 Baris, Fleksibel untuk Basecode), DRY & Sentralisasi Logic

- **Pedoman Lunak 500 Baris per File (Bukan Aturan Kaku):**
  - **File baru:** Diusahakan ≤ 500 baris (pecah hanya jika terdapat bagian independen seperti modal/tab/helper murni).
  - **Basecode & File Lama >500 baris:** Diizinkan tetap melebihi 500 baris untuk hal tertentu yang memang kohesif/kompleks (misal: `*Controller.svelte.ts` dengan banyak state saling terhubung, `<modul>.service.ts` dengan transaksi DB atomik lintas tabel, atau file schema/konfigurasi terpadu). Jangan melakukan *over-fragmentation* (memecah paksa) jika justru membuat alur kode sulit dibaca.
  - **Rekomendasi Refaktoring Pasca-Update:** Saat melakukan update/penambahan kode pada file >500 baris, selesaikan tugas utamanya terlebih dahulu lalu sertakan **rekomendasi refaktoring** singkat di laporan akhir (bagian mana yang layak diekstrak bila dirasa mulai padat; abaikan jika memang lebih baik tetap utuh).
- **Anti Duplikasi (DRY):** Jika logic atau markup yang sama muncul di ≥ 2 tempat, segera ekstraksi ke tempat sentral sesuai peta di bawah (tanpa menunggu diminta):
  - **Rumus bisnis, perhitungan harga/FEFO/stok/pajak, format mata uang/tanggal, generator nomor dokumen, validator, & RBAC** → `packages/core/src/` (dengan unit test di `packages/core/src/__tests__/`).
  - **Koneksi HTTP API & helper global frontend** → `apps/web/src/lib/services/` & `apps/web/src/lib/stores/`.
  - **Komponen UI lintas halaman** → `apps/web/src/lib/components/ui/`.
  - **State & aksi kompleks per halaman** → `<fitur>Controller.svelte.ts`, `utils.ts`, `types.ts`, `tabs/`, `modals/`, `components/`.
  - **Logic transaksi database & bisnis backend** → `<modul>.service.ts` (pisahkan dari `<modul>.routes.ts` yang hanya menangani validasi input & routing).

---

## 5. Verifikasi & QA Menyeluruh

Sebelum menyatakan tugas selesai:
- Jalankan `bun test` (tambahkan unit test baru untuk setiap rumus/RBAC/helper baru — wajib mencakup **kasus positif + kasus negatif** seperti role ditolak, stok 0, input kosong).
- Jalankan `bun x turbo run check` (0 error, 0 warning).
- Jalankan `bun run audit:health` pada direktori yang disentuh.
- Untuk fitur kompleks atau lintas-lapisan, gunakan subagent `qa-e2e-verifier`.

---

## 6. Format Laporan Akhir Wajib (Untuk Setiap Fitur / Perubahan Signifikan)

Setiap kali menyelesaikan implementasi fitur atau perubahan arsitektur, sertakan bagian ringkas berikut di jawaban akhir:
1. **Alur Data (End-to-End):** Ringkasan alur `UI → API → RBAC → Service/DB → Response → UI`.
2. **Perubahan Database & Migrasi:** Daftar tabel/kolom yang ditambah/diubah/dihapus + ID migrasi di `run-migrations.ts` (atau tulis *"Tidak ada perubahan skema DB"*).
3. **Dampak ke Fitur Lain:** Fitur terkait yang sudah diperiksa & dipastikan aman/disesuaikan.
4. **Hasil Verifikasi:** Output `bun test`, `turbo run check`, dan `audit:health`.
5. **Rekomendasi Refaktoring (Kondisional — Bila Menyentuh/Menambah Kode di File >500 Baris):** Sebutkan kandidat modul/helper yang layak diekstrak pasca-update, atau nyatakan eksplisit bila file masih kohesif dan wajar dipertahankan utuh.

---

## 7. Delegasi Subagent Spesialis (Plugin `apoteku-engineering`)

- `impact-rbac-auditor`: Analisa dampak lintas fitur, audit RBAC (`api-rules.ts`, `matrix.ts`, `rbac.guard.ts`), dan isolasi cabang.
- `code-efficiency-auditor`: Sisir direktori/fitur untuk evaluasi modularitas (pedoman ~500 baris), duplikasi kode, sentralisasi helper, dan kepatuhan komponen reusable.
- `qa-e2e-verifier`: Verifikasi menyeluruh test positif/negatif, kontrak API↔Frontend, dan health check kode.
