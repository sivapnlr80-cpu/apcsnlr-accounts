#!/usr/bin/env bash
# usage: bash scripts/deploy.sh <google-oauth-client-id>
set -euo pipefail
CLIENT_ID="${1:-}"
[[ "$CLIENT_ID" =~ ^[A-Za-z0-9-]+\.apps\.googleusercontent\.com$ ]] || { echo "Usage: bash scripts/deploy.sh <client-id>.apps.googleusercontent.com"; exit 1; }

SRC="$(cd "$(dirname "$0")/.." && pwd)/apps-script"
WORK="$HOME/apcsnlr-gas"
clasp() { npx -y @google/clasp@3.4.1 "$@"; }

[ -f "$HOME/.clasprc.json" ] || clasp login --no-localhost
mkdir -p "$WORK"
cd "$WORK"
[ -f .clasp.json ] || clasp create-script --type sheets --title "APCSNLR Accounts"

rm -f -- *.js *.gs
cp "$SRC/Code.gs" .
echo "const CLIENT_ID = '$CLIENT_ID';" > Env.js
cat > appsscript.json <<'JSON'
{
  "timeZone": "Asia/Kolkata",
  "runtimeVersion": "V8",
  "exceptionLogging": "STACKDRIVER",
  "webapp": { "executeAs": "USER_DEPLOYING", "access": "ANYONE_ANONYMOUS" }
}
JSON
clasp push -f

if [ -f deployment ]; then
  clasp update-deployment "$(cat deployment)"
else
  clasp create-deployment -d web | grep -o 'AKfy[A-Za-z0-9_-]*' | head -1 > deployment
fi

echo
echo "API_URL:   https://script.google.com/macros/s/$(cat deployment)/exec"
echo "CLIENT_ID: $CLIENT_ID"
echo
echo "Last step: open the editor below, choose function 'setup', press Run, allow access."
clasp open-script || true
