#!/usr/bin/env bash
# Runs the service-booking SQL behaviour tests on a THROWAWAY local PostgreSQL cluster (never production, never a shared database):
#   1. supabase/tests/service_booking.sql  (state machines, RLS, ledger, collisions, reschedule, expiry)
#   2. a real parallel race: two sessions hold overlapping slots at the same moment; exactly one must win.
#   3. supabase/tests/service_booking_guest.sql (guest access) and a parallel race of two guests on one slot.
#   4. supabase/tests/service_booking_studio.sql (the professional's Studio workflow and the client's payment claim).
#   5. supabase/tests/service_booking_trust.sql (reviews and credits through the guest page, the plan limits and the 30-day trial).
# Needs the PostgreSQL 16 server binaries (initdb, pg_ctl) and psql. Usage: scripts/test-booking-sql.sh
set -euo pipefail
cd "$(dirname "$0")/.."
BIN="${PG_BIN:-/usr/lib/postgresql/16/bin}"
[ -x "$BIN/initdb" ] || { echo "PostgreSQL server binaries not found in $BIN (set PG_BIN)"; exit 2; }
ROOT="$(mktemp -d)"; PORT="${PGPORT_TEST:-54329}"
RUN=""; if [ "$(id -u)" = "0" ]; then chown postgres "$ROOT"; RUN="runuser -u postgres --"; fi
cleanup() { $RUN "$BIN/pg_ctl" -D "$ROOT/data" -m immediate stop >/dev/null 2>&1 || true; rm -rf "$ROOT"; }
trap cleanup EXIT
$RUN "$BIN/initdb" -D "$ROOT/data" -A trust -U postgres >/dev/null
$RUN "$BIN/pg_ctl" -D "$ROOT/data" -o "-p $PORT -k $ROOT -c listen_addresses=''" -l "$ROOT/log" -w start >/dev/null
export PGHOST="$ROOT" PGPORT="$PORT" PGUSER=postgres
psql -q -d postgres -c "create database booking_test" -c "create database booking_guest_test" -c "create database booking_studio_test" -c "create database booking_trust_test" >/dev/null
export PGDATABASE=booking_test
psql -v ON_ERROR_STOP=1 -q -At -f supabase/tests/service_booking.sql 2>&1 | grep -vE '^(psql:.*NOTICE|NOTICE)'
export PGDATABASE=booking_guest_test
psql -v ON_ERROR_STOP=1 -q -At -f supabase/tests/service_booking_guest.sql 2>&1 | grep -vE '^(psql:.*NOTICE|NOTICE)'
export PGDATABASE=booking_studio_test
psql -v ON_ERROR_STOP=1 -q -f supabase/tests/service_booking_studio.sql 2>&1 | grep -vE '^(psql:.*NOTICE|NOTICE)'
export PGDATABASE=booking_trust_test
psql -v ON_ERROR_STOP=1 -q -f supabase/tests/service_booking_trust.sql 2>&1 | grep -vE '^(psql:.*NOTICE|NOTICE)'
export PGDATABASE=booking_test

echo "-- parallel race: two holds on overlapping slots at the same moment"
S1=$(psql -Atc "select v from race_ctx where k='s1'"); S2=$(psql -Atc "select v from race_ctx where k='s2'")
OWNER=00000000-0000-0000-0000-00000000000a
hold() { psql -At -v ON_ERROR_STOP=0 -c "begin; set local role service_role; select public.booking_hold_session('$OWNER', '$1'); select pg_sleep(1); commit;" >"$ROOT/$2.out" 2>&1 || true; }
hold "$S1" a & hold "$S2" b & wait
WON=$(cat "$ROOT/a.out" "$ROOT/b.out" | grep -c -E '^[0-9a-f]{8}-[0-9a-f-]{27}$' || true)
LOST=$(cat "$ROOT/a.out" "$ROOT/b.out" | grep -c 'slot_taken' || true)
HELD=$(psql -Atc "select count(*) from booking_sessions where id in ('$S1','$S2') and status = 'HELD'")
echo "won=$WON lost_with_slot_taken=$LOST held_rows=$HELD"
[ "$WON" = "1" ] && [ "$LOST" = "1" ] && [ "$HELD" = "1" ] || { echo "RACE CHECK FAILED"; cat "$ROOT/a.out" "$ROOT/b.out"; exit 1; }
echo "RACE CHECK PASSED: exactly one hold won"

echo "-- parallel race: two verified guests book the same slot at the same moment"
export PGDATABASE=booking_guest_test
SLOT=$(psql -Atc "select v from race_ctx where k='slot'")
guest() { psql -At -v ON_ERROR_STOP=0 -c "select public.booking_guest_create_fixed('$1', '$OWNER', 'fine-line-flash', 'a2000000-0000-0000-0000-000000000001', '$SLOT'::timestamptz, true, '$2');" >"$ROOT/$3.out" 2>&1 || true; }
guest tok-race1-iiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiii idem-race-0001 g1 & guest tok-race2-jjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjj idem-race-0002 g2 & wait
GWON=$(cat "$ROOT/g1.out" "$ROOT/g2.out" | grep -c '"project_id"' || true)
GLOST=$(cat "$ROOT/g1.out" "$ROOT/g2.out" | grep -cE 'slot_taken|slot_not_offered' || true)
GHELD=$(psql -Atc "select count(*) from booking_sessions where status = 'HELD' and start_at = '$SLOT'::timestamptz")
GPROJ=$(psql -Atc "select count(*) from booking_projects where idempotency_key like 'idem-race-%'")
echo "won=$GWON lost=$GLOST held_rows=$GHELD projects=$GPROJ"
[ "$GWON" = "1" ] && [ "$GLOST" = "1" ] && [ "$GHELD" = "1" ] && [ "$GPROJ" = "1" ] || { echo "GUEST RACE CHECK FAILED"; cat "$ROOT/g1.out" "$ROOT/g2.out"; exit 1; }
echo "GUEST RACE CHECK PASSED: exactly one guest got the slot and the loser left nothing behind"
