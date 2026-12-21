-- LOT S4 -- a member cannot create their account row with a paid plan or a verified status in it -- 02 APPLY. One transaction.
-- If public.profile_account does not exist, this script says so and changes nothing.
BEGIN;

DO $$
DECLARE
  _col text;
  _locked text[] := ARRAY[
    'subscription_tier', 'subscription_status', 'subscription_end_date', 'subscription_product_id', 'stripe_customer_id',
    'stripe_subscription_id', 'stripe_account_id', 'stripe_account_status', 'payment_verified', 'storage_limit_bytes',
    'storage_used_bytes', 'xp', 'level', 'total_xp', 'badge', 'achievement_badges', 'streak_count', 'current_streak',
    'longest_streak', 'streak_freeze_count', 'double_xp_expires_at', 'og_promotion_expires_at', 'og_promotion_used',
    'average_rating', 'total_reviews', 'verification_status', 'verification_tier', 'verification_score',
    'verification_breakdown', 'verification_notes', 'verified_at', 'verified_credentials', 'id_verified', 'id_verified_at',
    'identity_face_verified', 'identity_face_verified_at'];
BEGIN
  IF to_regclass('public.profile_account') IS NULL THEN
    RAISE NOTICE 'S4: public.profile_account does not exist in this database. Nothing to do, nothing changed.';
    RETURN;
  END IF;

  CREATE TABLE IF NOT EXISTS public.overhaul_sql_backup (
    lot text NOT NULL, object text NOT NULL, definition text NOT NULL, saved_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (lot, object)
  );
  ALTER TABLE public.overhaul_sql_backup ENABLE ROW LEVEL SECURITY;
  REVOKE ALL ON public.overhaul_sql_backup FROM PUBLIC, anon, authenticated;

  IF EXISTS (SELECT 1 FROM public.overhaul_sql_backup WHERE lot = 'S4') THEN
    RAISE EXCEPTION 'S4 stopped: this lot is already applied.';
  END IF;

  -- What INSERT looked like before, for the rollback.
  INSERT INTO public.overhaul_sql_backup (lot, object, definition) VALUES
    ('S4', 'table insert authenticated', has_table_privilege('authenticated', 'public.profile_account', 'INSERT')::text),
    ('S4', 'table insert anon', has_table_privilege('anon', 'public.profile_account', 'INSERT')::text);
  INSERT INTO public.overhaul_sql_backup (lot, object, definition)
  SELECT 'S4', 'column insert ' || grantee || ' ' || column_name, 'true'
    FROM information_schema.column_privileges
   WHERE table_schema = 'public' AND table_name = 'profile_account' AND privilege_type = 'INSERT' AND grantee IN ('authenticated', 'anon');

  REVOKE INSERT ON public.profile_account FROM authenticated, anon;
  FOR _col IN SELECT column_name FROM information_schema.columns
               WHERE table_schema = 'public' AND table_name = 'profile_account' AND column_name <> ALL (_locked) LOOP
    EXECUTE format('GRANT INSERT (%I) ON public.profile_account TO authenticated', _col);
  END LOOP;
END $$;

COMMIT;
