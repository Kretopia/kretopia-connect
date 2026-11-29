#!/usr/bin/env bash
# Runs the activation-code migration against a throw-away local PostgreSQL (no Supabase, no network, nothing remote) and checks the
# scenarios the app relies on. Usage: bash scripts/see-awards/activation-sql-test.sh   (needs PostgreSQL 14+ binaries; as root it runs as `postgres`)
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
MIG="$ROOT/supabase/migrations/20261129100000_see_awards_activation_codes.sql"
BIN="$(ls -d /usr/lib/postgresql/*/bin | sort -V | tail -1)"
DIR="$(mktemp -d /tmp/act-pg.XXXXXX)"; chmod 777 "$DIR"
RUN=""; [ "$(id -u)" = "0" ] && RUN="runuser -u postgres --"
PORT=55432
cleanup() { $RUN "$BIN/pg_ctl" -D "$DIR/data" -m immediate stop >/dev/null 2>&1 || true; rm -rf "$DIR"; }
trap cleanup EXIT
$RUN "$BIN/initdb" -D "$DIR/data" -A trust -U postgres >/dev/null
$RUN "$BIN/pg_ctl" -D "$DIR/data" -o "-p $PORT -k $DIR -c listen_addresses=''" -l "$DIR/log" -w start >/dev/null
psqlc() { $RUN psql -h "$DIR" -p $PORT -U postgres -d t -v ON_ERROR_STOP=1 -q -t -A "$@"; }
$RUN psql -h "$DIR" -p $PORT -U postgres -d postgres -q -c "CREATE DATABASE t" >/dev/null
psqlc <<'SQL'
CREATE ROLE anon NOLOGIN; CREATE ROLE authenticated NOLOGIN; CREATE ROLE service_role NOLOGIN BYPASSRLS;
CREATE SCHEMA auth; CREATE SCHEMA extensions;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
CREATE TABLE public.profiles (user_id uuid PRIMARY KEY, subscription_tier text DEFAULT 'free', subscription_status text DEFAULT 'none',
  subscription_product_id text, subscription_end_date timestamptz, stripe_customer_id text);
GRANT USAGE ON SCHEMA public, auth TO anon, authenticated, service_role;
SQL
psqlc -f "$MIG" >/dev/null
psqlc -f "$MIG" >/dev/null   # idempotent: a second paste changes nothing

U1=11111111-1111-1111-1111-111111111111; U2=22222222-2222-2222-2222-222222222222; U3=33333333-3333-3333-3333-333333333333; U4=44444444-4444-4444-4444-444444444444; U5=55555555-5555-5555-5555-555555555555
psqlc <<SQL
INSERT INTO public.profiles (user_id, subscription_tier, subscription_status, subscription_product_id, stripe_customer_id) VALUES
  ('$U1','free','none',NULL,NULL), ('$U2','free','none',NULL,NULL), ('$U3','pro','active','prod_stripe','cus_x'),
  ('$U4','free','none',NULL,NULL), ('$U5','founder','active',NULL,NULL);
-- hashes only, as in the real seed: sha256 of the normalised code
INSERT INTO public.activation_codes (code_hash, tier, duration_days, category_label, expires_at) VALUES
  (encode(extensions.digest('AAAABBBBCCCC','sha256'),'hex'), 'pro', 365, 'Best Venue', now() + interval '10 days'),
  (encode(extensions.digest('DDDDEEEEFFFF','sha256'),'hex'), 'pro', 365, 'Expired', now() - interval '1 day'),
  (encode(extensions.digest('GGGGHHHHJJJJ','sha256'),'hex'), 'pro', 365, 'Race', now() + interval '10 days'),
  (encode(extensions.digest('KKKKLLLLMMMM','sha256'),'hex'), 'pro', 365, 'Paid', now() + interval '10 days'),
  (encode(extensions.digest('NNNNPPPPQQQQ','sha256'),'hex'), 'pro', 90,  'Nominee', now() + interval '10 days'),
  (encode(extensions.digest('RRRRSSSSTTTT','sha256'),'hex'), 'pro', 365, 'Founder', now() + interval '10 days');
UPDATE public.activation_codes SET code_type = 'nominee', max_uses = 5 WHERE category_label = 'Nominee';
SQL
as_user() { local u="$1"; shift; psqlc -c "SET ROLE authenticated; SELECT set_config('request.jwt.claim.sub','$u',false); $*" | tail -1; }
fail() { echo "FAIL: $*"; exit 1; }
expect() { local label="$1" got="$2" want="$3"; if echo "$got" | grep -q "$want"; then echo "ok   $label"; else fail "$label (got: $got, wanted: $want)"; fi; }

# 1. unauthenticated redeem is blocked (no uid), and anon cannot even call it
OUT=$(psqlc -c "SET ROLE authenticated; SELECT set_config('request.jwt.claim.sub','',false); SELECT public.redeem_activation_code('AAAA-BBBB-CCCC')" 2>&1 || true); expect "unauthenticated redeem blocked" "$OUT" "not_authenticated"
OUT=$(psqlc -c "SET ROLE anon; SELECT public.redeem_activation_code('AAAA-BBBB-CCCC')" 2>&1 || true); expect "anon cannot execute" "$OUT" "permission denied"
# 2. valid redeem (typed with dashes and lowercase), visible expiry, profile updated
OUT=$(as_user $U1 "SELECT public.redeem_activation_code('aaaa bbbb-cccc')"); expect "valid redeem" "$OUT" '"ok": true'; expect "category kept" "$OUT" 'Best Venue'
OUT=$(psqlc -c "SELECT subscription_tier||'|'||subscription_status||'|'||subscription_product_id||'|'||(subscription_end_date > now() + interval '364 days')::text FROM public.profiles WHERE user_id='$U1'"); expect "profile granted for the duration" "$OUT" "pro|active|activation:winner|true"
# 3. double redeem by the same member is idempotent; by another member it is refused with the generic error
OUT=$(as_user $U1 "SELECT public.redeem_activation_code('AAAABBBBCCCC')"); expect "same member again = same answer" "$OUT" '"already": true'
OUT=$(as_user $U2 "SELECT public.redeem_activation_code('AAAABBBBCCCC')"); expect "second member refused (generic)" "$OUT" 'invalid_code'
OUT=$(psqlc -c "SELECT (SELECT uses_count FROM public.activation_codes WHERE category_label='Best Venue')||'|'||(SELECT count(*) FROM public.activation_redemptions)" ); expect "one use, one redemption" "$OUT" "1|1"
# 4. expired and wrong codes look identical to the client
OUT=$(as_user $U2 "SELECT public.redeem_activation_code('DDDDEEEEFFFF')"); expect "expired code generic" "$OUT" 'invalid_code'
OUT=$(as_user $U2 "SELECT public.redeem_activation_code('ZZZZZZZZZZZZ')"); expect "wrong code generic" "$OUT" 'invalid_code'
OUT=$(as_user $U2 "SELECT public.redeem_activation_code('short')"); expect "malformed code generic" "$OUT" 'invalid_code'
# 5. existing paid plan: skipped, and the code is NOT consumed
OUT=$(as_user $U3 "SELECT public.redeem_activation_code('KKKKLLLLMMMM')"); expect "paid plan skipped" "$OUT" 'already_subscribed'
OUT=$(psqlc -c "SELECT uses_count FROM public.activation_codes WHERE category_label='Paid'"); expect "code kept for later" "$OUT" "^0$"
OUT=$(psqlc -c "SELECT subscription_product_id FROM public.profiles WHERE user_id='$U3'"); expect "paid profile untouched" "$OUT" "prod_stripe"
OUT=$(as_user $U5 "SELECT public.redeem_activation_code('RRRRSSSSTTTT')"); expect "founder skipped" "$OUT" 'already_subscribed'
# 6. nominee path is off by default, and works when the setting is turned on
OUT=$(as_user $U4 "SELECT public.redeem_activation_code('NNNNPPPPQQQQ')"); expect "nominee OFF by default (generic)" "$OUT" 'invalid_code'
psqlc -c "UPDATE public.activation_settings SET value='true' WHERE key='nominee_enabled'" >/dev/null
OUT=$(as_user $U4 "SELECT public.redeem_activation_code('NNNNPPPPQQQQ')"); expect "nominee ON" "$OUT" '"code_type": "nominee"'
# 7. concurrent redeem of one single-use code yields exactly one grant
(psqlc -c "SET ROLE authenticated; SELECT set_config('request.jwt.claim.sub','$U1',false); BEGIN; SELECT public.redeem_activation_code('GGGGHHHHJJJJ'); SELECT pg_sleep(2); COMMIT;" >/dev/null) &
sleep 0.7
OUT=$(as_user $U2 "SELECT public.redeem_activation_code('GGGGHHHHJJJJ')"); wait
expect "second concurrent caller refused" "$OUT" 'invalid_code'
OUT=$(psqlc -c "SELECT (SELECT uses_count FROM public.activation_codes WHERE category_label='Race')||'|'||(SELECT count(*) FROM public.activation_redemptions r JOIN public.activation_codes c ON c.id=r.code_id WHERE c.category_label='Race')||'|'||(SELECT subscription_tier FROM public.profiles WHERE user_id='$U2')"); expect "exactly one grant under concurrency" "$OUT" "1|1|free"
# 8. rate limit: the 9th call in 15 minutes is refused, even for a valid code
for i in 1 2 3 4 5 6 7 8; do as_user $U4 "SELECT public.redeem_activation_code('WRONGWRONG0$i')" >/dev/null; done
OUT=$(as_user $U4 "SELECT public.redeem_activation_code('AAAABBBBCCCC')"); expect "rate limited" "$OUT" 'rate_limited'
# 9. nothing leaks: clients cannot read the tables; the audit holds outcomes, never a code
OUT=$(psqlc -c "SET ROLE authenticated; SELECT count(*) FROM public.activation_codes" 2>&1 || true); expect "codes table unreadable by members" "$OUT" "permission denied\|^0$"
OUT=$(psqlc -c "SELECT count(*) FROM public.activation_attempts WHERE outcome IN ('redeemed','repeat','invalid_format','unknown_code','unusable_code','already_subscribed')"); [ "$OUT" -gt 5 ] && echo "ok   audit rows written ($OUT)" || fail "audit rows"
# 10. expiry sweep ends a lapsed grant and never touches a billed member
psqlc -c "UPDATE public.profiles SET subscription_end_date = now() - interval '1 day' WHERE user_id IN ('$U1','$U3')" >/dev/null
OUT=$(psqlc -c "SELECT public.expire_activation_grants()"); expect "one lapsed grant ended" "$OUT" "^1$"
OUT=$(psqlc -c "SELECT subscription_tier FROM public.profiles WHERE user_id='$U1'"); expect "lapsed member back to free" "$OUT" "^free$"
OUT=$(psqlc -c "SELECT subscription_tier FROM public.profiles WHERE user_id='$U3'"); expect "billed member untouched" "$OUT" "^pro$"
OUT=$(psqlc -c "SET ROLE authenticated; SELECT public.expire_activation_grants()" 2>&1 || true); expect "members cannot run the sweep" "$OUT" "permission denied"
echo "ALL ACTIVATION SQL CHECKS PASSED"
