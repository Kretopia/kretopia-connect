-- LOT S7 -- 03 VERIFY. Read-only. Every line must say PASS.
SELECT 'counter tables exist with row-level security on' AS check,
       CASE WHEN (SELECT bool_and(relrowsecurity) AND count(*) = 2 FROM pg_class WHERE oid IN (to_regclass('public.company_usage'),
             to_regclass('public.company_usage_actions'))) THEN 'PASS' ELSE 'FAIL' END AS result
UNION ALL SELECT 'members and visitors have no direct access to the counters',
       CASE WHEN NOT has_table_privilege('authenticated', 'public.company_usage', 'SELECT') AND NOT has_table_privilege('authenticated', 'public.company_usage', 'UPDATE')
             AND NOT has_table_privilege('authenticated', 'public.company_usage_actions', 'SELECT') AND NOT has_table_privilege('anon', 'public.company_usage', 'SELECT')
             AND NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename IN ('company_usage', 'company_usage_actions'))
            THEN 'PASS' ELSE 'FAIL' END
UNION ALL SELECT 'counting and giving back are server only',
       CASE WHEN NOT has_function_privilege('authenticated', 'public.consume_company_usage(uuid, text, text, integer)', 'EXECUTE')
             AND NOT has_function_privilege('anon', 'public.consume_company_usage(uuid, text, text, integer)', 'EXECUTE')
             AND NOT has_function_privilege('authenticated', 'public.release_company_usage(uuid, text, text)', 'EXECUTE')
             AND has_function_privilege('service_role', 'public.consume_company_usage(uuid, text, text, integer)', 'EXECUTE') THEN 'PASS' ELSE 'FAIL' END
UNION ALL SELECT 'a member can read the overview, a visitor cannot',
       CASE WHEN has_function_privilege('authenticated', 'public.company_usage_overview(uuid)', 'EXECUTE')
             AND NOT has_function_privilege('anon', 'public.company_usage_overview(uuid)', 'EXECUTE') THEN 'PASS' ELSE 'FAIL' END
UNION ALL SELECT 'limits are the decided ones (Free 1/3/1/5/10, Pro and evaluation 3/20/10/50/100)',
       CASE WHEN (SELECT array_agg(public.company_limit(p, m) ORDER BY p, m) FROM unnest(ARRAY['free', 'pro', 'trial']) p,
                    unnest(ARRAY['active_studios', 'kreto_text_actions', 'live_jobs', 'seats', 'talent_invites']) m)
                 = ARRAY[1, 10, 3, 1, 5, 10, 100, 20, 3, 50, 10, 100, 20, 3, 50] THEN 'PASS' ELSE 'FAIL' END
UNION ALL SELECT 'an unknown company is refused, not counted',
       CASE WHEN (SELECT NOT allowed AND reason = 'invalid_request' FROM public.consume_company_usage('00000000-0000-0000-0000-000000000000'::uuid, 'talent_invites', 'verify', 1))
            THEN 'PASS' ELSE 'FAIL' END;
