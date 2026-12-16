#!/usr/bin/env bash
set -euo pipefail

APP_DIR="${APP_DIR:-/opt/apoteku}"
BRANCH="${DEPLOY_BRANCH:-develop}"

# Serialize concurrent deploys (e.g. rapid git pushes or manual + CI runs)
if command -v flock >/dev/null 2>&1; then
  exec 9>/tmp/apoteku-deploy.lock
  echo "Acquiring deploy lock..."
  flock -w 600 9
fi

cd "$APP_DIR"

if [ "${SKIP_GIT_PULL:-0}" != "1" ]; then
  echo "=== [1/5] Pulling latest code ($BRANCH) (excluding docs/) ==="
  git sparse-checkout set --no-cone '/*' '!/docs/'
  git fetch origin "$BRANCH"
  git checkout "$BRANCH"
  git reset --hard "origin/$BRANCH"
  rm -rf "$APP_DIR/docs"
  chmod +x "$APP_DIR"/deploy/*.sh 2>/dev/null || true
else
  echo "=== [1/5] Skipping git pull (SKIP_GIT_PULL=1, using $(git rev-parse --short HEAD)) ==="
fi

echo "=== [2/5] Building Docker images (backend & web) ==="
docker compose build backend web

echo "=== [3/5] Ensuring PostgreSQL is up & running database migrations ==="
docker compose up -d postgres
for i in $(seq 1 20); do
  if docker compose exec -T postgres pg_isready -U "${POSTGRES_USER:-apoteku}" -d "${POSTGRES_DB:-apoteku}" >/dev/null 2>&1; then
    break
  fi
  sleep 2
done
docker compose run --rm --no-deps backend bun packages/db/src/scripts/run-migrations.ts

echo "=== [4/5] Starting / updating services ==="
docker compose up -d --remove-orphans backend web caddy

echo "=== [5/5] Verifying health endpoint ==="
for i in $(seq 1 20); do
  if curl -fsS http://127.0.0.1/health >/dev/null 2>&1; then
    echo ""
    curl -fsS http://127.0.0.1/health
    echo ""
    echo "=== DEPLOY SUCCESSFUL ==="
    docker compose ps
    docker image prune -f >/dev/null 2>&1 || true
    exit 0
  fi
  sleep 2
done

echo "ERROR: Health check failed after 40s!"
docker compose logs --tail=50 backend web caddy
exit 1
