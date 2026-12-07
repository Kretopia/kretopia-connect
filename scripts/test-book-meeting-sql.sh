#!/usr/bin/env bash
# Local-only checks of two review-only migrations: the talent referral policy, and the book-meeting slot index on a throwaway PostgreSQL 16: the unique index, then a real two-session race.
set -euo pipefail
cd "$(dirname "$0")/.."
BIN="${PG_BIN:-/usr/lib/postgresql/16/bin}"
[ -x "$BIN/initdb" ] || { echo "PostgreSQL server binaries not found in $BIN (set PG_BIN)"; exit 2; }
ROOT="$(mktemp -d)"; PORT="${PGPORT_TEST:-54331}"
RUN=""; if [ "$(id -u)" = "0" ]; then chown postgres "$ROOT"; RUN="runuser -u postgres --"; fi
cleanup() { $RUN "$BIN/pg_ctl" -D "$ROOT/data" -m immediate stop >/dev/null 2>&1 || true; rm -rf "$ROOT"; }
trap cleanup EXIT
$RUN "$BIN/initdb" -D "$ROOT/data" -A trust -U postgres >/dev/null
$RUN "$BIN/pg_ctl" -D "$ROOT/data" -o "-p $PORT -k $ROOT -c listen_addresses=''" -l "$ROOT/log" -w start >/dev/null
export PGHOST="$ROOT" PGPORT="$PORT" PGUSER=postgres
psql -q -d postgres -c "create database meeting_test" >/dev/null
export PGDATABASE=meeting_test
psql -v ON_ERROR_STOP=1 -q -f supabase/tests/book_meeting_race.sql 2>&1 | grep -vE '^(psql:.*NOTICE|NOTICE)'
psql -v ON_ERROR_STOP=1 -q -c "create database referral_test" >/dev/null
PGDATABASE=referral_test psql -v ON_ERROR_STOP=1 -q -f supabase/tests/talent_referrals.sql 2>&1 | grep -vE '^(psql:.*NOTICE|NOTICE)'
echo "-- parallel race: two guests book the same slot at the same moment"
psql -q -c "delete from public.meetings"
book() { psql -At -v ON_ERROR_STOP=0 -c "begin; select pg_sleep(0.3); insert into public.meetings (host_id, source, scheduled_for) values ('00000000-0000-0000-0000-0000000000b1', 'profile', '2026-12-15 03:00+00'); select pg_sleep(1); commit;" >"$ROOT/$1.out" 2>&1 || true; }
book a & book b & wait
WON=$(cat "$ROOT/a.out" "$ROOT/b.out" | grep -c "INSERT 0 1" || true)
LOST=$(cat "$ROOT/a.out" "$ROOT/b.out" | grep -c "unique" || true)
ROWS=$(psql -Atc "select count(*) from public.meetings")
[ "$WON" = "1" ] && [ "$LOST" = "1" ] && [ "$ROWS" = "1" ] || { echo "MEETING RACE CHECK FAILED"; cat "$ROOT/a.out" "$ROOT/b.out"; exit 1; }
echo "MEETING RACE CHECK PASSED: exactly one guest got the slot"
echo "-- parallel race: two guests book OVERLAPPING (different) starts at the same moment"
psql -q -c "delete from public.meetings"
overlap() { psql -At -v ON_ERROR_STOP=0 -c "begin; select pg_sleep(0.3); insert into public.meetings (host_id, source, scheduled_for, scheduled_end) values ('00000000-0000-0000-0000-0000000000b1', 'profile', '$2', '$3'); select pg_sleep(1); commit;" >"$ROOT/$1.out" 2>&1 || true; }
overlap c '2026-12-15 03:00+00' '2026-12-15 03:30+00' & overlap d '2026-12-15 03:15+00' '2026-12-15 03:45+00' & wait
OWON=$(cat "$ROOT/c.out" "$ROOT/d.out" | grep -c "INSERT 0 1" || true)
OLOST=$(cat "$ROOT/c.out" "$ROOT/d.out" | grep -c "conflicting key\|exclusion" || true)
OROWS=$(psql -Atc "select count(*) from public.meetings")
[ "$OWON" = "1" ] && [ "$OLOST" = "1" ] && [ "$OROWS" = "1" ] || { echo "OVERLAP RACE CHECK FAILED"; cat "$ROOT/c.out" "$ROOT/d.out"; exit 1; }
echo "OVERLAP RACE CHECK PASSED: exactly one of two overlapping bookings won"
