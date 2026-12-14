---
name: audit-kode
description: >-
  Sweeps a directory or feature module for code efficiency, files exceeding 500 lines,
  DRY code duplication, uncentralized helpers/logic, and violations of reusable UI components
  using the automated audit-health.ts scanner and the code-efficiency-auditor subagent.
---

# Sisir Efisiensi Kode & Standar Refactor (`/audit-kode`)

1. Identifikasi direktori atau modul target dari prompt pengguna (misal `apps/web/src/routes/laporan` atau `apps/backend/src/modules/inventory`; default: seluruh `apps/` dan `packages/` jika tidak disebutkan).
2. Jalankan scanner cepat terlebih dahulu:
   ```powershell
   bun run audit:health <target-path>
   ```
3. Panggil subagent **`code-efficiency-auditor`** via `invoke_subagent`:
   - `TypeName`: `"code-efficiency-auditor"`
   - `Role`: `"Code Efficiency Auditor"`
   - `Prompt`: Berikan target path & ringkasan output `audit:health`, minta audit mendalam atas:
     - Evaluasi file > 500 baris secara pragmatis (pedoman lunak — bedakan basecode kohesif yang layak dipertahankan utuh vs bagian independen yang cocok diekstrak ke `Controller`, `tabs/`, `modals/`, `service.ts`).
     - Duplikasi kode (dalam 1 halaman maupun lintas halaman).
     - Logic/helper yang seharusnya disentralisasi ke `packages/core` atau `$lib/`.
     - Pelanggaran komponen reusable (`alertStore`, `DataTable`, `Select`, `SearchableSelect`, `PageHeader`, `Badge`, `MetricCard`, `Modal`).
     - Inefisiensi query DB (N+1) atau reaktivitas Svelte 5 (`$effect` vs `$derived`).
4. Sajikan hasil audit terprioritas (`P0`, `P1`, `P2`) dan tawarkan eksekusi refactor bertahap sesuai pilihan pengguna.
