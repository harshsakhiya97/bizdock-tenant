#!/usr/bin/env bash
# Build this client and upload it by FTP.  Run from a deploy/<client> branch:  npm run deploy
#
# deploy.config (committed on the deploy/<client> branch) holds host, user, folder and build settings.
# The FTP password is never committed: put it in deploy.password.local (git-ignored) here or in the folder above (shared by all clients), or type it when asked.
set -euo pipefail
# Git Bash on Windows turns "/amiett-kumar/" into "C:/Program Files/Git/amiett-kumar/" when it starts node: keep paths as typed
export MSYS_NO_PATHCONV=1 MSYS2_ARG_CONV_EXCL="*" MSYS2_ENV_CONV_EXCL="*"
cd "$(dirname "$0")/.."

if [ ! -f deploy.config ]; then
  echo "No deploy.config here. Switch to the client's branch first, e.g.  git checkout deploy/pride"
  exit 1
fi
# shellcheck disable=SC1091
source ./deploy.config
: "${FTP_HOST:?FTP_HOST missing in deploy.config}" "${FTP_USER:?FTP_USER missing}" "${FTP_PATH:?FTP_PATH missing}" "${BASE_PATH:?BASE_PATH missing}"

PASS="${FTP_PASS:-}"
if [ -z "$PASS" ] && [ -f deploy.password.local ]; then PASS="$(tr -d '\r\n' < deploy.password.local)"; fi
# or one file for every client, next to the client folders (~/Documents/Projects/BizDock/deploy.password.local)
if [ -z "$PASS" ] && [ -f ../deploy.password.local ]; then PASS="$(tr -d '\r\n' < ../deploy.password.local)"; fi
if [ -z "$PASS" ]; then read -rsp "FTP password for $FTP_USER@$FTP_HOST: " PASS; echo; fi

[ -f .env.local ] || { echo ".env.local (Supabase URL and key) is missing."; exit 1; }
SUPABASE_URL="$(grep '^VITE_SUPABASE_URL=' .env.local | cut -d= -f2-)"

echo "▸ Building for ${BASE_PATH} …"
rm -rf dist
VITE_TENANT_KEY="${TENANT_KEY:-}" VITE_BASE_PATH="$BASE_PATH" npx vite build --logLevel warn
# stop before uploading a build whose links point into a Windows folder
if grep -q -e "Program Files" -e 'src="[A-Za-z]:/' dist/index.html; then echo "The build has a Windows path in its links (not ${BASE_PATH}). Nothing uploaded."; exit 1; fi
for php in dist/api/lead-webhook.php dist/api/wa-webhook.php dist/api/zoom-webhook.php; do
  if [ -f "$php" ]; then
    sed -i.bak "s#__SUPABASE_URL__#${SUPABASE_URL}#" "$php" && rm -f "$php.bak"
  fi
done

SSL=()
[ "${FTP_SECURE:-no}" = "yes" ] && SSL=(--ssl-reqd --ftp-ssl-control)
REMOTE="ftp://${FTP_HOST}:${FTP_PORT:-21}/${FTP_PATH#/}"
REMOTE="${REMOTE%/}"

cd dist
# assets first, index.html last: the old page keeps working until the new files are all there
FILES=()
while IFS= read -r f; do FILES+=("$f"); done < <(find . -type f ! -name '.DS_Store' ! -name 'index.html' | sed 's#^\./##' | sort)
FILES+=("index.html")

echo "▸ Uploading ${#FILES[@]} files to ${FTP_HOST}${FTP_PATH} …"
n=0
for f in "${FILES[@]}"; do
  n=$((n + 1))
  printf '  [%d/%d] %s\n' "$n" "${#FILES[@]}" "$f"
  # a stuck upload gives up after 15 s without progress (or 3 min in all) and is tried again, up to 3 times
  curl -sS --fail --ftp-create-dirs --connect-timeout 15 --speed-limit 1024 --speed-time 15 --max-time 180 --retry 3 --retry-delay 2 --retry-all-errors ${SSL[@]+"${SSL[@]}"} --user "${FTP_USER}:${PASS}" -T "$f" "${REMOTE}/${f}"
done
echo "✓ Deployed ${CLIENT_NAME:-client} → ${SITE_URL:-$FTP_HOST}"
