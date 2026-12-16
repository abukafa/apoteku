#!/usr/bin/env bash
set -euo pipefail

PROJECT_DIR="${PROJECT_DIR:-/opt/apoteku}"
DB_CONTAINER="${DB_CONTAINER:-apoteku-postgres}"

if [ $# -lt 1 ]; then
  echo "Penggunaan:"
  echo "  $0 <path_ke_file_db.dump> [path_ke_file_uploads.tar.gz]"
  exit 1
fi

DB_DUMP="$1"
MEDIA_TAR="${2:-}"

if [ ! -f "$DB_DUMP" ]; then
  echo "ERROR: File dump tidak ditemukan: $DB_DUMP"
  exit 1
fi

if [ -f "$PROJECT_DIR/.env" ]; then
  set -a
  # shellcheck disable=SC1091
  source "$PROJECT_DIR/.env"
  set +a
fi

DB_USER="${POSTGRES_USER:-apoteku}"
DB_NAME="${POSTGRES_DB:-apoteku}"

echo "=== [1/3] Memverifikasi file dump: $DB_DUMP ==="
docker exec -i "$DB_CONTAINER" pg_restore --list < "$DB_DUMP" >/dev/null
echo "[OK] File dump valid."

echo "=== [2/3] Me-restore database '$DB_NAME' di container '$DB_CONTAINER' ==="
docker exec -i "$DB_CONTAINER" pg_restore -U "$DB_USER" -d "$DB_NAME" --clean --if-exists --no-owner --no-privileges < "$DB_DUMP"
echo "[OK] Database berhasil di-restore."

if [ -n "$MEDIA_TAR" ]; then
  if [ ! -f "$MEDIA_TAR" ]; then
    echo "ERROR: File media tidak ditemukan: $MEDIA_TAR"
    exit 1
  fi
  echo "=== [3/3] Me-restore folder uploads ke $PROJECT_DIR ==="
  tar -xzf "$MEDIA_TAR" -C "$PROJECT_DIR"
  echo "[OK] Folder uploads berhasil di-restore."
else
  echo "=== [3/3] Tidak ada file media diberikan, restore media dilewati ==="
fi

echo "🎉 Restore selesai! Disarankan restart backend/web: cd $PROJECT_DIR && docker compose restart backend web"
