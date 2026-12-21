-- LOT S5 -- only accepted event team members manage guest matches -- 02 APPLY. One transaction. Run 01_preflight.sql first.
BEGIN;

DO $$
BEGIN
  IF to_regprocedure('public.is_event_project_member(uuid, uuid)') IS NULL THEN
    RAISE EXCEPTION 'S5 stopped: public.is_event_project_member(uuid, uuid) does not exist here.';
  END IF;
  IF (SELECT proargnames FROM pg_proc WHERE oid = to_regprocedure('public.is_event_project_member(uuid, uuid)')) IS DISTINCT FROM ARRAY['_event_id', '_user_id'] THEN
    RAISE EXCEPTION 'S5 stopped: is_event_project_member has other argument names than _event_id, _user_id.';
  END IF;
  IF (SELECT count(*) FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'projects' AND column_name IN ('event_id', 'created_by')) <> 2
     OR (SELECT count(*) FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'project_collaborators'
          AND column_name IN ('status', 'user_id', 'project_id')) <> 3 THEN
    RAISE EXCEPTION 'S5 stopped: projects or project_collaborators does not have the expected columns.';
  END IF;
  -- If no collaborator anywhere is "accepted", the word means something else here and this rule would lock every team out.
  IF NOT EXISTS (SELECT 1 FROM public.project_collaborators WHERE status::text = 'accepted') THEN
    RAISE EXCEPTION 'S5 stopped: no collaborator row has the status accepted. Paste the preflight result back.';
  END IF;
  IF to_regclass('public.overhaul_sql_backup') IS NOT NULL AND EXISTS (SELECT 1 FROM public.overhaul_sql_backup WHERE lot = 'S5') THEN
    RAISE EXCEPTION 'S5 stopped: this lot is already applied.';
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS public.overhaul_sql_backup (
  lot text NOT NULL, object text NOT NULL, definition text NOT NULL, saved_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (lot, object)
);
ALTER TABLE public.overhaul_sql_backup ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.overhaul_sql_backup FROM PUBLIC, anon, authenticated;

INSERT INTO public.overhaul_sql_backup (lot, object, definition)
SELECT 'S5', 'public.is_event_project_member(uuid, uuid)', pg_get_functiondef(to_regprocedure('public.is_event_project_member(uuid, uuid)'));

-- 1. The owner of the event's project, or a collaborator who accepted. Same name, arguments and settings as before.
CREATE OR REPLACE FUNCTION public.is_event_project_member(_event_id uuid, _user_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.projects p
     WHERE p.event_id = _event_id
       AND (p.created_by = _user_id
            OR EXISTS (SELECT 1 FROM public.project_collaborators pc
                        WHERE pc.project_id = p.id AND pc.user_id = _user_id AND pc.status::text = 'accepted'))
  );
$$;

-- 2. Names that say what the rules check. Only when the old name exists and the new one does not.
DO $$
DECLARE r record;
BEGIN
  FOR r IN SELECT * FROM (VALUES
      ('Hosts can view event matches', 'Event team members can view event matches'),
      ('Hosts can manage matches', 'Event team members can manage event matches')) AS t(old_name, new_name) LOOP
    IF EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'event_guest_matches' AND policyname = r.old_name)
       AND NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'event_guest_matches' AND policyname = r.new_name) THEN
      EXECUTE format('ALTER POLICY %I ON public.event_guest_matches RENAME TO %I', r.old_name, r.new_name);
      INSERT INTO public.overhaul_sql_backup (lot, object, definition) VALUES ('S5', 'policy renamed to ' || r.new_name, r.old_name);
    END IF;
  END LOOP;
END $$;

COMMIT;
