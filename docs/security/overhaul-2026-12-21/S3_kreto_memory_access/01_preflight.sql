-- LOT S3 -- Kreto's memory functions answer the server only (SEC-12) -- 01 PREFLIGHT. Read-only. SQL Editor of "kretopia-app" only.
--
-- match_copilot_memories(user, ...) returns the memories of whatever user id it is given, and touch_copilot_memory(id) updates any
-- memory. Both run with the owner's rights. They are safe only if a signed-in member cannot call them. Migration 20261009090000 says
-- so in the repository; this shows whether production agrees. 02_apply.sql states the grants again and adds an ownership check
-- inside touch_copilot_memory.
SELECT 'function: ' || p.oid::regprocedure::text AS finding,
       'visitor=' || has_function_privilege('anon', p.oid, 'EXECUTE')::text
       || ' member=' || has_function_privilege('authenticated', p.oid, 'EXECUTE')::text
       || ' server=' || has_function_privilege('service_role', p.oid, 'EXECUTE')::text
       || ' definer=' || p.prosecdef::text || ' settings=' || coalesce(p.proconfig::text, 'none') AS detail
  FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
 WHERE n.nspname = 'public' AND p.proname IN ('match_copilot_memories', 'touch_copilot_memory')
UNION ALL
SELECT 'count_match_copilot_memories_(expect_1)', count(*)::text FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
 WHERE n.nspname = 'public' AND p.proname = 'match_copilot_memories'
UNION ALL
SELECT 'count_touch_copilot_memory_(expect_1)', count(*)::text FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
 WHERE n.nspname = 'public' AND p.proname = 'touch_copilot_memory'
UNION ALL
SELECT 'touch_copilot_memory_current_definition', coalesce((SELECT pg_get_functiondef(p.oid) FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
        WHERE n.nspname = 'public' AND p.proname = 'touch_copilot_memory' LIMIT 1), 'MISSING')
UNION ALL
SELECT 'copilot_memories_has_user_id_last_used_at_use_count',
       ((SELECT count(*) FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'copilot_memories'
          AND column_name IN ('user_id', 'last_used_at', 'use_count')) = 3)::text;
