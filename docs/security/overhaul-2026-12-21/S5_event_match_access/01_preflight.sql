-- LOT S5 -- only accepted event team members manage guest matches, and the rules are named for what they do (SEC-15, SEC-16 part)
-- 01 PREFLIGHT. Read-only. SQL Editor of "kretopia-app" only.
--
-- is_event_project_member() is true for ANY collaborator row of the event's project: a person who was only invited, or who declined,
-- can read and edit every guest match of the event. The two rules that use it are called "Hosts can ...", which is not what they
-- check. 02_apply.sql counts accepted collaborators only and renames the two rules. It changes no row.
SELECT 'is_event_project_member_exists' AS finding, (to_regprocedure('public.is_event_project_member(uuid, uuid)') IS NOT NULL)::text AS detail
UNION ALL
SELECT 'is_event_project_member_argument_names_(expect__event_id,_user_id)',
       coalesce((SELECT array_to_string(proargnames, ',') FROM pg_proc WHERE oid = to_regprocedure('public.is_event_project_member(uuid, uuid)')), 'MISSING')
UNION ALL
SELECT 'is_event_project_member_already_checks_accepted_(expect_false)',
       coalesce((SELECT (prosrc ILIKE '%accepted%')::text FROM pg_proc WHERE oid = to_regprocedure('public.is_event_project_member(uuid, uuid)')), 'MISSING')
UNION ALL
SELECT 'is_event_project_member_current_definition',
       coalesce((SELECT pg_get_functiondef(oid) FROM pg_proc WHERE oid = to_regprocedure('public.is_event_project_member(uuid, uuid)')), 'MISSING')
UNION ALL
SELECT 'everything_that_calls_it', coalesce((SELECT string_agg(schemaname || '.' || tablename || ': ' || policyname || ' [' || cmd || ']', ' | ' ORDER BY tablename, policyname)
        FROM pg_policies WHERE coalesce(qual, '') ILIKE '%is_event_project_member%' OR coalesce(with_check, '') ILIKE '%is_event_project_member%'), 'none')
UNION ALL
SELECT 'projects_has_event_id_and_created_by',
       ((SELECT count(*) FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'projects' AND column_name IN ('event_id', 'created_by')) = 2)::text
UNION ALL
SELECT 'project_collaborators_has_status_user_id_project_id',
       ((SELECT count(*) FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'project_collaborators'
          AND column_name IN ('status', 'user_id', 'project_id')) = 3)::text
UNION ALL
SELECT 'project_collaborators_status_type', coalesce((SELECT data_type || ' ' || coalesce(udt_name, '') FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = 'project_collaborators' AND column_name = 'status'), 'MISSING')
UNION ALL
SELECT 'collaborator_rows_by_status', coalesce((SELECT (xpath('/row/s/text()', query_to_xml(
          'SELECT string_agg(status::text || ''='' || n, '', '' ORDER BY status::text) AS s FROM (SELECT status, count(*) AS n FROM public.project_collaborators GROUP BY status) t',
          false, true, '')))[1]::text WHERE to_regclass('public.project_collaborators') IS NOT NULL), 'no rows or no table');
