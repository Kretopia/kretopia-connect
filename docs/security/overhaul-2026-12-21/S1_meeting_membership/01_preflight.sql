-- LOT S1 -- a denied or removed person stops being a meeting member (SEC-06, SEC-07, read side of SEC-10) -- 01 PREFLIGHT.
-- Read-only. SQL Editor of "kretopia-app" only. Paste the whole result back before running 02_apply.sql.
--
-- Today is_meeting_member() is true for ANY meeting_participants row, whatever its status, so a person the host denied or removed
-- keeps reading the meeting, its participants, its recordings and its transcripts. And the policy "User updates own participant row"
-- only pins user_id, so a person can change the role, status or meeting of their own row.
-- 02_apply.sql replaces one function and adds one trigger. It changes no table, no policy and no row.
SELECT 'is_meeting_member_exists' AS finding, (to_regprocedure('public.is_meeting_member(uuid, uuid)') IS NOT NULL)::text AS detail
UNION ALL
SELECT 'is_meeting_member_argument_names_(expect__meeting_id,_user_id)',
       coalesce((SELECT array_to_string(proargnames, ',') FROM pg_proc WHERE oid = to_regprocedure('public.is_meeting_member(uuid, uuid)')), 'MISSING')
UNION ALL
SELECT 'is_meeting_member_is_already_status_aware_(expect_false)',
       coalesce((SELECT (prosrc ILIKE '%denied%')::text FROM pg_proc WHERE oid = to_regprocedure('public.is_meeting_member(uuid, uuid)')), 'MISSING')
UNION ALL
SELECT 'is_meeting_member_current_definition',
       coalesce((SELECT pg_get_functiondef(oid) FROM pg_proc WHERE oid = to_regprocedure('public.is_meeting_member(uuid, uuid)')), 'MISSING')
UNION ALL
SELECT 'meeting_participants_has_status_role_user_id_meeting_id',
       ((SELECT count(*) FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'meeting_participants'
          AND column_name IN ('status', 'role', 'user_id', 'meeting_id')) = 4)::text
UNION ALL
SELECT 'meeting_participants_status_check', coalesce((SELECT string_agg(pg_get_constraintdef(c.oid), ' | ') FROM pg_constraint c
        WHERE c.conrelid = to_regclass('public.meeting_participants') AND c.contype = 'c' AND pg_get_constraintdef(c.oid) ILIKE '%status%'), 'none')
UNION ALL
SELECT 'policies_that_call_is_meeting_member', coalesce((SELECT string_agg(schemaname || '.' || tablename || ': ' || policyname, ' | ' ORDER BY tablename, policyname)
        FROM pg_policies WHERE coalesce(qual, '') ILIKE '%is_meeting_member%' OR coalesce(with_check, '') ILIKE '%is_meeting_member%'), 'none')
UNION ALL
SELECT 'own_row_update_policy_present', EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'meeting_participants'
        AND policyname = 'User updates own participant row')::text
UNION ALL
SELECT 'existing_triggers_on_meeting_participants', coalesce((SELECT string_agg(tgname, ', ') FROM pg_trigger
        WHERE tgrelid = to_regclass('public.meeting_participants') AND NOT tgisinternal), 'none')
UNION ALL
SELECT 'this_lot_already_applied_(expect_false)', (to_regprocedure('public.guard_meeting_participant_self_update()') IS NOT NULL)::text
UNION ALL
-- How many people lose access when this lot is applied (they were denied or removed by a host). Counted without reading any name.
SELECT 'rows_by_status', coalesce((SELECT (xpath('/row/s/text()', query_to_xml(
          'SELECT string_agg(status || ''='' || n, '', '' ORDER BY status) AS s FROM (SELECT status, count(*) AS n FROM public.meeting_participants GROUP BY status) t',
          false, true, '')))[1]::text WHERE to_regclass('public.meeting_participants') IS NOT NULL), 'no rows or no table');
