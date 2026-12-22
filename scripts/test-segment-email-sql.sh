#!/usr/bin/env bash
# Segment audience migration (20261222140000) on a THROWAWAY local PostgreSQL cluster. Never production.
#   1. supabase/tests/segment_email_audience.sql;
#   2. the SQL Passport completion against the app's own checkProfileCompletion(), on the same fictional people;
#   3. the whole existing supabase/tests/founding_circle.sql with this migration applied on top: the two older templates must behave exactly as before.
# Needs the PostgreSQL 16 server binaries. Usage: scripts/test-segment-email-sql.sh   (MIGRATION=<file> tests another copy, for mutation checks)
set -euo pipefail
cd "$(dirname "$0")/.."
BIN="${PG_BIN:-/usr/lib/postgresql/16/bin}"
[ -x "$BIN/initdb" ] || { echo "PostgreSQL server binaries not found in $BIN (set PG_BIN)"; exit 2; }
MIG="${MIGRATION:-supabase/migrations/20261222140000_segment_email_audience.sql}"
ROOT="$(mktemp -d)"; PORT="${PGPORT_TEST:-54347}"
RUN=""; if [ "$(id -u)" = "0" ]; then chown postgres "$ROOT"; RUN="runuser -u postgres --"; fi
cleanup() { $RUN "$BIN/pg_ctl" -D "$ROOT/data" -m immediate stop >/dev/null 2>&1 || true; rm -rf "$ROOT"; }
trap cleanup EXIT
$RUN "$BIN/initdb" -D "$ROOT/data" -A trust -U postgres >/dev/null
$RUN "$BIN/pg_ctl" -D "$ROOT/data" -o "-p $PORT -k $ROOT -c listen_addresses=''" -l "$ROOT/log" -w start >/dev/null
export PGHOST="$ROOT" PGPORT="$PORT" PGUSER=postgres
quiet() { grep -vE '^(psql:.*NOTICE|NOTICE|$)' || true; }
psql -q -d postgres -c "create database seg_test" -c "create database fc_regress" >/dev/null

psql -d seg_test -v ON_ERROR_STOP=1 -q -At -v migration="$MIG" -f supabase/tests/segment_email_audience.sql 2>&1 | quiet

APP=$(npx tsx -e 'import { readFileSync } from "node:fs"; import { checkProfileCompletion } from "./src/lib/profileCompletion"; console.log(JSON.parse(readFileSync("supabase/tests/segment_passport_people.json", "utf8")).map((p: any) => checkProfileCompletion(p, p.credits).percentage).join(","));')
DB=$(psql -d seg_test -v ON_ERROR_STOP=1 -q -At -v people="$(cat supabase/tests/segment_passport_people.json)" <<'SQL'
begin;
create temp table t on commit drop as select gen_random_uuid() as id, x.v, x.n from jsonb_array_elements(:'people'::jsonb) with ordinality x(v, n);
insert into public.profiles (user_id, full_name, role, bio, avatar_url, location, professional_skills, passion_skills)
  select id, v ->> 'full_name', v ->> 'role', v ->> 'bio', v ->> 'avatar_url', v ->> 'location', v -> 'professional_skills', v -> 'passion_skills' from t;
insert into public.credits (user_id) select t.id from t, generate_series(1, (t.v ->> 'credits')::int);
select string_agg(public.segment__passport_pct(id)::text, ',' order by n) from t;
rollback;
SQL
)
echo "Passport completion: app=$APP sql=$DB"
[ -n "$APP" ] && [ "$APP" = "$DB" ] || { echo "PASSPORT PARITY FAILED"; exit 1; }

# The migration goes in right after the guarded sender's second \i. That database has no newsletter, co-sign or segment data: the older templates must not need any.
awk -v m="$MIG" '{ print } /^\\i supabase\/migrations\/20261216100000_founding_circle_email_sender\.sql/ { if (++n == 2) print "\\i " m }' supabase/tests/founding_circle.sql > "$ROOT/fc.sql"
[ "$(grep -c "^.i $MIG" "$ROOT/fc.sql")" = "1" ] || { echo "REGRESSION SETUP FAILED"; exit 1; }
psql -d fc_regress -v ON_ERROR_STOP=1 -q -At -f "$ROOT/fc.sql" 2>&1 | quiet
echo "ALL SEGMENT EMAIL SQL CHECKS PASSED"
