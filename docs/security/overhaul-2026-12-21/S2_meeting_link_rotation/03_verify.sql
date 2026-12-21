-- LOT S2 -- 03 VERIFY. Read-only. Every line must say PASS.
-- What it does not prove: that an old link is refused (the function that opens a meeting must compare with the stored link, which
-- the repository version does; the deployed version was not read), and expiry, which needs the code change that reads the column.
SELECT 'meetings.share_token_expires_at exists and is nullable' AS check,
       CASE WHEN EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'meetings'
                          AND column_name = 'share_token_expires_at' AND is_nullable = 'YES') THEN 'PASS' ELSE 'FAIL' END AS result
UNION ALL
SELECT 'meeting_participants.joined_via and status_before_removal exist',
       CASE WHEN (SELECT count(*) FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'meeting_participants'
                   AND column_name IN ('joined_via', 'status_before_removal')) = 2 THEN 'PASS' ELSE 'FAIL' END
UNION ALL
SELECT 'no existing row was given a provenance',
       CASE WHEN NOT EXISTS (SELECT 1 FROM public.meeting_participants WHERE joined_via IS NOT NULL OR status_before_removal IS NOT NULL)
            THEN 'PASS' ELSE 'CHECK (rows written since the apply)' END
UNION ALL
SELECT 'rotate function: signed-in members may call it, visitors may not',
       CASE WHEN has_function_privilege('authenticated', 'public.rotate_meeting_share_token(uuid, boolean)', 'EXECUTE')
             AND NOT has_function_privilege('anon', 'public.rotate_meeting_share_token(uuid, boolean)', 'EXECUTE') THEN 'PASS' ELSE 'FAIL' END
UNION ALL
SELECT 'rotate function has a fixed search_path',
       CASE WHEN (SELECT proconfig::text ILIKE '%search_path=public%' FROM pg_proc
                   WHERE oid = to_regprocedure('public.rotate_meeting_share_token(uuid, boolean)')) THEN 'PASS' ELSE 'FAIL' END;
