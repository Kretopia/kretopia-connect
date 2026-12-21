-- LOT S2 -- a meeting link can be replaced, can expire, and remembers who entered through it (SEC-08) -- 01 PREFLIGHT. Read-only.
-- SQL Editor of "kretopia-app" only.
--
-- Today a meeting link never expires and nothing records that a person entered through it. 02_apply.sql adds three nullable columns
-- and one function the host calls to replace the link. It changes no existing row and no policy.
SELECT 'meetings_has_share_token_and_host_id' AS finding,
       ((SELECT count(*) FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'meetings'
          AND column_name IN ('share_token', 'host_id')) = 2)::text AS detail
UNION ALL
SELECT 'share_token_default', coalesce((SELECT column_default FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = 'meetings' AND column_name = 'share_token'), 'none')
UNION ALL
SELECT 'columns_this_lot_adds_already_present_(expect_none)', coalesce((SELECT string_agg(table_name || '.' || column_name, ', ')
        FROM information_schema.columns WHERE table_schema = 'public'
         AND ((table_name = 'meetings' AND column_name = 'share_token_expires_at')
           OR (table_name = 'meeting_participants' AND column_name IN ('joined_via', 'status_before_removal')))), 'none')
UNION ALL
SELECT 'rotate_function_already_present_(expect_false)', (to_regprocedure('public.rotate_meeting_share_token(uuid, boolean)') IS NOT NULL)::text
UNION ALL
SELECT 'meetings_select_is_granted_per_column_(if_true_new_columns_stay_unreadable_by_members)',
       (NOT has_table_privilege('authenticated', 'public.meetings', 'SELECT')
        AND has_any_column_privilege('authenticated', 'public.meetings', 'SELECT'))::text
UNION ALL
SELECT 'lot_S1_applied_(recommended_first)', (to_regprocedure('public.guard_meeting_participant_self_update()') IS NOT NULL)::text;
