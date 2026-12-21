-- LOT S4 -- a member cannot create their account row with a paid plan or a verified status in it (SEC-14) -- 01 PREFLIGHT.
-- Read-only. SQL Editor of "kretopia-app" only.
--
-- Migration 20260910160000 stops a member from UPDATING the plan, payment, reputation and verification columns of profile_account.
-- INSERT was left open: a member whose row does not exist yet could create it with those columns already set.
-- 02_apply.sql closes INSERT for the same columns. If profile_account does not exist in production, this lot does nothing.
--
-- The last four lines are for SEC-13 and change nothing: they show who can read claim_token and date_of_birth today. That part is
-- NOT in this lot, because the app still reads both fields directly (claiming an imported profile, the age check before a fund).
SELECT 'profile_account_exists' AS finding, (to_regclass('public.profile_account') IS NOT NULL)::text AS detail
UNION ALL
SELECT 'profile_account_insert_granted_on_whole_table',
       CASE WHEN to_regclass('public.profile_account') IS NULL THEN 'no table'
            ELSE 'member=' || has_table_privilege('authenticated', 'public.profile_account', 'INSERT')::text
                 || ' visitor=' || has_table_privilege('anon', 'public.profile_account', 'INSERT')::text END
UNION ALL
SELECT 'profile_account_insert_policies', coalesce((SELECT string_agg(policyname || ' [' || cmd || ']', ' | ') FROM pg_policies
        WHERE schemaname = 'public' AND tablename = 'profile_account' AND cmd IN ('INSERT', 'ALL')), 'none')
UNION ALL
SELECT 'profile_account_locked_columns_present', coalesce((SELECT string_agg(column_name, ', ' ORDER BY column_name) FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = 'profile_account' AND column_name IN (
          'subscription_tier', 'subscription_status', 'subscription_end_date', 'subscription_product_id', 'stripe_customer_id',
          'stripe_subscription_id', 'stripe_account_id', 'stripe_account_status', 'payment_verified', 'storage_limit_bytes',
          'storage_used_bytes', 'xp', 'level', 'total_xp', 'badge', 'achievement_badges', 'streak_count', 'current_streak',
          'longest_streak', 'streak_freeze_count', 'double_xp_expires_at', 'og_promotion_expires_at', 'og_promotion_used',
          'average_rating', 'total_reviews', 'verification_status', 'verification_tier', 'verification_score',
          'verification_breakdown', 'verification_notes', 'verified_at', 'verified_credentials', 'id_verified', 'id_verified_at',
          'identity_face_verified', 'identity_face_verified_at')), 'none')
UNION ALL
SELECT 'SEC-13 profiles.' || c.col || ' readable' || CASE WHEN c.col = 'phone_otp' THEN '_(expect_false_false)' ELSE '' END,
       coalesce((SELECT 'member=' || has_column_privilege('authenticated', a.attrelid, a.attnum, 'SELECT')::text
                     || ' visitor=' || has_column_privilege('anon', a.attrelid, a.attnum, 'SELECT')::text
                   FROM pg_attribute a WHERE a.attrelid = to_regclass('public.profiles') AND a.attname = c.col AND NOT a.attisdropped),
                'no such column or table')
  FROM (VALUES ('claim_token'), ('date_of_birth'), ('phone_otp')) AS c(col)
UNION ALL
SELECT 'SEC-13 profiles_select_policies', coalesce((SELECT string_agg(policyname || ' -> ' || coalesce(qual, 'true'), ' | ') FROM pg_policies
        WHERE schemaname = 'public' AND tablename = 'profiles' AND cmd IN ('SELECT', 'ALL')), 'none');
