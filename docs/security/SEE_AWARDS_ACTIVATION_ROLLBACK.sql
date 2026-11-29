-- Rollback for supabase/migrations/20261129100000_see_awards_activation_codes.sql. Review before running; nothing runs it automatically.
-- 1) End every plan that was given by a card (members with a billing customer are never touched by this migration, so none is here):
UPDATE public.profiles
   SET subscription_tier = 'free', subscription_status = 'none', subscription_product_id = NULL, subscription_end_date = NULL
 WHERE subscription_product_id LIKE 'activation:%' AND stripe_customer_id IS NULL;
-- 2) Remove the functions (members can no longer redeem), then the tables (this deletes the audit trail: export it first if you need it):
DROP FUNCTION IF EXISTS public.redeem_activation_code(text);
DROP FUNCTION IF EXISTS public.expire_activation_grants();
DROP FUNCTION IF EXISTS public._activation_log(uuid, text, uuid);
DROP TABLE IF EXISTS public.activation_redemptions;
DROP TABLE IF EXISTS public.activation_attempts;
DROP TABLE IF EXISTS public.activation_codes;
DROP TABLE IF EXISTS public.activation_settings;
-- Lighter alternative that keeps the history: only stop new redemptions by revoking execute:
--   REVOKE EXECUTE ON FUNCTION public.redeem_activation_code(text) FROM authenticated;
