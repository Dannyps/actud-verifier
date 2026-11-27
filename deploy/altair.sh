#!/usr/bin/env bash
# Builds the app and installs it, with its backend, at https://altair.dannyps.net/internal/actud/
# The login in front of /internal is managed by the homelab-ops repository.
set -euo pipefail
cd "$(dirname "$0")/.."

host=altair
target=/var/www/html/internal/actud

npm run build:altair

stage=$(mktemp -d)
trap 'rm -rf "$stage"' EXIT
cp dist/index.html dist/main.js "$stage/"
mkdir "$stage/api"
cp server/api/*.php "$stage/api/"

# The remote login shell is fish, so scripts are piped into sh.
ssh "$host" sh <<'EOF'
set -e
cd /
exists=$(su postgres -c "psql -Atc \"select 1 from pg_database where datname = 'actud'\"")
[ "$exists" = 1 ] || su postgres -c "createdb actud"
EOF
ssh "$host" "su postgres -c 'psql -v ON_ERROR_STOP=1 -1 -q -d actud'" < server/schema.sql

tar -czf - --owner=0 --group=0 -C "$stage" . |
    ssh "$host" "mkdir -p $target && tar -xzf - --no-same-owner -C $target && chmod -R u=rwX,go=rX $target"

echo "Deployed to https://altair.dannyps.net/internal/actud/"
