#!/usr/bin/env bash
# Runs docs/security/MANAGER_V2_TEST.sql (behaviour + cross-tenant tests of MANAGER_V2_PASTE.sql) on a THROWAWAY local PostgreSQL cluster.
# Never production, never a shared database. Needs the PostgreSQL 16 server binaries and psql. Usage: scripts/test-manager-v2-sql.sh
# Exit code 1 when any case fails.
set -euo pipefail
cd "$(dirname "$0")/.."
BIN="${PG_BIN:-/usr/lib/postgresql/16/bin}"
[ -x "$BIN/initdb" ] || { echo "PostgreSQL server binaries not found in $BIN (set PG_BIN)"; exit 2; }
ROOT="$(mktemp -d)"; PORT="${PGPORT_TEST:-54391}"
RUN=""; if [ "$(id -u)" = "0" ]; then chown postgres "$ROOT"; RUN="runuser -u postgres --"; fi
cleanup() { $RUN "$BIN/pg_ctl" -D "$ROOT/data" -m immediate stop >/dev/null 2>&1 || true; rm -rf "$ROOT"; }
trap cleanup EXIT
$RUN "$BIN/initdb" -D "$ROOT/data" -A trust -U postgres >/dev/null
$RUN "$BIN/pg_ctl" -D "$ROOT/data" -o "-p $PORT -k $ROOT -c listen_addresses=''" -l "$ROOT/log" -w start >/dev/null
export PGHOST="$ROOT" PGPORT="$PORT" PGUSER=postgres
psql -q -d postgres -c "create database manager_v2_test" >/dev/null
OUT="$(psql -v ON_ERROR_STOP=1 -q -d manager_v2_test -f docs/security/MANAGER_V2_TEST.sql 2>&1 | grep -v 'NOTICE')"
echo "$OUT" | grep -E "FAIL|passed|^ +[0-9]+ \|" || true
echo "$OUT" | grep -qE "^ +[0-9]+ \| +0$" || { echo "MANAGER V2 SQL TESTS FAILED"; echo "$OUT" | tail -30; exit 1; }
echo "MANAGER V2 SQL TESTS PASSED"
