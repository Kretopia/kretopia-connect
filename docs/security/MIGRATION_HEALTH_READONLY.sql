-- READ-ONLY migration/schema health check. Changes nothing, never raises an error whatever exists or not.
-- Run on EACH backend separately (production legacy backend, and the Lovable Cloud backend) and keep both outputs.
-- One query on purpose: the SQL editor shows only the result of the last statement.
-- Reads only catalogs (pg_catalog, information_schema) plus the migration ledger table when it exists.
-- It reads no application rows, so it exposes no user data.
--
-- precheck : none needed (read-only).  postcheck: none.  rollback: none (nothing is written).
--
-- Statuses: OK = nothing to do. REVIEW = a human decides (may be intended). PROBLEM = fix proposed in docs/audit/MIGRATION_HEALTH_2026-12-10.md.
-- INFO = a number or a definition, not a verdict. Sections are numbered; sort by section, then status.

WITH
ledger AS (
  SELECT CASE WHEN to_regclass('supabase_migrations.schema_migrations') IS NULL THEN NULL ELSE
    (xpath('/row/c/text()', query_to_xml('SELECT count(*) AS c FROM supabase_migrations.schema_migrations', false, true, '')))[1]::text END AS n,
  CASE WHEN to_regclass('supabase_migrations.schema_migrations') IS NULL THEN NULL ELSE
    (xpath('/row/c/text()', query_to_xml('SELECT count(*) AS c FROM (SELECT version FROM supabase_migrations.schema_migrations GROUP BY version HAVING count(*) > 1) d', false, true, '')))[1]::text END AS dups,
  CASE WHEN to_regclass('supabase_migrations.schema_migrations') IS NULL THEN NULL ELSE
    (xpath('/row/c/text()', query_to_xml('SELECT min(version)||'' .. ''||max(version) AS c FROM supabase_migrations.schema_migrations', false, true, '')))[1]::text END AS span
),
rel AS (  -- ordinary + partitioned tables in public
  SELECT c.oid, c.relname, c.relrowsecurity AS rls, c.relforcerowsecurity AS forced
    FROM pg_class c WHERE c.relnamespace = 'public'::regnamespace AND c.relkind IN ('r','p')
),
pol AS (
  SELECT p.polrelid, p.polname, p.polcmd, p.polroles, p.polpermissive,
         pg_get_expr(p.polqual, p.polrelid) AS q, pg_get_expr(p.polwithcheck, p.polrelid) AS wc,
         CASE WHEN p.polroles = '{0}' THEN 'public' ELSE
           (SELECT string_agg(r.rolname, ',' ORDER BY r.rolname) FROM pg_roles r WHERE r.oid = ANY (p.polroles)) END AS roles
    FROM pg_policy p
),
fn AS (
  SELECT p.oid, p.proname, p.prosecdef, p.proconfig, pg_get_function_identity_arguments(p.oid) AS args
    FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace AND p.prokind IN ('f','p')
),
fk AS (
  SELECT con.oid, con.conname, con.conrelid, con.confrelid, con.conkey, c.relname
    FROM pg_constraint con JOIN pg_class c ON c.oid = con.conrelid
   WHERE con.contype = 'f' AND c.relnamespace = 'public'::regnamespace
),
fk_noidx AS (
  SELECT f.* FROM fk f
   WHERE NOT EXISTS (
     SELECT 1 FROM pg_index i
      WHERE i.indrelid = f.conrelid AND i.indisvalid
        AND (i.indkey::int2[])[0:cardinality(f.conkey) - 1] = f.conkey)
)
SELECT section, status, item, detail FROM (
  -- 1. ledger
  SELECT 1 AS section, 'INFO' AS status, 'migrations recorded in ledger' AS item,
         coalesce((SELECT n FROM ledger), 'ledger table not found') AS detail
  UNION ALL SELECT 1, 'INFO', 'ledger version span', coalesce((SELECT span FROM ledger), 'n/a')
  UNION ALL SELECT 1, CASE WHEN coalesce((SELECT dups FROM ledger), '0') = '0' THEN 'OK' ELSE 'PROBLEM' END,
         'duplicate ledger versions', coalesce((SELECT dups FROM ledger), 'n/a')
  -- 2. sizes
  UNION ALL SELECT 2, 'INFO', 'public tables', (SELECT count(*)::text FROM rel)
  UNION ALL SELECT 2, 'INFO', 'public functions/procedures', (SELECT count(*)::text FROM fn)
  UNION ALL SELECT 2, 'INFO', 'public SECURITY DEFINER functions', (SELECT count(*)::text FROM fn WHERE prosecdef)
  UNION ALL SELECT 2, 'INFO', 'RLS policies in public', (SELECT count(*)::text FROM pol JOIN rel ON rel.oid = pol.polrelid)
  -- 3. tables without RLS
  UNION ALL SELECT 3, 'PROBLEM', 'table without RLS: ' || relname, 'ALTER TABLE ... ENABLE ROW LEVEL SECURITY is missing; any API role with a grant can read/write it'
    FROM rel WHERE NOT rls
  UNION ALL SELECT 3, 'OK', 'tables without RLS', '0' WHERE NOT EXISTS (SELECT 1 FROM rel WHERE NOT rls)
  -- 4. RLS on but zero policies = deny-all for API roles (fine for service-only tables, check it is intended)
  UNION ALL SELECT 4, 'REVIEW', 'RLS on, no policy (deny-all): ' || relname, 'intended only for service-role-only tables'
    FROM rel WHERE rls AND NOT EXISTS (SELECT 1 FROM pol WHERE pol.polrelid = rel.oid)
  -- 5. permissive write policies that always pass
  UNION ALL SELECT 5, CASE WHEN roles IN ('service_role') THEN 'OK' ELSE 'REVIEW' END,
         'always-true write policy on ' || r.relname,
         'policy "' || polname || '" cmd=' || CASE polcmd WHEN 'r' THEN 'SELECT' WHEN 'a' THEN 'INSERT' WHEN 'w' THEN 'UPDATE' WHEN 'd' THEN 'DELETE' ELSE 'ALL' END || ' roles=' || coalesce(roles, '?')
    FROM pol JOIN rel r ON r.oid = pol.polrelid
   WHERE polpermissive AND polcmd <> 'r'
     AND (lower(coalesce(q, '')) IN ('true', '(true)') OR lower(coalesce(wc, '')) IN ('true', '(true)'))
  UNION ALL SELECT 5, 'INFO', 'always-true SELECT policies (public read)', count(*)::text
    FROM pol JOIN rel r ON r.oid = pol.polrelid
   WHERE polpermissive AND polcmd = 'r' AND lower(coalesce(q, '')) IN ('true', '(true)')
  -- 6. SECURITY DEFINER without a fixed search_path
  UNION ALL SELECT 6, 'PROBLEM', 'SECURITY DEFINER without search_path: ' || proname || '(' || args || ')',
         'add SET search_path = public (or the schemas it needs)'
    FROM fn WHERE prosecdef AND NOT EXISTS (SELECT 1 FROM unnest(coalesce(proconfig, '{}'::text[])) c WHERE c LIKE 'search_path=%')
  -- 7. SECURITY DEFINER executable by anon or PUBLIC
  UNION ALL SELECT 7, 'REVIEW', 'anon can EXECUTE definer function: ' || proname || '(' || args || ')',
         'fine for deliberate public RPCs; otherwise REVOKE EXECUTE ... FROM anon, PUBLIC'
    FROM fn WHERE prosecdef AND has_function_privilege('anon', oid, 'EXECUTE')
  -- 8. API roles holding write privileges on tables (RLS is the only guard)
  UNION ALL SELECT 8, 'REVIEW', 'anon has write grant on ' || table_name, string_agg(DISTINCT privilege_type, ',' ORDER BY privilege_type)
    FROM information_schema.role_table_grants
   WHERE grantee = 'anon' AND table_schema = 'public' AND privilege_type IN ('INSERT','UPDATE','DELETE','TRUNCATE')
   GROUP BY table_name
  -- 9. foreign keys without a supporting index
  UNION ALL SELECT 9, 'REVIEW', 'FK without index: ' || relname || '.' || conname,
         'columns ' || (SELECT string_agg(a.attname, ',') FROM pg_attribute a WHERE a.attrelid = conrelid AND a.attnum = ANY (conkey))
    FROM fk_noidx
  UNION ALL SELECT 9, 'INFO', 'FKs total / without index', (SELECT count(*) FROM fk)::text || ' / ' || (SELECT count(*) FROM fk_noidx)::text
  -- 10. invalid or duplicate indexes
  UNION ALL SELECT 10, 'PROBLEM', 'invalid index: ' || c.relname, 'left by an interrupted CREATE INDEX CONCURRENTLY; drop and recreate'
    FROM pg_index i JOIN pg_class c ON c.oid = i.indexrelid
   WHERE NOT i.indisvalid AND c.relnamespace = 'public'::regnamespace
  -- 11. objects the smoke tests need (existence only)
  UNION ALL SELECT 11, CASE WHEN to_regclass('public.' || t) IS NULL THEN 'PROBLEM' ELSE 'OK' END, 'smoke table: ' || t,
         CASE WHEN to_regclass('public.' || t) IS NULL THEN 'missing' ELSE 'present' END
    FROM unnest(ARRAY['profiles','projects','project_collaborators','applications','milestones','invoices','wallets',
                      'guest_rsvps','sound_stages','notifications','meetings','meeting_participants','meeting_recordings']) AS t
  -- 12. enum types: count only
  UNION ALL SELECT 12, 'INFO', 'enum types in public', (SELECT count(*)::text FROM pg_type t WHERE t.typnamespace = 'public'::regnamespace AND t.typtype = 'e')
) x
ORDER BY section, CASE status WHEN 'PROBLEM' THEN 0 WHEN 'REVIEW' THEN 1 WHEN 'INFO' THEN 2 ELSE 3 END, item;
