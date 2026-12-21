-- LOT S8 -- partner introductions and the commission ledger (referral pilot) -- 01 PREFLIGHT.
-- Read-only. Needs S6. Paste the whole result back before running 02_apply.sql. The lot creates new objects only.
-- The terms it encodes are still pending commercial sign-off: nothing is paid by this lot, and nothing is written until the server calls it.
SELECT 'lot_S6_is_applied_(expect_true)' AS finding, (to_regclass('public.organization_members') IS NOT NULL)::text AS detail
UNION ALL SELECT 'this_lot_already_applied_(expect_false)', (to_regclass('public.partner_leads') IS NOT NULL)::text
UNION ALL SELECT 'names_this_lot_uses_are_free_(expect_true)', (to_regclass('public.partner_commission_entries') IS NULL
        AND NOT EXISTS (SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = 'public'
              AND p.proname IN ('record_partner_commission', 'record_partner_reversal', 'guard_partner_commission_entries')))::text
-- Older referral tables, listed so nobody confuses them with this ledger. This lot does not read or change them.
UNION ALL SELECT 'older_referral_tables_left_untouched', coalesce((SELECT string_agg(tablename, ', ' ORDER BY tablename) FROM pg_tables
        WHERE schemaname = 'public' AND (tablename LIKE 'referral%' OR tablename LIKE 'ambassador%')), 'none');
