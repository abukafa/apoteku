# PANDUAN & OTOMASI BACKUP TAHAP AWAL (MVP) — APOTEKU.ID

**Target Infrastruktur:** Single VPS Dockerized (`/opt/apoteku`, container `apoteku-postgres` + `./uploads`)  
**Off-Site Storage (Double Cloud):** Google Drive (`gdrive:apoteku-backups`) + MEGA (`mega:apoteku-backups`) via `rclone`  
**Tujuan:** Menjamin keamanan data transaksi kasir, kartu stok BPOM, dan dokumen resep/faktur PBF dengan biaya Rp 0 dan konsumsi RAM minimal.

---

## 1. Prinsip Utama Backup Tahap Awal (Aturan 3-2-1)

Karena sistem menyimpan gambar/dokumen ke disk lokal (`./uploads`), proses backup **mencakup tiga aset**:
1. **Database PostgreSQL (`pg_dump`):** Seluruh data transaksi, master obat, kartu stok, dan akun pengguna (`-F c -Z 6`, terkompresi + diverifikasi `pg_restore --list`).
2. **Direktori Media Fisik (`./uploads`):** Foto resep dokter, faktur PBF, logo/stempel, dan bukti transfer.
3. **Konfigurasi Lingkungan (`.env` & `deploy/Caddyfile`):** Disimpan lokal di `/opt/backups/apoteku/config/` (tidak diunggah plain ke cloud).

**Kebijakan Retensi & Off-Site:**
* **Lokal VPS (`/opt/backups/apoteku`):** Menyimpan arsip `.dump`, `.tar.gz`, dan config selama **7 hari** (restore cepat < 2 menit).
* **Off-Site (`gdrive:apoteku-backups` & `mega:apoteku-backups`):**
  * `db/` → Arsip `.dump` harian disimpan **30 hari** (`--min-age 30d`).
  * `uploads/` → Disinkronkan langsung (`rclone copy`) hanya untuk file baru/berubah agar hemat kuota.

---

## 2. Skrip Otomasi & Pemulihan di Repo

Skrip resmi tersimpan di folder `deploy/`:
* [deploy/backup_apoteku.sh](file:///d:/Libraries/Apps/apoteku/deploy/backup_apoteku.sh) — Menggunakan `docker exec -i apoteku-postgres` (aman untuk `cron` non-TTY), membaca kredensial otomatis dari `/opt/apoteku/.env`, memverifikasi `.dump`, mengirim ke Google Drive jika `gdrive:` aktif, dan mendukung alert opsional ke Telegram/Webhook (`BACKUP_TELEGRAM_BOT_TOKEN` & `BACKUP_TELEGRAM_CHAT_ID` atau `BACKUP_WEBHOOK_URL` di `.env`).
* [deploy/restore_apoteku.sh](file:///d:/Libraries/Apps/apoteku/deploy/restore_apoteku.sh) — Skrip pemulihan cepat database & media.

---

## 3. Jadwal Eksekusi Otomatis (Crontab di VPS)

Backup dijalankan otomatis setiap hari pukul **02:30 WIB** oleh user `semangkamedia`:

```cron
30 2 * * * /opt/apoteku/deploy/backup_apoteku.sh
```

Log terstruktur tercatat di `/opt/backups/apoteku/backup.log`:
```bash
tail -n 50 /opt/backups/apoteku/backup.log
```

---

## 4. Menghubungkan Cloud Storage (`rclone`)

### A. Google Drive (`gdrive`)
Karena VPS tidak memiliki browser untuk login Google OAuth:

1. **Di Laptop Windows** (buka PowerShell/Git Bash):
   ```bash
   rclone authorize "drive" "<CLIENT_ID>" "<CLIENT_SECRET>"
   ```
   Login ke akun Google Anda di browser, lalu salin JSON token yang muncul di terminal (`{"access_token":...}`).
2. **Di VPS** (`ssh semangkamedia@139.190.110.21`):
   ```bash
   rclone config
   ```
   Pilih: `n` (New remote) → nama: **`gdrive`** → pilih **`drive`** (Google Drive) → masukkan `client_id` & `client_secret`, `scope` (`1` = full access), `service_account_file` (Enter) → saat ditanya *"Use web browser to automatically authenticate"*, ketik **`n`** → paste JSON token dari laptop → Shared Drive `n` → `y`.

### B. MEGA (`mega`) — 20 GB Gratis Tanpa Kartu Kredit
1. Daftar akun gratis di https://mega.nz menggunakan email Anda (verifikasi email hingga aktif).
2. **Di VPS** (`ssh semangkamedia@139.190.110.21`), jalankan `rclone config`:
   - `n` (New remote) → nama: **`mega`**
   - Storage: ketik **`mega`** (`Mega`)
   - `user>` masukkan **email akun MEGA** Anda
   - `pass>` pilih **`y`** (Yes, type in my own password) → masukkan **password MEGA** Anda
   - Edit advanced config? **`n`** → Keep this `"mega"` remote? **`y`** → **`q`** untuk keluar.
3. **Uji koneksi:**
   ```bash
   rclone lsd gdrive:apoteku-backups
   rclone lsd mega:
   /opt/apoteku/deploy/backup_apoteku.sh && tail -n 12 /opt/backups/apoteku/backup.log
   ```

---

## 5. Prosedur Pemulihan Darurat (*Disaster Recovery / Restore*)

```bash
cd /opt/apoteku
./deploy/restore_apoteku.sh /opt/backups/apoteku/db/apoteku_db_YYYY-MM-DD_HH-MM-SS.dump /opt/backups/apoteku/media/apoteku_uploads_YYYY-MM-DD_HH-MM-SS.tar.gz
```

---

## 6. Checklist Operasional
* [x] Skrip `backup_apoteku.sh` & `restore_apoteku.sh` terpasang di `/opt/apoteku/deploy/`
* [x] `cron` harian 02:30 WIB aktif dengan log `/opt/backups/apoteku/backup.log`
* [ ] Sambungkan token OAuth `gdrive:` via `rclone authorize "drive"`
* [ ] Aktifkan **Automatic VPS Snapshot** di BiznetGioCloud (opsional pengaman level OS)
* [ ] Lakukan **simulasi restore 1x sebulan** di laptop lokal untuk memastikan file `.dump` sehat.
