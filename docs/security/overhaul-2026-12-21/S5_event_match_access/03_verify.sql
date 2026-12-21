-- LOT S5 -- 03 VERIFY. Read-only. Every line must say PASS.
-- What it does not prove: what an invited-but-not-accepted person sees. Member-facing proof in the README.
SELECT 'is_event_project_member counts accepted collaborators only' AS check,
       CASE WHEN (SELECT prosrc ILIKE '%accepted%' FROM pg_proc WHERE oid = to_regprocedure('public.is_event_project_member(uuid, uuid)'))
            THEN 'PASS' ELSE 'FAIL' END AS result
UNION ALL
SELECT 'it is still security definer with a fixed search_path',
       CASE WHEN (SELECT prosecdef AND proconfig::text ILIKE '%search_path=public%' FROM pg_proc WHERE oid = to_regprocedure('public.is_event_project_member(uuid, uuid)'))
            THEN 'PASS' ELSE 'FAIL' END
UNION ALL
SELECT 'no rule on event_guest_matches is still called "Hosts can ..." while checking team membership',
       CASE WHEN NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'event_guest_matches'
                              AND policyname ILIKE 'Hosts can%' AND coalesce(qual, '') ILIKE '%is_event_project_member%') THEN 'PASS' ELSE 'FAIL' END
UNION ALL
SELECT 'previous definition is kept for rollback',
       CASE WHEN EXISTS (SELECT 1 FROM public.overhaul_sql_backup WHERE lot = 'S5' AND object = 'public.is_event_project_member(uuid, uuid)') THEN 'PASS' ELSE 'FAIL' END;
