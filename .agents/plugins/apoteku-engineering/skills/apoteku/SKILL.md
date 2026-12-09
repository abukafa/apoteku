---
name: apoteku
description: >-
  Interactive menu launcher for all Apoteku engineering agents and SOPs.
  Use when the user types /apoteku or wants to pick which specialized agent or workflow
  (end-to-end feature, RBAC/impact audit, code efficiency audit, QA E2E, DB migration, or docs) to run.
---

# Menu Pemilih Agent & SOP Apoteku

Saat skill ini dipicu tanpa instruksi spesifik yang jelas, **wajib gunakan tool `ask_question`** untuk menampilkan pilihan interaktif berikut kepada pengguna:

- **Pertanyaan:** `"Pilih agent atau prosedur SOP Apoteku yang ingin dijalankan:"`
- **Opsi:**
  1. `(Recommended) Fitur End-to-End (/fitur-e2e) — Bangun fitur utuh DB → API/RBAC → UI Reusable → QA + laporan alur data`
  2. `Audit Dampak & RBAC (/audit-rbac) — Panggil subagent impact-rbac-auditor untuk cek celah API, RBAC, & cabang`
  3. `Sisir Efisiensi & Refactor Kode (/audit-kode) — Panggil subagent code-efficiency-auditor (file >500 baris, DRY, UI reusable)`
  4. `QA & Verifikasi Menyeluruh (/qa-e2e) — Panggil subagent qa-e2e-verifier (test positif/negatif, kontrak API↔UI, typecheck)`
  5. `Migrasi Database & Sync (/migrasi-db) — Prosedur ubah skema Drizzle + migrasi idempotent run-migrations.ts`
  6. `Dokumentasi Programmer (/tulis-docs) — Buat/update dokumentasi 1-halaman yang ringkas & mudah dibaca`

Setelah pengguna memilih:
1. Baca `SKILL.md` yang sesuai di folder `.agents/plugins/apoteku-engineering/skills/<nama>/SKILL.md`.
2. Jika target fitur/direktori belum disebutkan, tanyakan singkat targetnya, lalu langsung jalankan prosedur & subagent terkait.
