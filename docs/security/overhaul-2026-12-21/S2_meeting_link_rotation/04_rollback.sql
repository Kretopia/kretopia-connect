-- LOT S2 -- 04 ROLLBACK. Only if needed. One transaction.
-- Refuses while a row records a link entry or a removal by link replacement, so that record is never discarded silently.
BEGIN;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.meeting_participants WHERE joined_via IS NOT NULL OR status_before_removal IS NOT NULL)
     OR EXISTS (SELECT 1 FROM public.meetings WHERE share_token_expires_at IS NOT NULL) THEN
    RAISE EXCEPTION 'S2 rollback stopped: rows already use the new columns. Export them first, then drop the columns by hand.';
  END IF;
END $$;
DROP FUNCTION IF EXISTS public.rotate_meeting_share_token(uuid, boolean);
ALTER TABLE public.meeting_participants DROP COLUMN IF EXISTS status_before_removal;
ALTER TABLE public.meeting_participants DROP COLUMN IF EXISTS joined_via;
ALTER TABLE public.meetings DROP COLUMN IF EXISTS share_token_expires_at;
COMMIT;
