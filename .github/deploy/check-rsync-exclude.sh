#!/usr/bin/env bash
# Simulates the frontend deploy on throwaway local folders, with the real
# rsync-exclude.txt, and fails if it would delete anything that lives only on
# the server.
#
# The deploy runs `rsync --delete`, so whatever is in the target folder but not
# in this repository is removed unless rsync-exclude.txt protects it. On
# production that folder has held the API (api/), which this repository knows
# nothing about.
set -euo pipefail

EXCLUDE_FILE="${1:-$(dirname "$0")/rsync-exclude.txt}"
if [ ! -r "${EXCLUDE_FILE}" ]; then
  echo "error: cannot read ${EXCLUDE_FILE}" >&2
  exit 1
fi

# Server-only files that must survive a deploy.
SERVER_ONLY=(
  api/dev/public/index.php
  api/v5/public/index.php
  api/v5/.env.production
  .well-known/acme-challenge/token
  googleb3119b33b00857c7.html
  .env.production
  logs/php-error.log
  cache/entry
  tmp/restart.txt
  assets/json/data.json
  examples/php/index.php
)

WORK="$(mktemp -d)"
trap 'rm -rf "${WORK}"' EXIT
mkdir -p "${WORK}/repo" "${WORK}/server"

put() {
  mkdir -p "$(dirname "$1")"
  echo x > "$1"
}

put "${WORK}/repo/index.php"
# A dependency's own api/ folder must still ship: the rule has to be anchored.
put "${WORK}/repo/vendor/package/api/Client.php"
for path in "${SERVER_ONLY[@]}"; do
  put "${WORK}/server/${path}"
done
# Removed from the repository at some point, so the deploy must remove it too.
put "${WORK}/server/removed-page.php"

rsync --archive --delete --protect-args --exclude-from="${EXCLUDE_FILE}" \
  "${WORK}/repo/" "${WORK}/server/"

failed=0
for path in "${SERVER_ONLY[@]}"; do
  if [ ! -e "${WORK}/server/${path}" ]; then
    echo "::error::A deploy would delete ${path} from the server. Add it to rsync-exclude.txt." >&2
    failed=1
  fi
done
for path in index.php vendor/package/api/Client.php; do
  if [ ! -e "${WORK}/server/${path}" ]; then
    echo "::error::A deploy would not ship ${path}. A rule in rsync-exclude.txt is too broad." >&2
    failed=1
  fi
done
# Without this, a simulation that deletes nothing at all would pass.
if [ -e "${WORK}/server/removed-page.php" ]; then
  echo "::error::The simulated deploy deleted nothing, so this check proves nothing." >&2
  failed=1
fi

if [ "${failed}" -ne 0 ]; then
  exit 1
fi
echo "OK: a deploy keeps all ${#SERVER_ONLY[@]} server-only paths."
