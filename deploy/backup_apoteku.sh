#!/usr/bin/env bash
set -euo pipefail

# === KONFIGURASI BACKUP APOTEKU.ID ===
PROJECT_DIR="${PROJECT_DIR:-/opt/apoteku}"
BACKUP_LOCAL_DIR="${BACKUP_LOCAL_DIR:-/opt/backups/apoteku}"
RETENTION_LOCAL_DAYS="${RETENTION_LOCAL_DAYS:-7}"
RETENTION_CLOUD_DAYS="${RETENTION_CLOUD_DAYS:-30}"
DB_CONTAINER="${DB_CONTAINER:-apoteku-postgres}"
RCLONE_REMOTES="${RCLONE_REMOTES:-${RCLONE_REMOTE:-gdrive:apoteku-backups,r2:apoteku-backups}}"
TIMESTAMP="$(date +"%Y-%m-%d_%H-%M-%S")"
LOG_FILE="$BACKUP_LOCAL_DIR/backup.log"

mkdir -p "$BACKUP_LOCAL_DIR/db" "$BACKUP_LOCAL_DIR/media" "$BACKUP_LOCAL_DIR/config"

# Load credentials & optional alert config from .env
if [ -f "$PROJECT_DIR/.env" ]; then
  set -a
  # shellcheck disable=SC1091
  source "$PROJECT_DIR/.env"
  set +a
fi

DB_USER="${POSTGRES_USER:-apoteku}"
DB_NAME="${POSTGRES_DB:-apoteku}"

send_alert() {
  local msg="$1"
  if [ -n "${BACKUP_TELEGRAM_BOT_TOKEN:-}" ] && [ -n "${BACKUP_TELEGRAM_CHAT_ID:-}" ]; then
    curl -fsS -X POST "https://api.telegram.org/bot${BACKUP_TELEGRAM_BOT_TOKEN}/sendMessage" \
      -d "chat_id=${BACKUP_TELEGRAM_CHAT_ID}" \
      --data-urlencode "text=${msg}" >/dev/null 2>&1 || true
  fi
  if [ -n "${BACKUP_WEBHOOK_URL:-}" ]; then
    curl -fsS -X POST "$BACKUP_WEBHOOK_URL" \
      -H "Content-Type: application/json" \
      -d "{\"text\":\"${msg//\"/\\\"}\"}" >/dev/null 2>&1 || true
  fi
}

on_error() {
  local line="$1"
  local msg="[APOTEKU BACKUP GAGAL] $(hostname) pada $TIMESTAMP (baris $line). Cek $LOG_FILE"
  echo "$msg" | tee -a "$LOG_FILE"
  send_alert "$msg"
}
trap 'on_error $LINENO' ERR

{
  echo "=================================================================="
  echo "[$TIMESTAMP] Memulai backup Apoteku.id..."

  # 1. Backup Database PostgreSQL (non-TTY -i agar aman di cron)
  DB_FILE="$BACKUP_LOCAL_DIR/db/apoteku_db_${TIMESTAMP}.dump"
  docker exec -i "$DB_CONTAINER" pg_dump -U "$DB_USER" -F c -Z 6 --no-owner --no-privileges "$DB_NAME" > "$DB_FILE"

  # Verifikasi integritas file .dump
  if [ ! -s "$DB_FILE" ]; then
    echo "[ERROR] File dump kosong: $DB_FILE"
    exit 1
  fi
  docker exec -i "$DB_CONTAINER" pg_restore --list < "$DB_FILE" >/dev/null
  DB_SIZE=$(du -h "$DB_FILE" | cut -f1)
  echo "[OK] Database ter-dump & terverifikasi ($DB_SIZE): $DB_FILE"

  # 2. Backup Folder Uploads Lokal
  MEDIA_FILE="$BACKUP_LOCAL_DIR/media/apoteku_uploads_${TIMESTAMP}.tar.gz"
  if [ -d "$PROJECT_DIR/uploads" ]; then
    tar -czf "$MEDIA_FILE" -C "$PROJECT_DIR" uploads
    MEDIA_SIZE=$(du -h "$MEDIA_FILE" | cut -f1)
    echo "[OK] Folder uploads diarsipkan ($MEDIA_SIZE): $MEDIA_FILE"
  else
    echo "[WARN] Folder $PROJECT_DIR/uploads tidak ditemukan, dilewati."
  fi

  # 3. Backup Konfigurasi (.env & Caddyfile) secara lokal (permissions 600)
  CONFIG_FILE="$BACKUP_LOCAL_DIR/config/apoteku_config_${TIMESTAMP}.tar.gz"
  tar -czf "$CONFIG_FILE" -C "$PROJECT_DIR" .env deploy/Caddyfile 2>/dev/null || true
  chmod 600 "$CONFIG_FILE" 2>/dev/null || true
  echo "[OK] Konfigurasi (.env & Caddyfile) dicadangkan lokal: $CONFIG_FILE"

  # 4. Upload ke Off-Site Storage (Google Drive & Cloudflare R2 via rclone)
  if command -v rclone >/dev/null 2>&1; then
    AVAILABLE_REMOTES=$(rclone listremotes 2>/dev/null || true)
    UPLOADED_ANY=0
    IFS=',' read -ra TARGET_REMOTES <<< "$RCLONE_REMOTES"
    for TARGET_REMOTE in "${TARGET_REMOTES[@]}"; do
      TARGET_REMOTE="$(echo "$TARGET_REMOTE" | xargs)"
      [ -z "$TARGET_REMOTE" ] && continue
      REMOTE_NAME="${TARGET_REMOTE%%:*}"
      if echo "$AVAILABLE_REMOTES" | grep -qx "${REMOTE_NAME}:"; then
        rclone copy "$DB_FILE" "$TARGET_REMOTE/db/"
        rclone delete "$TARGET_REMOTE/db/" --min-age "${RETENTION_CLOUD_DAYS}d"
        if [ -d "$PROJECT_DIR/uploads" ]; then
          rclone copy "$PROJECT_DIR/uploads" "$TARGET_REMOTE/uploads/"
        fi
        echo "[OK] Backup berhasil diunggah ke off-site ($TARGET_REMOTE, retensi DB ${RETENTION_CLOUD_DAYS} hari)."
        UPLOADED_ANY=1
      else
        echo "[INFO] rclone remote '${REMOTE_NAME}:' belum dikonfigurasi, dilewati."
      fi
    done
    if [ "$UPLOADED_ANY" -eq 0 ]; then
      echo "[WARN] Belum ada remote rclone aktif. Backup hanya tersimpan lokal di VPS!"
    fi
  else
    echo "[WARN] rclone belum terinstal, backup hanya tersimpan lokal di VPS."
  fi

  # 5. Rotasi backup lokal > RETENTION_LOCAL_DAYS hari
  find "$BACKUP_LOCAL_DIR/db" -type f -name "*.dump" -mtime "+$RETENTION_LOCAL_DAYS" -delete
  find "$BACKUP_LOCAL_DIR/media" -type f -name "*.tar.gz" -mtime "+$RETENTION_LOCAL_DAYS" -delete
  find "$BACKUP_LOCAL_DIR/config" -type f -name "*.tar.gz" -mtime "+$RETENTION_LOCAL_DAYS" -delete
  echo "[OK] Rotasi backup lokal (> $RETENTION_LOCAL_DAYS hari) selesai."
  echo "[$TIMESTAMP] Seluruh proses backup selesai dengan sukses."
} >> "$LOG_FILE" 2>&1
