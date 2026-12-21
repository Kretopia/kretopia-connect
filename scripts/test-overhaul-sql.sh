#!/usr/bin/env bash
# Rehearses the nine lots of docs/security/overhaul-2026-12-21 on a THROWAWAY local PostgreSQL cluster. Never production.
# For each lot: preflight, apply, verify (no FAIL), a second apply must be refused, rollback, apply again, verify. Then the behaviour
# test supabase/tests/overhaul_2026_12_21.sql, and lot S6/S7 once more on a database where the company tables already exist.
# Needs initdb, pg_ctl and psql. Usage: PG_BIN=/usr/bin scripts/test-overhaul-sql.sh
set -euo pipefail
cd "$(dirname "$0")/.."
BIN="${PG_BIN:-/usr/lib/postgresql/16/bin}"
[ -x "$BIN/initdb" ] || { echo "PostgreSQL server binaries not found in $BIN (set PG_BIN)"; exit 2; }
ROOT="$(mktemp -d)"; PORT="${PGPORT_TEST:-54349}"; PACK=docs/security/overhaul-2026-12-21
RUN=""; if [ "$(id -u)" = "0" ]; then U="${PG_OS_USER:-postgres}"; chown "$U" "$ROOT"; RUN="runuser -u $U --"; fi
cleanup() { $RUN "$BIN/pg_ctl" -D "$ROOT/data" -m immediate stop >/dev/null 2>&1 || true; rm -rf "$ROOT"; }
trap cleanup EXIT
$RUN "$BIN/initdb" -D "$ROOT/data" -A trust -U postgres >/dev/null
$RUN "$BIN/pg_ctl" -D "$ROOT/data" -o "-p $PORT -k $ROOT -c listen_addresses=''" -l "$ROOT/log" -w start >/dev/null
export PGHOST="$ROOT" PGPORT="$PORT" PGUSER=postgres
run() { psql -v ON_ERROR_STOP=1 -q -At -f "$1" 2>&1 | grep -vE '^(psql:.*NOTICE|NOTICE)' || true; [ "${PIPESTATUS[0]}" = "0" ] || { echo "FAILED: $1"; exit 1; }; }
ok() { out="$(psql -v ON_ERROR_STOP=1 -q -At -f "$1" 2>&1)" || { echo "$out"; echo "FAILED to run: $1"; exit 1; }; }
verify() { ok "$1"; if echo "$out" | grep -q 'FAIL'; then echo "$out"; echo "FAILED verify: $1"; exit 1; fi; }
refused() { if psql -v ON_ERROR_STOP=1 -q -At -f "$1" >/dev/null 2>&1; then echo "FAILED: a second run of $1 was not refused"; exit 1; fi; }
cycle() { ok "$1/01_preflight.sql"; ok "$1/02_apply.sql"; verify "$1/03_verify.sql"; refused "$1/02_apply.sql"; ok "$1/04_rollback.sql"; ok "$1/02_apply.sql"; verify "$1/03_verify.sql"; echo "lot ok: $(basename "$1")"; }

psql -q -d postgres -c "create database overhaul_a" -c "create database overhaul_b" >/dev/null
export PGDATABASE=overhaul_a
ok supabase/tests/overhaul_2026_12_21_fixture.sql
for lot in "$PACK"/S*/; do cycle "${lot%/}"; done
psql -v ON_ERROR_STOP=1 -q -At -f supabase/tests/overhaul_2026_12_21.sql 2>&1 | grep -vE '^(psql:.*NOTICE|NOTICE)'

# Second database: the company tables already exist (repository migration 20260912130000). S6 must keep them and add the plan only.
export PGDATABASE=overhaul_b
ok supabase/tests/overhaul_2026_12_21_fixture.sql
ok supabase/migrations/20260912130000_minimal_org_workspace_layer.sql
cycle "$PACK/S6_company_workspace_and_plan"; cycle "$PACK/S7_company_usage_counters"; cycle "$PACK/S8_partner_commission_ledger"
kept="$(psql -q -At -c "select definition from public.overhaul_sql_backup where lot = 'S6' and object = 'company tables'")"
[ "$kept" = "kept" ] || { echo "FAILED: S6 did not keep the existing company tables"; exit 1; }
echo "ALL OVERHAUL REHEARSALS PASSED"
