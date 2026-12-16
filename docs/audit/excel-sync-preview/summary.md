# Laporan Eksekusi Sinkronisasi Master & Stok Excel

- **Sumber:** `docs/stok_obat.xlsx`
- **Mode:** `APPLY`
- **Total Produk DB Sebelumnya:** 5760

## 1. Revisi Master Produk (Basis Sheet `HF6 - CENTRAL`)
- Cocok dengan produk DB eksisting: **5620**
- Produk diperbarui (satuan/harga berubah): **307** (termasuk **108** produk multi-satuan yang diskala ulang proporsional)
- Produk baru dibuat dari `HF6 - CENTRAL`: **20**
- Produk baru dibuat dari cabang `HF1–HF5` (berstok > 0, belum ada di HF6/DB): **1097**

## 2. Rekap Stok per Cabang
| Cabang | Item Stok > 0 | Cocok Master | Produk Baru | Beda Satuan | Stok Minus Diabaikan (0) | Total Qty |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| **HF1** | 1805 | 1482 | 323 | 108 | 0 | 80.886 |
| **HF2** | 1938 | 1787 | 151 | 274 | 38 | 62.611 |
| **HF3** | 1295 | 1014 | 281 | 52 | 16 | 57.914 |
| **HF4** | 1410 | 1253 | 157 | 50 | 0 | 55.918 |
| **HF5** | 1621 | 1436 | 185 | 96 | 2 | 61.054 |
| **HF6** | 1602 | 1602 | 0 | 0 | 1 | 56.351 |
