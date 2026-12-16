#!/usr/bin/env bash
# Runs the Founding Circle core SQL behaviour tests on a THROWAWAY local PostgreSQL cluster (never production, never a shared database):
#   1. supabase/tests/founding_circle.sql  (state machine, clocks, capacity, permissions, RLS, audit log, review console)
#   2. three real parallel races: the last number (exactly one winner), one candidate awarded twice at once (exactly one number),
#      and the last cohort place (exactly one invitation).
# Needs the PostgreSQL 16 server binaries (initdb, pg_ctl) and psql. Usage: scripts/test-founding-circle-sql.sh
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
psql -q -d postgres -c "create database fc_test" >/dev/null
export PGDATABASE=fc_test
psql -v ON_ERROR_STOP=1 -q -At -f supabase/tests/founding_circle.sql 2>&1 | grep -vE '^(psql:.*NOTICE|NOTICE)'

ctx() { psql -Atc "select v from public.fc_test_ctx where k='$1'"; }
S1=$(ctx staff); S2=$(ctx staff2)
as_staff() { # $1 uid, $2 sql, $3 outfile
  psql -At -v ON_ERROR_STOP=0 -c "begin; select set_config('app.uid', '$1', true); set local role authenticated; $2 select pg_sleep(1); commit;" >"$ROOT/$3.out" 2>&1 || true
}

echo "-- parallel race 1: two reviewers award two different candidates at the same moment, ONE number left"
A=$(ctx r1a); B=$(ctx r1b)
as_staff "$S1" "select public.fc_award('$A');" a & as_staff "$S2" "select public.fc_award('$B');" b & wait
WON=$(cat "$ROOT/a.out" "$ROOT/b.out" | grep -c '"member_no"' || true)
LOST=$(cat "$ROOT/a.out" "$ROOT/b.out" | grep -c 'fc_capacity_exhausted' || true)
ROWS=$(psql -Atc "select count(*) from public.fc_memberships where candidate_id in ('$A','$B')")
CAP=$(psql -Atc "select last_issued || '/' || lifetime_cap from public.fc_capacity")
echo "won=$WON lost_with_capacity_exhausted=$LOST memberships=$ROWS counter=$CAP"
[ "$WON" = "1" ] && [ "$LOST" = "1" ] && [ "$ROWS" = "1" ] && [ "$CAP" = "500/500" ] || { echo "RACE 1 FAILED"; cat "$ROOT/a.out" "$ROOT/b.out"; exit 1; }
LEFT=$(psql -Atc "select count(*) from public.fc_candidates where id in ('$A','$B') and state = 'in_review'")
[ "$LEFT" = "1" ] || { echo "RACE 1 FAILED: the loser must still be in review"; exit 1; }
echo "RACE 1 PASSED: exactly one winner for the last number (500), the loser kept their place in review"

echo "-- parallel race 2: the same candidate is awarded by two reviewers at once"
psql -q -c "update public.fc_capacity set last_issued = 10" >/dev/null
C=$(ctx r2)
as_staff "$S1" "select public.fc_award('$C');" c & as_staff "$S2" "select public.fc_award('$C');" d & wait
WON=$(cat "$ROOT/c.out" "$ROOT/d.out" | grep -c '"member_no"' || true)
LOST=$(cat "$ROOT/c.out" "$ROOT/d.out" | grep -c 'fc_illegal_transition' || true)
ROWS=$(psql -Atc "select count(*) from public.fc_memberships where candidate_id = '$C'")
CAP=$(psql -Atc "select last_issued from public.fc_capacity")
echo "won=$WON lost=$LOST memberships=$ROWS counter=$CAP"
[ "$WON" = "1" ] && [ "$LOST" = "1" ] && [ "$ROWS" = "1" ] && [ "$CAP" = "11" ] || { echo "RACE 2 FAILED"; cat "$ROOT/c.out" "$ROOT/d.out"; exit 1; }
echo "RACE 2 PASSED: one award, one number consumed"

echo "-- parallel race 3: two invitations for the last place of a cohort"
I1=$(ctx i1); I2=$(ctx i2)
as_staff "$S1" "select public.fc_staff_transition('$I1', 'invited');" e & as_staff "$S2" "select public.fc_staff_transition('$I2', 'invited');" f & wait
WON=$(cat "$ROOT/e.out" "$ROOT/f.out" | grep -c '"state": "invited"' || true)
LOST=$(cat "$ROOT/e.out" "$ROOT/f.out" | grep -c 'fc_cohort_full' || true)
HELD=$(psql -Atc "select count(*) from public.fc_candidates where cohort_id = 'cohort-race' and state = 'invited'")
echo "won=$WON lost=$LOST held=$HELD"
[ "$WON" = "1" ] && [ "$LOST" = "1" ] && [ "$HELD" = "1" ] || { echo "RACE 3 FAILED"; cat "$ROOT/e.out" "$ROOT/f.out"; exit 1; }
echo "RACE 3 PASSED: exactly one invitation took the last place"

echo "-- parallel race 4: two email runs claim the same approved audience at the same moment"
N=$(psql -Atc "set local role service_role; select (public.fc_email_plan('fc-update-passport', 1)->'totals'->>'would_send')" 2>&1 | tail -1)
[ "$N" -ge 1 ] 2>/dev/null || { echo "RACE 4 FAILED: no eligible people to claim ($N)"; exit 1; }
as_claim() { # $1 outfile
  psql -At -v ON_ERROR_STOP=0 -c "begin; set local role service_role; select public.fc_email_claim_batch('fc-update-passport', $N)::jsonb->>'claimed'; select pg_sleep(1); commit;" >"$ROOT/$1.out" 2>&1 || true
}
as_claim g & as_claim h & wait
WON=$(cat "$ROOT/g.out" "$ROOT/h.out" | grep -cx "$N" || true)
LOST=$(cat "$ROOT/g.out" "$ROOT/h.out" | grep -c 'fc_count_mismatch' || true)
CLAIMS=$(psql -Atc "select count(*) from public.fc_email_claims")
echo "approved=$N won=$WON lost_with_count_mismatch=$LOST claims=$CLAIMS"
[ "$WON" = "1" ] && [ "$LOST" = "1" ] && [ "$CLAIMS" = "$N" ] || { echo "RACE 4 FAILED"; cat "$ROOT/g.out" "$ROOT/h.out"; exit 1; }
echo "RACE 4 PASSED: one run claimed the approved people once, the other claimed nobody"
echo "ALL FOUNDING CIRCLE SQL CHECKS AND RACES PASSED"
