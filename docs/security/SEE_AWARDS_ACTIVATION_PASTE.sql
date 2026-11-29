-- SEE Events Bali Awards: printed-card activation codes (additive; NOT applied remotely: the CEO approves it).
-- A winner scans a printed QR, signs up or in, and redeems a single-use code for a fixed-length plan. No payment, no auto-renew.
-- Only the SHA-256 of a code is stored. Everything happens in one SECURITY DEFINER function so a grant, its audit row and the code's use
-- count change together or not at all. Rollback: docs/security/SEE_AWARDS_ACTIVATION_ROLLBACK.sql.

CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA extensions;

CREATE TABLE IF NOT EXISTS public.activation_codes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code_hash text NOT NULL UNIQUE,                       -- sha256 hex of the normalised 12-character code; the code itself is never stored
  code_type text NOT NULL DEFAULT 'winner' CHECK (code_type IN ('winner', 'nominee')),
  tier text NOT NULL CHECK (tier IN ('pro', 'creator_pro', 'brand_pro', 'brand_enterprise')),
  duration_days integer NOT NULL CHECK (duration_days BETWEEN 1 AND 800),
  category_label text,
  max_uses integer NOT NULL DEFAULT 1 CHECK (max_uses >= 1),
  uses_count integer NOT NULL DEFAULT 0 CHECK (uses_count >= 0),
  expires_at timestamptz NOT NULL,                      -- the code must be redeemed before this
  redeemed_by uuid,                                     -- last redeemer (the single one for max_uses = 1)
  redeemed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.activation_redemptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code_id uuid NOT NULL REFERENCES public.activation_codes(id),
  user_id uuid NOT NULL,
  tier text NOT NULL,
  ends_at timestamptz NOT NULL,
  redeemed_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (code_id, user_id)
);

-- Audit and rate limit: one row per call, never the code itself.
CREATE TABLE IF NOT EXISTS public.activation_attempts (
  id bigserial PRIMARY KEY,
  user_id uuid NOT NULL,
  outcome text NOT NULL,
  code_id uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS activation_attempts_user_time_idx ON public.activation_attempts (user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.activation_settings (key text PRIMARY KEY, value text NOT NULL);
-- The nominee path is OFF until someone turns it on: UPDATE public.activation_settings SET value = 'true' WHERE key = 'nominee_enabled';
INSERT INTO public.activation_settings (key, value) VALUES ('nominee_enabled', 'false') ON CONFLICT (key) DO NOTHING;

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['activation_codes', 'activation_redemptions', 'activation_attempts', 'activation_settings'] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('DROP POLICY IF EXISTS "deny_all_anon_authenticated" ON public.%I', t);
    EXECUTE format('CREATE POLICY "deny_all_anon_authenticated" ON public.%I AS RESTRICTIVE FOR ALL TO anon, authenticated USING (false) WITH CHECK (false)', t);
    EXECUTE format('GRANT ALL ON public.%I TO service_role', t);
  END LOOP;
END $$;
GRANT USAGE, SELECT ON SEQUENCE public.activation_attempts_id_seq TO service_role;

CREATE OR REPLACE FUNCTION public._activation_log(p_user uuid, p_outcome text, p_code uuid)
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  INSERT INTO public.activation_attempts (user_id, outcome, code_id) VALUES (p_user, p_outcome, p_code);
$$;

CREATE OR REPLACE FUNCTION public.redeem_activation_code(p_code text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, extensions AS $$
DECLARE
  v_user uuid := auth.uid();
  v_norm text;
  v_hash text;
  v_code public.activation_codes%ROWTYPE;
  v_red public.activation_redemptions%ROWTYPE;
  v_prof public.profiles%ROWTYPE;
  v_ends timestamptz;
BEGIN
  IF v_user IS NULL THEN
    RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '28000';
  END IF;

  -- At most 8 calls per 15 minutes per member: a typo or two is fine, guessing is not.
  IF (SELECT count(*) FROM public.activation_attempts WHERE user_id = v_user AND created_at > now() - interval '15 minutes') >= 8 THEN
    RETURN jsonb_build_object('ok', false, 'error', 'rate_limited');
  END IF;

  v_norm := upper(regexp_replace(coalesce(p_code, ''), '[^A-Za-z0-9]', '', 'g'));
  IF length(v_norm) <> 12 THEN
    PERFORM public._activation_log(v_user, 'invalid_format', NULL);
    RETURN jsonb_build_object('ok', false, 'error', 'invalid_code');
  END IF;
  v_hash := encode(digest(v_norm, 'sha256'), 'hex');

  -- The row lock serialises concurrent redemptions of the same code: the second caller waits, then sees the updated count.
  SELECT * INTO v_code FROM public.activation_codes WHERE code_hash = v_hash FOR UPDATE;
  IF NOT FOUND THEN
    PERFORM public._activation_log(v_user, 'unknown_code', NULL);
    RETURN jsonb_build_object('ok', false, 'error', 'invalid_code');
  END IF;

  -- Idempotent: the same member redeeming the same code again gets the same answer and nothing changes.
  SELECT * INTO v_red FROM public.activation_redemptions WHERE code_id = v_code.id AND user_id = v_user;
  IF FOUND THEN
    PERFORM public._activation_log(v_user, 'repeat', v_code.id);
    RETURN jsonb_build_object('ok', true, 'already', true, 'tier', v_red.tier, 'ends_at', v_red.ends_at, 'category_label', v_code.category_label, 'code_type', v_code.code_type);
  END IF;

  -- Not found, expired, used up and a disabled nominee path all answer the same, so a code cannot be probed.
  IF v_code.expires_at <= now()
     OR v_code.uses_count >= v_code.max_uses
     OR (v_code.code_type = 'nominee' AND coalesce((SELECT value FROM public.activation_settings WHERE key = 'nominee_enabled'), 'false') <> 'true') THEN
    PERFORM public._activation_log(v_user, 'unusable_code', v_code.id);
    RETURN jsonb_build_object('ok', false, 'error', 'invalid_code');
  END IF;

  SELECT * INTO v_prof FROM public.profiles WHERE user_id = v_user FOR UPDATE;
  IF NOT FOUND THEN
    PERFORM public._activation_log(v_user, 'no_profile', v_code.id);
    RETURN jsonb_build_object('ok', false, 'error', 'profile_missing');
  END IF;

  v_ends := now() + make_interval(days => v_code.duration_days);

  -- A member who already has a plan is never overwritten and the code is NOT consumed:
  --   founder, or a paid plan from billing / a manual grant                      -> skip
  --   an earlier activation grant                                                -> only if this one ends later
  IF v_prof.subscription_tier = 'founder'
     OR (v_prof.subscription_status IN ('active', 'trialing') AND v_prof.subscription_tier <> 'free'
         AND coalesce(v_prof.subscription_product_id, '') NOT LIKE 'activation:%') THEN
    PERFORM public._activation_log(v_user, 'already_subscribed', v_code.id);
    RETURN jsonb_build_object('ok', false, 'error', 'already_subscribed');
  END IF;
  IF v_prof.subscription_status IN ('active', 'trialing') AND coalesce(v_prof.subscription_product_id, '') LIKE 'activation:%'
     AND v_prof.subscription_end_date IS NOT NULL AND v_prof.subscription_end_date >= v_ends THEN
    PERFORM public._activation_log(v_user, 'already_subscribed', v_code.id);
    RETURN jsonb_build_object('ok', false, 'error', 'already_subscribed');
  END IF;

  UPDATE public.profiles
     SET subscription_tier = v_code.tier,
         subscription_status = 'active',
         subscription_product_id = 'activation:' || v_code.code_type,
         subscription_end_date = v_ends
   WHERE user_id = v_user;
  UPDATE public.activation_codes SET uses_count = uses_count + 1, redeemed_by = v_user, redeemed_at = now() WHERE id = v_code.id;
  INSERT INTO public.activation_redemptions (code_id, user_id, tier, ends_at) VALUES (v_code.id, v_user, v_code.tier, v_ends);
  PERFORM public._activation_log(v_user, 'redeemed', v_code.id);

  RETURN jsonb_build_object('ok', true, 'already', false, 'tier', v_code.tier, 'ends_at', v_ends, 'category_label', v_code.category_label, 'code_type', v_code.code_type);
END;
$$;

-- Ends grants whose date has passed (never touches a member with a billing customer). Run by an admin or a schedule: service role only.
CREATE OR REPLACE FUNCTION public.expire_activation_grants()
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE n integer;
BEGIN
  UPDATE public.profiles
     SET subscription_tier = 'free', subscription_status = 'none', subscription_product_id = NULL, subscription_end_date = NULL
   WHERE subscription_product_id LIKE 'activation:%' AND subscription_end_date < now() AND stripe_customer_id IS NULL;
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n;
END;
$$;

REVOKE ALL ON FUNCTION public._activation_log(uuid, text, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.redeem_activation_code(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.redeem_activation_code(text) TO authenticated, service_role;
REVOKE ALL ON FUNCTION public.expire_activation_grants() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.expire_activation_grants() TO service_role;
