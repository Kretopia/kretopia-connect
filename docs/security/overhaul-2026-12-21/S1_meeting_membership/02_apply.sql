-- LOT S1 -- a denied or removed person stops being a meeting member -- 02 APPLY. One transaction. Run 01_preflight.sql first.
-- An error anywhere means nothing was changed. A second run is refused.
BEGIN;

DO $$
DECLARE v_unknown text;
BEGIN
  IF to_regprocedure('public.is_meeting_member(uuid, uuid)') IS NULL THEN
    RAISE EXCEPTION 'S1 stopped: public.is_meeting_member(uuid, uuid) does not exist here. Is this the kretopia-app database?';
  END IF;
  IF (SELECT proargnames FROM pg_proc WHERE oid = to_regprocedure('public.is_meeting_member(uuid, uuid)')) IS DISTINCT FROM ARRAY['_meeting_id', '_user_id'] THEN
    RAISE EXCEPTION 'S1 stopped: is_meeting_member has other argument names than _meeting_id, _user_id. Paste the preflight result back.';
  END IF;
  IF to_regprocedure('public.guard_meeting_participant_self_update()') IS NOT NULL THEN
    RAISE EXCEPTION 'S1 stopped: this lot is already applied (the guard function exists).';
  END IF;
  IF (SELECT count(*) FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'meeting_participants'
        AND column_name IN ('status', 'role', 'user_id', 'meeting_id')) <> 4
     OR NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'meetings' AND column_name = 'host_id') THEN
    RAISE EXCEPTION 'S1 stopped: meeting_participants or meetings does not have the expected columns.';
  END IF;
  -- The rule below names six statuses. A status this script does not know must be looked at by a person first.
  SELECT string_agg(DISTINCT status, ', ') INTO v_unknown FROM public.meeting_participants
   WHERE status NOT IN ('invited', 'knocking', 'joined', 'left', 'denied', 'removed');
  IF v_unknown IS NOT NULL THEN
    RAISE EXCEPTION 'S1 stopped: meeting_participants holds statuses this lot does not know: %', v_unknown;
  END IF;
END $$;

-- What this lot replaces, kept for 04_rollback.sql. No member can read or write this table.
CREATE TABLE IF NOT EXISTS public.overhaul_sql_backup (
  lot text NOT NULL, object text NOT NULL, definition text NOT NULL, saved_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (lot, object)
);
ALTER TABLE public.overhaul_sql_backup ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.overhaul_sql_backup FROM PUBLIC, anon, authenticated;

INSERT INTO public.overhaul_sql_backup (lot, object, definition)
SELECT 'S1', 'public.is_meeting_member(uuid, uuid)', pg_get_functiondef(to_regprocedure('public.is_meeting_member(uuid, uuid)'));

-- 1. Membership: the host, or a participant row that was not denied or removed. Same name, arguments and settings as before, so
--    every policy that calls it (meetings, participants, recordings, transcripts, the recordings bucket) follows without being touched.
CREATE OR REPLACE FUNCTION public.is_meeting_member(_meeting_id uuid, _user_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.meetings m WHERE m.id = _meeting_id AND m.host_id = _user_id
  ) OR EXISTS (
    SELECT 1 FROM public.meeting_participants p
    WHERE p.meeting_id = _meeting_id AND p.user_id = _user_id
      AND p.status NOT IN ('denied', 'removed')
  );
$$;

-- 2. A person who is not the host may only move the status of their own row forward. The server (no signed-in user) and the host
--    are not affected.
CREATE FUNCTION public.guard_meeting_participant_self_update()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_uid uuid := auth.uid();
BEGIN
  IF v_uid IS NULL THEN RETURN NEW; END IF;
  IF EXISTS (SELECT 1 FROM public.meetings m WHERE m.id = OLD.meeting_id AND m.host_id = v_uid) THEN RETURN NEW; END IF;

  IF NEW.meeting_id IS DISTINCT FROM OLD.meeting_id OR NEW.user_id IS DISTINCT FROM OLD.user_id OR NEW.role IS DISTINCT FROM OLD.role THEN
    RAISE EXCEPTION 'A participant cannot change the meeting, the person or the role of a participant row' USING ERRCODE = '42501';
  END IF;
  IF OLD.status IN ('denied', 'removed') THEN
    RAISE EXCEPTION 'A denied or removed participant cannot change their participant row' USING ERRCODE = '42501';
  END IF;
  IF NEW.status IS DISTINCT FROM OLD.status AND NOT (
       (OLD.status = 'invited' AND NEW.status IN ('knocking', 'joined', 'left'))
    OR (OLD.status IN ('joined', 'left') AND NEW.status IN ('joined', 'left'))
  ) THEN
    RAISE EXCEPTION 'This change of participant status is decided by the host' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.guard_meeting_participant_self_update() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER trg_guard_meeting_participant_self_update
  BEFORE UPDATE ON public.meeting_participants
  FOR EACH ROW EXECUTE FUNCTION public.guard_meeting_participant_self_update();

COMMIT;
