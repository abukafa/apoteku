---
description: Frontend rules for apps/web — mandatory reusable UI component catalog, Svelte 5 Runes controller pattern, RBAC guards, and Global Branch Context.
---

# Frontend Rules (`apps/web`)

## 1. Katalog Wajib Komponen Reusable (`$lib/components/ui/`)

**WAJIB gunakan komponen yang sudah tersedia di bawah ini — JANGAN menulis ulang versi mentah di halaman/modal baru:**

| Kebutuhan UI | Komponen / Store Wajib | Lokasi | Dilarang |
|---|---|---|---|
| Notifikasi, Toast, Konfirmasi | `alertStore` (`toast`, `success`, `danger`, `warning`, `confirm`, `show`) | `$lib/stores/alertStore.svelte.ts` (dirender oleh `AlertHost.svelte`) | ❌ `window.alert()`, `window.confirm()`, `window.prompt()` |
| Header halaman & breadcrumb | `PageHeader.svelte` | `$lib/components/ui/PageHeader.svelte` | ❌ Bikin header + breadcrumb manual berulang |
| Kartu KPI / metrik | `MetricCard.svelte` | `$lib/components/ui/MetricCard.svelte` | ❌ Duplikasi markup kartu KPI mentah |
| Tabel data + search + pagination | `DataTable.svelte` + `SortableTh.svelte` + `compareTableValues` | `$lib/components/ui/DataTable.svelte`, `SortableTh.svelte`, `DataTable.types.ts` | ❌ Bikin tabel paginasi/sorting manual baru |
| Dropdown select standar | `Select.svelte` | `$lib/components/ui/Select.svelte` | ❌ `<select>` HTML mentah (kecuali alasan aksesibilitas khusus yang disetujui) |
| Dropdown dengan pencarian | `SearchableSelect.svelte` | `$lib/components/ui/SearchableSelect.svelte` | ❌ Bikin custom dropdown search sendiri di tiap halaman |
| Badge status / golongan obat | `Badge.svelte` | `$lib/components/ui/Badge.svelte` | ❌ Hardcode warna badge golongan berulang |
| Dialog / Modal | `Modal.svelte` atau `use:portal` | `$lib/components/ui/Modal.svelte`, `$lib/actions/portal.ts` | ❌ Modal tanpa portal yang terpotong `overflow-hidden` |
| Cetak & preview struk thermal | `ThermalReceiptSheet.svelte` (`mode="print" \| "preview"`) | `$lib/components/ui/` | ❌ Template struk thermal duplikat |
| Halaman error 4xx/5xx/Maintenance | `DynamicErrorView.svelte` + `systemErrorStore` | `$lib/components/ui/`, `$lib/stores/` | ❌ Markup error 403/404/500/suspended manual di tiap layout |

---

## 2. Pola Struktur Halaman Svelte 5 (Pedoman ~500 Baris/File)

- Gunakan Svelte 5 Runes (`$state`, `$derived`, `$effect`, `$props`, `$bindable`).
- Route kompleks disarankan dipecah mengikuti pola referensi `routes/pengaturan/`:
  - `+page.svelte` (orkestrator tipis, idealnya ≤ 250–500 baris)
  - `<fitur>Controller.svelte.ts` (state & handler bisnis — **diizinkan >500 baris** bila state & aksinya sangat kohesif dan pemecahan justru memecah konteks)
  - `tabs/Tab*.svelte`, `modals/Modal*.svelte`, `components/*.svelte`
  - `utils.ts`, `types.ts`, `__tests__/*.test.ts`
- Setelah melakukan penambahan/update pada file >500 baris, berikan rekomendasi kandidat refaktoring (tab/modal/helper terpisah) secara pragmatis tanpa menghambat pengiriman fitur.
- Semua panggilan API harus lewat `apps/web/src/lib/services/api.ts` (jangan `fetch()` langsung dengan header auth manual di komponen).

---

## 3. Data Identitas Cabang, Cetak Dokumen & Global Branch Context

- **Identitas cetak (kop struk, laporan, SP, surat jalan, TTD apoteker, stempel, SIA/SIPA/NIB/NPWP):** Ambil dari data **branch aktif** terlebih dahulu, fallback ke `tenantStore.current` hanya untuk nama brand/logo global. Ingat `pharmacistName` dan `sipaNumber` di `branches` bertipe **`string[]`**.
- **Cabang aktif:** Selalu inisialisasi lewat `authStore.getInitialBranchId(...)`, selesaikan saat daftar cabang dimuat lewat `authStore.resolveBranchSelection(...)`, dan simpan saat dropdown berubah lewat `authStore.setPreferredBranch(val, branch?.name)`.
- **RBAC UI:** Kontrol tombol/tab dengan `authStore.can("...")` / `authStore.canAny([...])`. Default prop izin di sub-komponen wajib `false` (fail-closed).

---

## 4. Sinkronisasi Keranjang & Batch FEFO POS

- Setiap mutasi kuantitas (`+`/`-`, ketik angka `updateItemQty`), perubahan satuan (`updateItemUnit`), atau penggabungan scan item yang sama di keranjang POS **wajib memanggil ulang `allocateBatches(product, quantity * multiplier)`**.
- Jangan pernah membiarkan `item.batches` tertinggal di alokasi awal `qty = 1`, karena `networkStore.queueSale` akan memecah kekurangannya menjadi baris ke-2 tanpa batch (`batchId: null` → tampil `BATCH-REG` dan memicu potongan `unbatched`).
