#!/usr/bin/env bash
# C-Net containerless deploy: pull -> build -> migrate -> restart.
# Run by the self-hosted GitHub Actions runner (or manually on the box).
# Usage: scripts/deploy.sh [git-ref]   (default ref: main)
set -euo pipefail

REPO_DIR="/opt/cnet"
REF="${1:-main}"
cd "$REPO_DIR"

# Export all env (incl. NEXT_PUBLIC_* which Next.js inlines at BUILD time) for build + migrate.
set -a
# shellcheck disable=SC1091
source "$REPO_DIR/.env"
set +a

echo "==> Fetching $REF"
git fetch origin
# Builds rewrite generated files (apps/web prebuild); a dirty tracked file would abort the
# fast-forward below. Box edits are never the source of truth, so discard them first.
git checkout -- .
git checkout "$REF"
# On a branch, move to exactly what the remote has. A reset, not a fast-forward, so the box
# follows the remote even when its history was rewritten; nothing is ever committed here.
# A detached SHA (rollback to an old commit) has nothing to follow.
if git symbolic-ref -q HEAD >/dev/null; then
  git reset --hard "origin/$REF"
fi

echo "==> Installing dependencies"
bun install --frozen-lockfile

echo "==> Building"
bunx turbo build

echo "==> Applying DB migrations"
bun run db:migrate

echo "==> Restarting services"
sudo systemctl restart cnet-web cnet-api cnet-realtime cnet-workers

echo "==> Deployed $(git rev-parse --short HEAD)"
