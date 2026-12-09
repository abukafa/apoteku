---
name: tulis-docs
description: >-
  Generates or updates concise, programmer-friendly module documentation in Apoteku
  (1-page scannable format with Mermaid data flow, API+RBAC table, DB tables, reusable UI used,
  and known pitfalls). Use when documenting a feature, module, or updating docs/ARCHITECTURE_MAP.md.
---

# Standar Dokumentasi Programmer (`/tulis-docs`)

Dokumentasi **HARUS ringkas, terstruktur, dan bisa dipindai programmer dalam ≤ 2 menit** — hindari prosa panjang bertele-tele.

## Template Wajib (Maks. 1 Halaman / ~150 Baris per Modul)

Setiap dokumen modul di `docs/modules/<nama-modul>.md` (atau pembaruan `docs/ARCHITECTURE_MAP.md`) wajib menggunakan struktur berikut:

1. **Ringkasan 1 Paragraf:** Tujuan modul & file entry point utama (dengan link `file:///...`).
2. **Alur Data (Mermaid `flowchart LR`):**
   - Tampilkan jalur singkat `UI → api.ts → RBAC Guard → Route/Service → DB Table`.
3. **Tabel Endpoint API & RBAC:**
   | Method & Path | Permission Wajib | Service / Handler | Catatan |
4. **Tabel Database Terkait:**
   | Tabel | Kolom Kunci | Dipakai Untuk |
5. **Komponen & Store Utama:**
   - Daftar controller, store global (`authStore`, `alertStore`, `tenantStore`), dan komponen reusable (`$lib/components/ui/`).
6. **Aturan Bisnis Kritis & Pitfalls:**
   - Maksimal 3–5 bullet poin hal yang **tidak boleh dilanggar** (misal: stok minus rekonsiliasi, explicit-grant `inventory:adjust`, array `pharmacist_name[]`, lock `branchId`).

## Verifikasi Akurasi
- Semua nama file, endpoint, tabel, dan permission **wajib diverifikasi langsung dari kode sumber** saat dokumentasi ditulis (jangan menulis dari ingatan).
