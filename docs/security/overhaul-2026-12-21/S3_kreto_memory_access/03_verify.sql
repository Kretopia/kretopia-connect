-- LOT S3 -- 03 VERIFY. Read-only. Every line must say PASS.
-- What it does not prove: that Kreto still recalls memories. Check that in the app: ask Kreto something it should remember.
SELECT 'no visitor or member can call ' || p.oid::regprocedure::text AS check,
       CASE WHEN NOT has_function_privilege('anon', p.oid, 'EXECUTE') AND NOT has_function_privilege('authenticated', p.oid, 'EXECUTE')
            THEN 'PASS' ELSE 'FAIL' END AS result
  FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
 WHERE n.nspname = 'public' AND p.proname IN ('match_copilot_memories', 'touch_copilot_memory')
UNION ALL
SELECT 'the server can call ' || p.oid::regprocedure::text,
       CASE WHEN has_function_privilege('service_role', p.oid, 'EXECUTE') THEN 'PASS' ELSE 'FAIL' END
  FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
 WHERE n.nspname = 'public' AND p.proname IN ('match_copilot_memories', 'touch_copilot_memory')
UNION ALL
SELECT 'touch_copilot_memory checks the owner',
       CASE WHEN (SELECT prosrc ILIKE '%user_id = auth.uid()%' FROM pg_proc WHERE oid = to_regprocedure('public.touch_copilot_memory(uuid)'))
            THEN 'PASS' ELSE 'FAIL' END
UNION ALL
SELECT 'both functions keep a fixed search_path',
       CASE WHEN NOT EXISTS (SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
                              WHERE n.nspname = 'public' AND p.proname IN ('match_copilot_memories', 'touch_copilot_memory')
                                AND coalesce(p.proconfig::text, '') NOT ILIKE '%search_path%') THEN 'PASS' ELSE 'FAIL' END;
