-- LOT S1 -- 03 VERIFY. Read-only. Every line must say PASS.
-- What this proves: the function and the trigger are the ones this lot installs.
-- What it does not prove: what a member sees. The SQL Editor bypasses row-level security. The member-facing proof is in the README:
-- a removed attendee signs in and opens the meeting, its recording and its transcript, and gets nothing.
SELECT 'is_meeting_member ignores denied and removed rows' AS check,
       CASE WHEN (SELECT prosrc ILIKE '%denied%' AND prosrc ILIKE '%removed%' FROM pg_proc WHERE oid = to_regprocedure('public.is_meeting_member(uuid, uuid)'))
            THEN 'PASS' ELSE 'FAIL' END AS result
UNION ALL
SELECT 'is_meeting_member is still security definer with a fixed search_path',
       CASE WHEN (SELECT prosecdef AND proconfig::text ILIKE '%search_path=public%' FROM pg_proc WHERE oid = to_regprocedure('public.is_meeting_member(uuid, uuid)'))
            THEN 'PASS' ELSE 'FAIL' END
UNION ALL
SELECT 'own-row guard trigger is installed and enabled',
       CASE WHEN EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid = to_regclass('public.meeting_participants')
                          AND tgname = 'trg_guard_meeting_participant_self_update' AND tgenabled = 'O') THEN 'PASS' ELSE 'FAIL' END
UNION ALL
SELECT 'members cannot call the guard function directly',
       CASE WHEN NOT has_function_privilege('authenticated', 'public.guard_meeting_participant_self_update()', 'EXECUTE')
             AND NOT has_function_privilege('anon', 'public.guard_meeting_participant_self_update()', 'EXECUTE') THEN 'PASS' ELSE 'FAIL' END
UNION ALL
SELECT 'previous definition is kept for rollback',
       CASE WHEN EXISTS (SELECT 1 FROM public.overhaul_sql_backup WHERE lot = 'S1') THEN 'PASS' ELSE 'FAIL' END
UNION ALL
SELECT 'members cannot read the backup table',
       CASE WHEN NOT has_table_privilege('authenticated', 'public.overhaul_sql_backup', 'SELECT')
             AND NOT has_table_privilege('anon', 'public.overhaul_sql_backup', 'SELECT') THEN 'PASS' ELSE 'FAIL' END;
