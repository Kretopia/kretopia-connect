-- LOT S7 -- 04 ROLLBACK. Only if needed. One transaction. Deletes the counters: every company starts its pool again from zero if
-- the lot is applied again. Deploy nothing that calls these functions before rolling back.
BEGIN;
DO $$
BEGIN
  IF to_regclass('public.company_usage') IS NULL THEN RAISE EXCEPTION 'S7 rollback stopped: the lot is not applied.'; END IF;
END $$;
DROP FUNCTION public.company_usage_overview(uuid);
DROP FUNCTION public.release_company_usage(uuid, text, text);
DROP FUNCTION public.consume_company_usage(uuid, text, text, integer);
DROP TABLE public.company_usage_actions;
DROP TABLE public.company_usage;
DROP FUNCTION public.company_period_start(uuid, timestamptz);
DROP FUNCTION public.company_limit(text, text);
COMMIT;
