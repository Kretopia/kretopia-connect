-- LOT S6 -- 03 VERIFY. Read-only. Every line must say PASS.
-- What it does not prove: what a member sees (the SQL Editor bypasses row-level security). Member-facing proof is in the README.
SELECT 'company tables and plan state exist' AS check,
       CASE WHEN to_regclass('public.organizations') IS NOT NULL AND to_regclass('public.organization_members') IS NOT NULL
             AND to_regclass('public.company_plan_state') IS NOT NULL THEN 'PASS' ELSE 'FAIL' END AS result
UNION ALL SELECT 'row-level security is on for the three tables',
       CASE WHEN (SELECT bool_and(relrowsecurity) AND count(*) = 3 FROM pg_class WHERE oid IN (to_regclass('public.organizations'),
             to_regclass('public.organization_members'), to_regclass('public.company_plan_state'))) THEN 'PASS' ELSE 'FAIL' END
UNION ALL SELECT 'a member cannot write the plan state',
       CASE WHEN NOT has_table_privilege('authenticated', 'public.company_plan_state', 'INSERT')
             AND NOT has_table_privilege('authenticated', 'public.company_plan_state', 'UPDATE')
             AND NOT has_table_privilege('authenticated', 'public.company_plan_state', 'DELETE')
             AND NOT has_table_privilege('anon', 'public.company_plan_state', 'SELECT')
             AND NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'company_plan_state' AND cmd <> 'SELECT')
            THEN 'PASS' ELSE 'FAIL' END
UNION ALL SELECT 'the plan resolver is server only',
       CASE WHEN NOT has_function_privilege('authenticated', 'public.company_plan(uuid, timestamptz)', 'EXECUTE')
             AND NOT has_function_privilege('anon', 'public.company_plan(uuid, timestamptz)', 'EXECUTE')
             AND has_function_privilege('service_role', 'public.company_plan(uuid, timestamptz)', 'EXECUTE') THEN 'PASS' ELSE 'FAIL' END
UNION ALL SELECT 'signed-out visitors cannot start an evaluation or read a plan',
       CASE WHEN NOT has_function_privilege('anon', 'public.start_company_trial(uuid)', 'EXECUTE')
             AND NOT has_function_privilege('anon', 'public.my_company_plan(uuid)', 'EXECUTE') THEN 'PASS' ELSE 'FAIL' END
UNION ALL SELECT 'the functions are security definer with a fixed search_path',
       CASE WHEN (SELECT bool_and(prosecdef AND proconfig::text ILIKE '%search_path=public%') AND count(*) = 3 FROM pg_proc
                   WHERE oid IN (to_regprocedure('public.company_plan(uuid, timestamptz)'), to_regprocedure('public.my_company_plan(uuid)'),
                                 to_regprocedure('public.start_company_trial(uuid)'))) THEN 'PASS' ELSE 'FAIL' END
UNION ALL SELECT 'a company with no plan row is Free',
       CASE WHEN public.company_plan('00000000-0000-0000-0000-000000000000'::uuid, now()) = 'free' THEN 'PASS' ELSE 'FAIL' END
UNION ALL SELECT 'the lot recorded whether it created the company tables',
       CASE WHEN EXISTS (SELECT 1 FROM public.overhaul_sql_backup WHERE lot = 'S6' AND object = 'company tables') THEN 'PASS' ELSE 'FAIL' END;
