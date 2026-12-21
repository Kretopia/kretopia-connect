-- LOT S9 -- 03 VERIFY. Read-only. Every line must say PASS.
SELECT 'consent table exists with row-level security on' AS check,
       CASE WHEN (SELECT relrowsecurity FROM pg_class WHERE oid = to_regclass('public.recording_consents')) THEN 'PASS' ELSE 'FAIL' END AS result
UNION ALL SELECT 'a member cannot write a consent row directly, a visitor cannot read one',
       CASE WHEN NOT has_table_privilege('authenticated', 'public.recording_consents', 'INSERT') AND NOT has_table_privilege('authenticated', 'public.recording_consents', 'UPDATE')
             AND NOT has_table_privilege('authenticated', 'public.recording_consents', 'DELETE') AND NOT has_table_privilege('anon', 'public.recording_consents', 'SELECT')
             AND NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'recording_consents' AND cmd <> 'SELECT')
            THEN 'PASS' ELSE 'FAIL' END
UNION ALL SELECT 'the edit guard is installed and enabled',
       CASE WHEN EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid = to_regclass('public.recording_consents') AND tgname = 'trg_guard_recording_consents' AND tgenabled = 'O')
            THEN 'PASS' ELSE 'FAIL' END
UNION ALL SELECT 'visitors cannot record or withdraw a consent',
       CASE WHEN NOT has_function_privilege('anon', 'public.record_recording_consent(uuid, text, text, text)', 'EXECUTE')
             AND NOT has_function_privilege('anon', 'public.withdraw_recording_consent(uuid)', 'EXECUTE')
             AND has_function_privilege('authenticated', 'public.record_recording_consent(uuid, text, text, text)', 'EXECUTE') THEN 'PASS' ELSE 'FAIL' END
UNION ALL SELECT 'the functions are security definer with a fixed search_path',
       CASE WHEN (SELECT bool_and(prosecdef AND proconfig::text ILIKE '%search_path=public%') AND count(*) = 2 FROM pg_proc
                   WHERE oid IN (to_regprocedure('public.record_recording_consent(uuid, text, text, text)'), to_regprocedure('public.withdraw_recording_consent(uuid)')))
            THEN 'PASS' ELSE 'FAIL' END;
