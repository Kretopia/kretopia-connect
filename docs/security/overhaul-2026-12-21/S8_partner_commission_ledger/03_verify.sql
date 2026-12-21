-- LOT S8 -- 03 VERIFY. Read-only. Every line must say PASS.
SELECT 'ledger tables exist with row-level security on' AS check,
       CASE WHEN (SELECT bool_and(relrowsecurity) AND count(*) = 2 FROM pg_class WHERE oid IN (to_regclass('public.partner_leads'),
             to_regclass('public.partner_commission_entries'))) THEN 'PASS' ELSE 'FAIL' END AS result
UNION ALL SELECT 'members can only read, visitors cannot read',
       CASE WHEN NOT has_table_privilege('authenticated', 'public.partner_leads', 'INSERT') AND NOT has_table_privilege('authenticated', 'public.partner_leads', 'UPDATE')
             AND NOT has_table_privilege('authenticated', 'public.partner_commission_entries', 'INSERT')
             AND NOT has_table_privilege('anon', 'public.partner_leads', 'SELECT') AND NOT has_table_privilege('anon', 'public.partner_commission_entries', 'SELECT')
             AND NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename IN ('partner_leads', 'partner_commission_entries') AND cmd <> 'SELECT')
            THEN 'PASS' ELSE 'FAIL' END
UNION ALL SELECT 'even the server cannot change or delete a ledger entry',
       CASE WHEN NOT has_table_privilege('service_role', 'public.partner_commission_entries', 'UPDATE')
             AND NOT has_table_privilege('service_role', 'public.partner_commission_entries', 'DELETE')
             AND (SELECT count(*) FROM pg_trigger WHERE tgrelid = to_regclass('public.partner_commission_entries') AND NOT tgisinternal AND tgenabled = 'O') = 2
            THEN 'PASS' ELSE 'FAIL' END
UNION ALL SELECT 'recording a commission or a reversal is server only',
       CASE WHEN NOT has_function_privilege('authenticated', 'public.record_partner_commission(uuid, text, text, text, bigint, timestamptz, bigint, bigint, bigint)', 'EXECUTE')
             AND NOT has_function_privilege('anon', 'public.record_partner_commission(uuid, text, text, text, bigint, timestamptz, bigint, bigint, bigint)', 'EXECUTE')
             AND NOT has_function_privilege('authenticated', 'public.record_partner_reversal(text, text, bigint)', 'EXECUTE')
             AND has_function_privilege('service_role', 'public.record_partner_reversal(text, text, bigint)', 'EXECUTE') THEN 'PASS' ELSE 'FAIL' END
UNION ALL SELECT 'one accepted introduction per company, one commission per invoice',
       CASE WHEN to_regclass('public.partner_leads_one_accepted_per_company') IS NOT NULL
             AND to_regclass('public.partner_commission_one_per_invoice') IS NOT NULL THEN 'PASS' ELSE 'FAIL' END;
