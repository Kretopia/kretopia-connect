-- LOT S7 -- company usage counters (talent invites, Kreto text actions), counted per company and per pool -- 01 PREFLIGHT.
-- Read-only. Needs S6. Paste the whole result back before running 02_apply.sql. The lot creates new objects only.
SELECT 'lot_S6_is_applied_(expect_true)' AS finding, (to_regclass('public.company_plan_state') IS NOT NULL
        AND to_regprocedure('public.company_plan(uuid, timestamptz)') IS NOT NULL)::text AS detail
UNION ALL SELECT 'this_lot_already_applied_(expect_false)', (to_regclass('public.company_usage') IS NOT NULL)::text
UNION ALL SELECT 'names_this_lot_uses_are_free_(expect_true)', (to_regclass('public.company_usage_actions') IS NULL
        AND NOT EXISTS (SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = 'public'
              AND p.proname IN ('company_limit', 'company_period_start', 'consume_company_usage', 'release_company_usage', 'company_usage_overview')))::text
UNION ALL SELECT 'companies_today', coalesce((xpath('/row/n/text()', query_to_xml('SELECT count(*) AS n FROM public.organizations', false, true, '')))[1]::text, '0')
  WHERE to_regclass('public.organizations') IS NOT NULL;
