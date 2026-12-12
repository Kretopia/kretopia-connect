#!/usr/bin/env bash
# Runs docs/security/MANAGER_V2_TEST.sql and MANAGER_V2_JOBS_TEST.sql (behaviour + cross-tenant tests of MANAGER_V2_PASTE.sql) on a THROWAWAY local PostgreSQL cluster.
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
# Each test file gets its own database: they stub the same roles and tables.
for FILE in docs/security/MANAGER_V2_TEST.sql docs/security/MANAGER_V2_JOBS_TEST.sql; do
  DB="mv2_$(basename "$FILE" .sql | tr 'A-Z' 'a-z')"
  psql -q -d postgres -c "create database $DB" >/dev/null
  OUT="$(psql -v ON_ERROR_STOP=1 -q -d "$DB" -f "$FILE" 2>&1 | grep -v NOTICE || true)"
  echo "== $FILE"
  echo "$OUT" | grep -E "FAIL|passed|^ +[0-9]+ \|" || true
  echo "$OUT" | grep -qE "^ +[0-9]+ \| +0$" || { echo "MANAGER V2 SQL TESTS FAILED ($FILE)"; echo "$OUT" | tail -30; exit 1; }
done
echo "MANAGER V2 SQL TESTS PASSED"
