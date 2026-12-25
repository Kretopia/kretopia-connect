#!/usr/bin/env bash
# Runs supabase/tests/bulk_email_safeguards.sql (the bulk-email safeguards migration) on a THROWAWAY local PostgreSQL cluster. Never production.
# Needs the PostgreSQL 16 server binaries (initdb, pg_ctl) and psql. Usage: scripts/test-bulk-email-sql.sh   (MIGRATION=<file> points it at another copy of the migration, used for mutation checks)
set -euo pipefail
cd "$(dirname "$0")/.."
BIN="${PG_BIN:-/usr/lib/postgresql/16/bin}"
[ -x "$BIN/initdb" ] || { echo "PostgreSQL server binaries not found in $BIN (set PG_BIN)"; exit 2; }
ROOT="$(mktemp -d)"; PORT="${PGPORT_TEST:-54343}"
RUN=""; if [ "$(id -u)" = "0" ]; then chown postgres "$ROOT"; RUN="runuser -u postgres --"; fi
cleanup() { $RUN "$BIN/pg_ctl" -D "$ROOT/data" -m immediate stop >/dev/null 2>&1 || true; rm -rf "$ROOT"; }
trap cleanup EXIT
$RUN "$BIN/initdb" -D "$ROOT/data" -A trust -U postgres >/dev/null
$RUN "$BIN/pg_ctl" -D "$ROOT/data" -o "-p $PORT -k $ROOT -c listen_addresses=''" -l "$ROOT/log" -w start >/dev/null
export PGHOST="$ROOT" PGPORT="$PORT" PGUSER=postgres
psql -q -d postgres -c "create database be_test" >/dev/null
export PGDATABASE=be_test
psql -v ON_ERROR_STOP=1 -q -At -v migration="${MIGRATION:-supabase/migrations/20261222100000_bulk_email_safeguards.sql}" -v direct="${DIRECT:-supabase/migrations/20261225120000_bulk_direct_senders.sql}" \
  -f supabase/tests/bulk_email_safeguards.sql -f supabase/tests/bulk_direct_senders.sql 2>&1 | grep -vE '^(psql:.*NOTICE|NOTICE)'
