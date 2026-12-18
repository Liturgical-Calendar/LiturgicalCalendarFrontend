#!/bin/bash
# Generate the local Docker stack's API keys, once.
#
# The stack's litcal-keys service registers these keys with the API on every start
# (docker-compose.yml), so the stack works whether the API's REQUIRE_API_KEY switch is on or off:
#
#   LITCAL_API_KEY              the frontend's secret system key   litcal_test_    + 32 hex
#   WS_API_KEY                  the WebSocket test server's key    litcal_test_    + 32 hex
#   LITCAL_CLIENT_KEY           the frontend's public client key   litclient_test_ + 64 hex
#   LITCAL_EXAMPLES_CLIENT_KEY  the examples' public client key    litclient_test_ + 64 hex
#
# A key is generated only when it is missing or empty in .env (which docker compose reads), so
# running this again keeps every key, and so does setup-zitadel.sh --force-secrets, which calls
# it. A key already set in .env is kept as it is: replacing one by hand is how you change it.
#
# When .env.development exists (read by the host Playwright process and by `php -S`), each key
# is copied there too, where it is missing or empty, so the e2e specs expect the keys the
# containers actually send. A different value already there is kept and reported.
#
# The keys are test keys for this local stack only; they are not valid anywhere else.
#
# Usage:
#   ./scripts/setup-api-keys.sh        # also run by ./scripts/setup-zitadel.sh --update-env or --docker-init

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_DIR="$(cd "${SCRIPT_DIR}/.." && pwd)"
COMPOSE_ENV="${PROJECT_DIR}/.env"
DEV_ENV="${PROJECT_DIR}/.env.development"

# KEY:prefix:number of random bytes (hex doubles it)
KEYS=(
    "LITCAL_API_KEY:litcal_test_:16"
    "WS_API_KEY:litcal_test_:16"
    "LITCAL_CLIENT_KEY:litclient_test_:32"
    "LITCAL_EXAMPLES_CLIENT_KEY:litclient_test_:32"
)

# The format the API accepts for a key of this kind (system or client).
key_format() {
    case "$1" in
        litcal_test_) echo '^litcal_(live|test)_[0-9a-f]{32}$' ;;
        litclient_test_) echo '^litclient_(live|test)_[0-9a-f]{64}$' ;;
    esac
}

if ! command -v openssl >/dev/null 2>&1; then
    echo "Error: openssl is needed to generate the keys." >&2
    exit 1
fi

# The value of KEY in FILE as compose reads it (`KEY=value` or the dotenv colon form `KEY: value`): the last assignment wins, an `export ` prefix is
# allowed, surrounding quotes are removed, and an unquoted ` #...` tail is a comment, so
# `KEY=   # comment` is empty.
read_env_value() {
    local file="$1" key="$2" line val
    [ -f "$file" ] || return 0
    line=$(grep -E "^[[:space:]]*(export[[:space:]]+)?${key}[[:space:]]*[=:]" "$file" 2>/dev/null | tail -n 1) || return 0
    val="${line#*[=:]}"
    val="${val%$'\r'}"
    val="${val#"${val%%[![:space:]]*}"}"
    if [[ $val == '"'* ]]; then
        val="${val#\"}"
        val="${val%%\"*}"
    elif [[ $val == "'"* ]]; then
        val="${val#\'}"
        val="${val%%\'*}"
    else
        if [[ $val == '#'* ]]; then
            val=""
        elif [[ $val =~ ^(.*[^[:space:]])[[:space:]]+#.*$ ]]; then
            val="${BASH_REMATCH[1]}"
        fi
        val="${val%"${val##*[![:space:]]}"}"
    fi
    printf '%s' "$val"
}

# Set KEY=VALUE in FILE, replacing an existing assignment (an `export ` one included) in the syntax it already uses (`KEY=value`
# or `KEY: value`), or appending a `KEY=value` one. The values written here are generated keys ([a-z0-9_] only), so no sed
# escaping is needed.
write_env_value() {
    local file="$1" key="$2" value="$3"
    [ -f "$file" ] || touch "$file"
    if grep -qE "^[[:space:]]*(export[[:space:]]+)?${key}[[:space:]]*[=:]" "$file"; then
        sed -i.bak -E "s|^[[:space:]]*(export[[:space:]]+)?${key}[[:space:]]*=.*|${key}=${value}|; s|^[[:space:]]*(export[[:space:]]+)?${key}[[:space:]]*:.*|${key}: ${value}|" "$file" && rm -f "${file}.bak"
    else
        # Start on a new line even when the file does not end with one.
        if [ -s "$file" ] && [ -n "$(tail -c 1 "$file")" ]; then
            echo >> "$file"
        fi
        echo "${key}=${value}" >> "$file"
    fi
}

# `php -S` started without router.php serves every file in this folder, dotfiles included, so a
# frontend still running that way would publish the keys written below. Ask the frontend at
# FRONTEND_URL for a dotfile made here just for the check: only a server that publishes this folder
# returns its contents (one without a router answers other missing paths with index.php, so the
# status code alone proves nothing). Refuse to write the keys if it does, or if the check cannot tell.
check_frontend_hides_dotfiles() {
    local frontend_url="${FRONTEND_URL:-}" env_file probe_name probe_value probe_url served status=0
    for env_file in "$DEV_ENV" "$COMPOSE_ENV"; do
        [ -n "$frontend_url" ] || frontend_url=$(read_env_value "$env_file" FRONTEND_URL)
    done
    frontend_url="${frontend_url:-http://localhost:3000}"
    if ! command -v curl >/dev/null 2>&1; then
        echo "Error: curl is needed to check that the frontend at ${frontend_url} hides the dotfiles in this folder." >&2
        echo "Install curl, then run this again." >&2
        exit 1
    fi
    probe_name=".litcal-keys-probe-$(openssl rand -hex 8)"
    probe_value=$(openssl rand -hex 16)
    probe_url="${frontend_url%/}/${probe_name}"
    printf '%s' "$probe_value" > "${PROJECT_DIR}/${probe_name}"
    # First without following redirects: exit 6 or 7 here means nothing answers at FRONTEND_URL
    # itself, so nothing there can publish the keys. Then follow redirects, as a browser would; any
    # failure on that leg (a timeout, or a redirect to a server that refuses) leaves the question open.
    curl -s -o /dev/null --max-time 10 "$probe_url" || status=$?
    if [ "$status" -eq 6 ] || [ "$status" -eq 7 ]; then
        rm -f "${PROJECT_DIR}/${probe_name}"
        return 0
    fi
    status=0
    served=$(curl -sL --max-redirs 5 --max-time 10 "$probe_url") || status=$?
    rm -f "${PROJECT_DIR}/${probe_name}"
    if [ "$status" -ne 0 ]; then
        echo "Error: could not tell whether the frontend at ${frontend_url} serves the dotfiles in this folder (curl exit ${status})." >&2
        echo "Make sure it answers, or stop it, then run this again." >&2
        exit 1
    fi
    if [ "$served" = "$probe_value" ]; then
        echo "Error: the frontend at ${frontend_url} serves the dotfiles in this folder, so it would publish the keys." >&2
        echo "Stop it and start it again with the router (php -S localhost:3000 router.php), then run this again." >&2
        echo "If that server was reachable by others, replace any secret already in .env and .env.development." >&2
        exit 1
    fi
}

# docker compose prefers a variable exported in the shell to the one in .env, so a key exported
# under one of these names (a staging system key, say) would reach the local containers in place of
# the generated one. Stop while that is so.
for entry in "${KEYS[@]}"; do
    IFS=: read -r key _ <<< "$entry"
    # Set, even to nothing: compose would then pass an empty key.
    if [ -n "${!key+x}" ] && { [ -z "${!key}" ] || [ "${!key}" != "$(read_env_value "$COMPOSE_ENV" "$key")" ]; }; then
        echo "Error: this shell exports ${key} empty or with a value that differs from .env's, and docker compose would use it." >&2
        echo "Unset it (keep a staging key under another name, such as LITCAL_STAGING_API_KEY), then run this again." >&2
        exit 1
    fi
done

# Only a run that writes a key needs the check: one that finds every key in place goes on, so the
# rest of the setup is not held up by a frontend that cannot answer.
for entry in "${KEYS[@]}"; do
    IFS=: read -r key _ <<< "$entry"
    if [ -z "$(read_env_value "$COMPOSE_ENV" "$key")" ] \
        || { [ -f "$DEV_ENV" ] && [ -z "$(read_env_value "$DEV_ENV" "$key")" ]; }; then
        check_frontend_hides_dotfiles
        break
    fi
done

for entry in "${KEYS[@]}"; do
    IFS=: read -r key prefix bytes <<< "$entry"

    value=$(read_env_value "$COMPOSE_ENV" "$key")
    if [ -z "$value" ]; then
        value="${prefix}$(openssl rand -hex "$bytes")"
        write_env_value "$COMPOSE_ENV" "$key" "$value"
        echo "Generated ${key} in .env (${prefix}...)"
    else
        echo "Kept ${key} already set in .env"
        if [[ ! $value =~ $(key_format "$prefix") ]]; then
            echo "  Warning: ${key} in .env is not a well-formed key (${prefix%test_}(live|test)_ + hex); the API will refuse it." >&2
        fi
    fi

    if [ -f "$DEV_ENV" ]; then
        dev_value=$(read_env_value "$DEV_ENV" "$key")
        if [ -z "$dev_value" ]; then
            write_env_value "$DEV_ENV" "$key" "$value"
            echo "  copied to .env.development"
        elif [ "$dev_value" != "$value" ]; then
            echo "  Warning: .env.development sets a different ${key}; left as it is." >&2
        fi
    fi
done
