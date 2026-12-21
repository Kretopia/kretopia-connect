-- LOT S4 -- 03 VERIFY. Read-only. Every line must say PASS (or "not applicable" when the table does not exist).
-- What it does not prove: that sign-up still creates the account row. Check that in the app with a new account.
SELECT 'a member cannot insert profile_account.' || c.column_name AS check,
       CASE WHEN NOT has_column_privilege('authenticated', 'public.profile_account', c.column_name, 'INSERT')
             AND NOT has_column_privilege('anon', 'public.profile_account', c.column_name, 'INSERT') THEN 'PASS' ELSE 'FAIL' END AS result
  FROM information_schema.columns c
 WHERE c.table_schema = 'public' AND c.table_name = 'profile_account' AND c.column_name IN (
          'subscription_tier', 'subscription_status', 'subscription_end_date', 'subscription_product_id', 'stripe_customer_id',
          'stripe_subscription_id', 'stripe_account_id', 'stripe_account_status', 'payment_verified', 'storage_limit_bytes',
          'storage_used_bytes', 'xp', 'level', 'total_xp', 'badge', 'achievement_badges', 'streak_count', 'current_streak',
          'longest_streak', 'streak_freeze_count', 'double_xp_expires_at', 'og_promotion_expires_at', 'og_promotion_used',
          'average_rating', 'total_reviews', 'verification_status', 'verification_tier', 'verification_score',
          'verification_breakdown', 'verification_notes', 'verified_at', 'verified_credentials', 'id_verified', 'id_verified_at',
          'identity_face_verified', 'identity_face_verified_at')
UNION ALL
SELECT 'a member can still insert the other columns',
       CASE WHEN to_regclass('public.profile_account') IS NULL THEN 'not applicable (no profile_account table)'
            WHEN has_any_column_privilege('authenticated', 'public.profile_account', 'INSERT') THEN 'PASS' ELSE 'FAIL' END
UNION ALL
SELECT 'a visitor cannot insert at all',
       CASE WHEN to_regclass('public.profile_account') IS NULL THEN 'not applicable (no profile_account table)'
            WHEN NOT has_any_column_privilege('anon', 'public.profile_account', 'INSERT') THEN 'PASS' ELSE 'FAIL' END;
