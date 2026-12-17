#!/usr/bin/env bash
# Runs supabase/tests/kreto_proposal_events.sql (the Kreto proposal events migration (P9)) on a THROWAWAY local PostgreSQL cluster. Never production.
# Needs the PostgreSQL 16 server binaries (initdb, pg_ctl) and psql. Usage: scripts/test-kreto-events-sql.sh
set -euo pipefail
cd "$(dirname "$0")/.."
BIN="${PG_BIN:-/usr/lib/postgresql/16/bin}"
[ -x "$BIN/initdb" ] || { echo "PostgreSQL server binaries not found in $BIN (set PG_BIN)"; exit 2; }
ROOT="$(mktemp -d)"; PORT="${PGPORT_TEST:-54342}"
RUN=""; if [ "$(id -u)" = "0" ]; then chown postgres "$ROOT"; RUN="runuser -u postgres --"; fi
cleanup() { $RUN "$BIN/pg_ctl" -D "$ROOT/data" -m immediate stop >/dev/null 2>&1 || true; rm -rf "$ROOT"; }
trap cleanup EXIT
$RUN "$BIN/initdb" -D "$ROOT/data" -A trust -U postgres >/dev/null
$RUN "$BIN/pg_ctl" -D "$ROOT/data" -o "-p $PORT -k $ROOT -c listen_addresses=''" -l "$ROOT/log" -w start >/dev/null
export PGHOST="$ROOT" PGPORT="$PORT" PGUSER=postgres
psql -q -d postgres -c "create database ke_test" >/dev/null
export PGDATABASE=ke_test
psql -v ON_ERROR_STOP=1 -q -At -f supabase/tests/kreto_proposal_events.sql 2>&1 | grep -vE '^(psql:.*NOTICE|NOTICE)'
