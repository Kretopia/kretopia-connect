-- LOT S9 -- who agreed to a recording, when, and to which wording -- 02 APPLY. One transaction. A second run is refused.
-- The table stores the exact wording the person saw. The wording itself still needs legal review; this lot does not write it.
BEGIN;

DO $$
BEGIN
  IF (SELECT count(*) FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'meetings' AND column_name IN ('id', 'host_id')) <> 2
     OR to_regprocedure('public.is_meeting_member(uuid, uuid)') IS NULL THEN
    RAISE EXCEPTION 'S9 stopped: public.meetings or is_meeting_member is not what this lot expects. Is this the kretopia-app database?';
  END IF;
  IF to_regclass('public.recording_consents') IS NOT NULL THEN RAISE EXCEPTION 'S9 stopped: this lot is already applied.'; END IF;
END $$;

CREATE TABLE public.recording_consents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  meeting_id uuid NOT NULL REFERENCES public.meetings(id) ON DELETE CASCADE,
  user_id uuid NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  profile_booking_id uuid NULL,       -- a guest without an account who booked: written by the server only
  context text NOT NULL CHECK (context IN ('create_meeting', 'book_meeting', 'join', 'start_recording')),
  wording_version text NOT NULL CHECK (length(wording_version) BETWEEN 1 AND 40),
  wording text NOT NULL CHECK (length(wording) BETWEEN 1 AND 2000),
  consented_at timestamptz NOT NULL DEFAULT now(),
  withdrawn_at timestamptz NULL,
  CONSTRAINT recording_consents_person_check CHECK (user_id IS NOT NULL OR profile_booking_id IS NOT NULL),
  CONSTRAINT recording_consents_withdrawal_check CHECK (withdrawn_at IS NULL OR withdrawn_at >= consented_at)
);
-- One live consent per person, meeting and wording.
CREATE UNIQUE INDEX recording_consents_one_live ON public.recording_consents (meeting_id, user_id, wording_version) WHERE withdrawn_at IS NULL AND user_id IS NOT NULL;
CREATE INDEX recording_consents_user ON public.recording_consents (user_id);

-- A consent is a record: nothing in it changes, except that it can be withdrawn, once.
CREATE FUNCTION public.guard_recording_consents() RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $f$
BEGIN
  IF OLD.withdrawn_at IS NOT NULL OR NEW.withdrawn_at IS NULL
     OR (to_jsonb(NEW) - 'withdrawn_at') IS DISTINCT FROM (to_jsonb(OLD) - 'withdrawn_at') THEN
    RAISE EXCEPTION 'A recording consent can only be withdrawn, once; it cannot be edited' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$f$;
REVOKE ALL ON FUNCTION public.guard_recording_consents() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER trg_guard_recording_consents BEFORE UPDATE ON public.recording_consents
  FOR EACH ROW EXECUTE FUNCTION public.guard_recording_consents();

ALTER TABLE public.recording_consents ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.recording_consents FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON public.recording_consents TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.recording_consents TO service_role;
CREATE POLICY "A person reads their own consents and a host those of their meeting" ON public.recording_consents FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid())
         OR EXISTS (SELECT 1 FROM public.meetings m WHERE m.id = recording_consents.meeting_id AND m.host_id = (SELECT auth.uid())));

-- The signed-in person records their own consent, for a meeting they belong to. Nobody can consent for someone else.
CREATE FUNCTION public.record_recording_consent(_meeting_id uuid, _context text, _wording_version text, _wording text) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $f$
DECLARE v_uid uuid := auth.uid(); v_id uuid;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Not signed in' USING ERRCODE = '42501'; END IF;
  -- The same answer for a meeting that does not exist and one the caller does not belong to.
  IF _meeting_id IS NULL OR NOT public.is_meeting_member(_meeting_id, v_uid) THEN RAISE EXCEPTION 'Meeting not found' USING ERRCODE = '42501'; END IF;
  INSERT INTO public.recording_consents (meeting_id, user_id, context, wording_version, wording)
  VALUES (_meeting_id, v_uid, _context, _wording_version, _wording)
  ON CONFLICT (meeting_id, user_id, wording_version) WHERE withdrawn_at IS NULL AND user_id IS NOT NULL DO NOTHING
  RETURNING id INTO v_id;
  IF v_id IS NULL THEN
    SELECT rc.id INTO v_id FROM public.recording_consents rc
     WHERE rc.meeting_id = _meeting_id AND rc.user_id = v_uid AND rc.wording_version = _wording_version AND rc.withdrawn_at IS NULL;
  END IF;
  RETURN v_id;
END;
$f$;

-- The signed-in person withdraws their consent to the recording of a meeting. Returns how many live consents were withdrawn.
CREATE FUNCTION public.withdraw_recording_consent(_meeting_id uuid) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $f$
DECLARE v_uid uuid := auth.uid(); v_n integer;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Not signed in' USING ERRCODE = '42501'; END IF;
  UPDATE public.recording_consents rc SET withdrawn_at = now()
   WHERE rc.meeting_id = _meeting_id AND rc.user_id = v_uid AND rc.withdrawn_at IS NULL;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  RETURN v_n;
END;
$f$;

REVOKE ALL ON FUNCTION public.record_recording_consent(uuid, text, text, text), public.withdraw_recording_consent(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.record_recording_consent(uuid, text, text, text), public.withdraw_recording_consent(uuid) TO authenticated;

COMMIT;
