-- LOT S5 -- 04 ROLLBACK. Only if needed. One transaction. Puts back the saved function and the old rule names.
-- After this, an invited or declined collaborator can again read and edit the event's guest matches.
BEGIN;
DO $$
DECLARE v_def text; r record;
BEGIN
  SELECT definition INTO v_def FROM public.overhaul_sql_backup WHERE lot = 'S5' AND object = 'public.is_event_project_member(uuid, uuid)';
  IF v_def IS NULL THEN RAISE EXCEPTION 'S5 rollback stopped: no saved definition. Was the lot applied?'; END IF;
  EXECUTE v_def;
  FOR r IN SELECT substr(object, length('policy renamed to ') + 1) AS new_name, definition AS old_name
             FROM public.overhaul_sql_backup WHERE lot = 'S5' AND object LIKE 'policy renamed to %' LOOP
    IF EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'event_guest_matches' AND policyname = r.new_name) THEN
      EXECUTE format('ALTER POLICY %I ON public.event_guest_matches RENAME TO %I', r.new_name, r.old_name);
    END IF;
  END LOOP;
  DELETE FROM public.overhaul_sql_backup WHERE lot = 'S5';
END $$;
COMMIT;
