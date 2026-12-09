---
name: audit-rbac
description: >-
  Audits cross-feature impact, RBAC permissions (api-rules, route-rules, matrix, rbac.guard,
  authStore.can), and multi-branch isolation by delegating to the impact-rbac-auditor subagent.
  Use when debugging 403 errors, checking privilege leaks, or evaluating impact before editing a module.
---

# Audit Dampak Fitur, API & RBAC (`/audit-rbac`)

1. Tentukan target fitur, endpoint, tabel, atau perubahan yang ingin diaudit dari prompt pengguna.
2. Panggil subagent **`impact-rbac-auditor`** via `invoke_subagent`:
   - `TypeName`: `"impact-rbac-auditor"`
   - `Role`: `"Impact & RBAC Auditor"`
   - `Prompt`: Sertakan target spesifik (fitur/folder/endpoint/perubahan) dan minta laporan lengkap mencakup:
     1. Peta dampak lintas fitur & callers (`packages/`, `apps/backend/`, `apps/web/`).
     2. Matriks audit RBAC (`permissions.ts`, `matrix.ts`, `api-rules.ts`, `route-rules.ts`, `rbac.guard.ts`, `authStore.can`).
     3. Audit isolasi cabang (`canSelectBranch`, `assignedBranchId`, `branchId`).
     4. Rekomendasi perbaikan konkret (file + nomor baris).
3. Setelah subagent selesai, sajikan rangkuman hasil temuan yang jelas kepada pengguna dan tanyakan apakah perbaikan ingin langsung diterapkan.
