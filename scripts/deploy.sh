#!/usr/bin/env bash
# Build this client and upload it by FTP.  Run from a deploy/<client> branch:  npm run deploy
#
# deploy.config (committed on the deploy/<client> branch) holds host, user, folder and build settings.
# The FTP password is never committed: it's read from ~/Documents/Projects/BizDock/deploy.password.local (or
# deploy.password.local in this folder), or typed when asked.
set -euo pipefail
cd "$(dirname "$0")/.."
# Git Bash on Windows turns "/pride/" into "C:/Program Files/Git/pride/" when it starts node: keep paths as typed
export MSYS_NO_PATHCONV=1 MSYS2_ARG_CONV_EXCL='*' MSYS2_ENV_CONV_EXCL='VITE_BASE_PATH;VITE_TENANT_KEY'

# another config for the same code (e.g. the BizDock Demo workspace):  DEPLOY_CONFIG=deploy.demo.config
# (given as the first word, so it also works from npm on Windows)
CONFIG="${1:-${DEPLOY_CONFIG:-deploy.config}}"
if [ ! -f "$CONFIG" ]; then
  echo "No $CONFIG here. Switch to the client's branch first, e.g.  git checkout deploy/pride"
  exit 1
fi
# shellcheck disable=SC1090
source "./$CONFIG"
: "${FTP_HOST:?FTP_HOST missing in $CONFIG}" "${FTP_USER:?FTP_USER missing}" "${FTP_PATH:?FTP_PATH missing in $CONFIG}" "${BASE_PATH:?BASE_PATH missing}"

PASS="${FTP_PASS:-}"
# the password file: the BizDock folder above (shared by all client folders), else this folder
# PASS_FILES in the config: another FTP account's password files (e.g. bizdock.in's local.password); ASK_PASSWORD="yes": typed in
[ "${ASK_PASSWORD:-no}" = "yes" ] && PASS="" && SKIP_FILES=1
for f in ${PASS_FILES:-../deploy.password.local deploy.password.local}; do
  [ -n "${SKIP_FILES:-}" ] && break
  if [ -z "$PASS" ] && [ -s "$f" ]; then PASS="$(tr -d '\r\n' < "$f")"; fi
done
if [ -z "$PASS" ]; then read -rsp "FTP password for $FTP_USER@$FTP_HOST: " PASS; echo; fi

[ -f .env.local ] || { echo ".env.local (Supabase URL and key) is missing."; exit 1; }
SUPABASE_URL="$(grep '^VITE_SUPABASE_URL=' .env.local | cut -d= -f2-)"

echo "▸ Building for ${BASE_PATH} …"
DIST="${DIST:-dist}"
rm -rf "$DIST"
VITE_TENANT_KEY="${TENANT_KEY:-}" VITE_BASE_PATH="$BASE_PATH" npx vite build ${VITE_CONFIG:+--config "$VITE_CONFIG"} --logLevel warn
# never upload a build whose page points at the wrong folder (the site would go blank)
if ! grep -q "src=\"${BASE_PATH}assets/" "$DIST"/index.html; then
  echo "✗ The build points at the wrong folder (expected ${BASE_PATH}assets/):"
  grep -o 'src="[^"]*"' "$DIST"/index.html | head -2
  echo "  Nothing was uploaded."
  exit 1
fi
for f in "$DIST"/api/*.php; do
  [ -f "$f" ] && sed -i.bak "s#__SUPABASE_URL__#${SUPABASE_URL}#" "$f" && rm -f "$f.bak"
done

SSL=()
[ "${FTP_SECURE:-no}" = "yes" ] && SSL=(--ssl-reqd --ftp-ssl-control)
REMOTE="ftp://${FTP_HOST}:${FTP_PORT:-21}/${FTP_PATH#/}"
REMOTE="${REMOTE%/}"

cd "$DIST"
# assets first, index.html last: the old page keeps working until the new files are all there
FILES=()
while IFS= read -r f; do FILES+=("$f"); done < <(find . -type f ! -name '.DS_Store' ! -name 'index.html' | sed 's#^\./##' | sort)
FILES+=("index.html")

echo "▸ Uploading ${#FILES[@]} files to ${FTP_HOST}${FTP_PATH} …"
n=0
for f in "${FILES[@]}"; do
  n=$((n + 1))
  printf '  [%d/%d] %s\n' "$n" "${#FILES[@]}" "$f"
  curl -sS --fail --ftp-create-dirs ${SSL[@]+"${SSL[@]}"} --user "${FTP_USER}:${PASS}" -T "$f" "${REMOTE}/${f}"
done
echo "✓ Deployed ${CLIENT_NAME:-client} → ${SITE_URL:-$FTP_HOST}"
