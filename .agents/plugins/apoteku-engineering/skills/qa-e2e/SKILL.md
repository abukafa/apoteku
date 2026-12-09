---
name: qa-e2e
description: >-
  Runs comprehensive QA and End-to-End verification via the qa-e2e-verifier subagent,
  covering unit tests, monorepo typecheck, code health checks, API-to-frontend contract
  verification, negative RBAC cases, and edge cases.
---

# QA & Verifikasi Menyeluruh End-to-End (`/qa-e2e`)

1. Tentukan ruang lingkup verifikasi (perubahan `git diff` terkini, fitur tertentu, atau seluruh monorepo).
2. Panggil subagent **`qa-e2e-verifier`** via `invoke_subagent`:
   - `TypeName`: `"qa-e2e-verifier"`
   - `Role`: `"QA E2E Verifier"`
   - `Prompt`: Jelaskan fitur/file yang baru diubah dan minta verifikasi penuh:
     1. `bun test`, `bun x turbo run check`, dan `bun run audit:health <scope>`.
     2. Sinkronisasi kontrak API backend ↔ `apps/web/src/lib/services/api.ts` ↔ UI.
     3. Cakupan kasus negatif RBAC (role tidak berhak, explicit-grant `inventory:adjust`) & isolasi cabang.
     4. Edge cases (stok 0/minus, list kosong, null/undefined, double-submit).
     5. Idempotensi migrasi DB bila `packages/db` berubah.
3. Sampaikan status akhir (`PASS` / `PASS WITH NOTES` / `FAIL`) beserta daftar temuan yang harus diperbaiki sebelum push/deploy.
