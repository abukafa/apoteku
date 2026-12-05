#!/usr/bin/env bash
set -euo pipefail

APP_DIR="${APP_DIR:-/opt/apoteku}"
BRANCH="${DEPLOY_BRANCH:-develop}"

cd "$APP_DIR"

echo "=== [1/4] Pulling latest code ($BRANCH) ==="
git fetch origin "$BRANCH"
git checkout "$BRANCH"
git reset --hard "origin/$BRANCH"

echo "=== [2/4] Building Docker images (backend & web) ==="
docker compose build backend web

echo "=== [3/4] Starting / updating services ==="
docker compose up -d postgres
docker compose up -d --remove-orphans backend web caddy

echo "=== [4/4] Verifying health endpoint ==="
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
