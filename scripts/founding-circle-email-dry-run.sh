#!/usr/bin/env bash
# Founding Circle emails: DRY RUN. Asks the deployed fc-email-campaign function for the masked preview (who would get the email, who would be skipped and
# why), then writes a CSV of recipients and rendered samples of both emails to a folder. SENDS NOTHING, claims nobody, writes nothing to the database.
#
#   FC_SUPABASE_URL=https://<project>.supabase.co FC_SERVICE_KEY=<service-role key> scripts/founding-circle-email-dry-run.sh fc-update-passport [out-dir]
#
# The key is read from the environment only and is never printed. The output has masked addresses (j***@e***.com) only: real addresses never leave the server.
set -euo pipefail
cd "$(dirname "$0")/.."
TEMPLATE="${1:-}"; OUT="${2:-email-previews}"
case "$TEMPLATE" in fc-update-passport|fc-request-cosign) ;; *) echo "usage: $0 fc-update-passport|fc-request-cosign [out-dir]" >&2; exit 2;; esac
: "${FC_SUPABASE_URL:?set FC_SUPABASE_URL}" "${FC_SERVICE_KEY:?set FC_SERVICE_KEY}"
mkdir -p "$OUT"
JSON="$OUT/dry-run.$TEMPLATE.json"
# The body is built here; the key goes in a header from the environment (not on the command line, so not in the process list).
printf 'header = "Authorization: Bearer %s"\n' "$FC_SERVICE_KEY" > "$OUT/.curl-auth"; chmod 600 "$OUT/.curl-auth"
trap 'rm -f "$OUT/.curl-auth"' EXIT
STATUS=$(curl -sS -o "$JSON" -w '%{http_code}' -K "$OUT/.curl-auth" -H 'Content-Type: application/json' \
  -d "{\"mode\":\"dry_run\",\"template\":\"$TEMPLATE\"}" "$FC_SUPABASE_URL/functions/v1/fc-email-campaign")
[ "$STATUS" = "200" ] || { echo "The dry run failed (HTTP $STATUS): $(head -c 300 "$JSON")" >&2; exit 1; }
node -e 'const d=JSON.parse(require("fs").readFileSync(process.argv[1],"utf8"));const t=d.totals;console.log(`${d.template}: audience ${t.audience}, would send ${t.would_send}, held back by the daily cap ${t.over_daily_cap}, daily cap left ${t.daily_cap_left ?? "?"}\nexcluded: ${JSON.stringify(t.excluded)}`)' "$JSON"
npx vite-node --config vitest.config.ts scripts/render-founding-circle-emails.tsx "$OUT" "$JSON"
mv "$OUT/dry-run.csv" "$OUT/dry-run.$TEMPLATE.csv"
echo "The recipient list is $OUT/dry-run.$TEMPLATE.csv (masked). Nothing was sent."
