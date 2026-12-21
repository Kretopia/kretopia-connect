-- LOT S2 -- a meeting link can be replaced, can expire, and remembers who entered through it -- 02 APPLY. One transaction.
-- Additive: three nullable columns and one function. Nothing reads the columns until the code that uses them is deployed.
BEGIN;

DO $$
BEGIN
  IF (SELECT count(*) FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'meetings'
        AND column_name IN ('share_token', 'host_id')) <> 2 THEN
    RAISE EXCEPTION 'S2 stopped: public.meetings does not have share_token and host_id. Is this the kretopia-app database?';
  END IF;
  IF to_regprocedure('public.rotate_meeting_share_token(uuid, boolean)') IS NOT NULL THEN
    RAISE EXCEPTION 'S2 stopped: this lot is already applied.';
  END IF;
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public'
              AND ((table_name = 'meetings' AND column_name = 'share_token_expires_at')
                OR (table_name = 'meeting_participants' AND column_name IN ('joined_via', 'status_before_removal')))) THEN
    RAISE EXCEPTION 'S2 stopped: one of the columns this lot adds already exists. Paste the preflight result back.';
  END IF;
END $$;

-- NULL = no expiry, which is today's behaviour.
ALTER TABLE public.meetings ADD COLUMN share_token_expires_at timestamptz NULL;
-- NULL = unknown, which is every row that exists today.
ALTER TABLE public.meeting_participants ADD COLUMN joined_via text NULL
  CONSTRAINT meeting_participants_joined_via_check CHECK (joined_via IS NULL OR joined_via IN ('host', 'invite', 'link', 'knock'));
-- The status a row had before a link replacement removed it, so the host can see what was undone.
ALTER TABLE public.meeting_participants ADD COLUMN status_before_removal text NULL;

-- The host replaces the link. The old link stops opening the meeting at once. With _revoke_link_attendees, the people recorded as
-- having entered through the link are removed too. Returns the new link token, to the host only.
CREATE FUNCTION public.rotate_meeting_share_token(_meeting_id uuid, _revoke_link_attendees boolean DEFAULT false)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_uid uuid := auth.uid(); v_token text;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Not signed in' USING ERRCODE = '42501'; END IF;
  -- The same answer for a meeting that does not exist and one the caller does not host.
  IF NOT EXISTS (SELECT 1 FROM public.meetings m WHERE m.id = _meeting_id AND m.host_id = v_uid FOR UPDATE) THEN
    RAISE EXCEPTION 'Meeting not found' USING ERRCODE = '42501';
  END IF;
  v_token := replace(gen_random_uuid()::text, '-', '');
  UPDATE public.meetings SET share_token = v_token WHERE id = _meeting_id;
  IF coalesce(_revoke_link_attendees, false) THEN
    UPDATE public.meeting_participants
       SET status_before_removal = status, status = 'removed'
     WHERE meeting_id = _meeting_id AND joined_via = 'link' AND status NOT IN ('denied', 'removed');
  END IF;
  RETURN v_token;
END;
$$;
REVOKE ALL ON FUNCTION public.rotate_meeting_share_token(uuid, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rotate_meeting_share_token(uuid, boolean) TO authenticated;

COMMIT;
