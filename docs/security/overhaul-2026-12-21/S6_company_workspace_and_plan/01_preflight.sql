-- LOT S6 -- company workspace, its members and its plan state (Free, Company Pro, 30-day evaluation) -- 01 PREFLIGHT.
-- Read-only. SQL Editor of "kretopia-app" only. Paste the whole result back before running 02_apply.sql.
--
-- 02_apply.sql creates the company tables only when they are absent, then adds the plan state. It changes no existing table and no row.
-- If the company tables already exist, they are kept exactly as they are and only the plan state is added.
SELECT 'server_version' AS finding, current_setting('server_version') AS detail
UNION ALL SELECT 'auth_users_exists', (to_regclass('auth.users') IS NOT NULL)::text
UNION ALL SELECT 'organizations_exists', (to_regclass('public.organizations') IS NOT NULL)::text
UNION ALL SELECT 'organization_members_exists', (to_regclass('public.organization_members') IS NOT NULL)::text
UNION ALL SELECT 'organizations_columns', coalesce((SELECT string_agg(column_name || ' ' || data_type, ', ' ORDER BY ordinal_position)
        FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'organizations'), 'none')
UNION ALL SELECT 'organization_members_columns', coalesce((SELECT string_agg(column_name || ' ' || data_type, ', ' ORDER BY ordinal_position)
        FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'organization_members'), 'none')
UNION ALL SELECT 'policies_on_company_tables', coalesce((SELECT string_agg(tablename || ' [' || cmd || '] ' || policyname, ' | ' ORDER BY tablename, policyname)
        FROM pg_policies WHERE schemaname = 'public' AND tablename IN ('organizations', 'organization_members')), 'none')
-- If true, a company admin can today add members without any seat limit and give themselves the owner role. Report it; this lot does not change it.
UNION ALL SELECT 'admins_can_write_membership_directly_(review_if_true)', EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public'
        AND tablename = 'organization_members' AND cmd IN ('ALL', 'INSERT', 'UPDATE'))::text
UNION ALL SELECT 'is_org_member_exists', (to_regprocedure('public.is_org_member(uuid, uuid)') IS NOT NULL)::text
UNION ALL SELECT 'is_org_admin_exists', (to_regprocedure('public.is_org_admin(uuid, uuid)') IS NOT NULL)::text
UNION ALL SELECT 'create_organization_exists', (to_regprocedure('public.create_organization(text)') IS NOT NULL)::text
UNION ALL SELECT 'this_lot_already_applied_(expect_false)', (to_regclass('public.company_plan_state') IS NOT NULL)::text
UNION ALL SELECT 'names_this_lot_uses_are_free_(expect_true)', (to_regprocedure('public.company_plan(uuid, timestamptz)') IS NULL
        AND to_regprocedure('public.my_company_plan(uuid)') IS NULL AND to_regprocedure('public.start_company_trial(uuid)') IS NULL)::text;
