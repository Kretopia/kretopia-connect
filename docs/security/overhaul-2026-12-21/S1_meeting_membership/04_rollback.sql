-- LOT S1 -- 04 ROLLBACK. Only if needed. One transaction. Puts back the exact definition 02_apply.sql saved.
-- After this, a denied or removed person is a meeting member again.
BEGIN;
DO $$
DECLARE v_def text;
BEGIN
  SELECT definition INTO v_def FROM public.overhaul_sql_backup WHERE lot = 'S1' AND object = 'public.is_meeting_member(uuid, uuid)';
  IF v_def IS NULL THEN RAISE EXCEPTION 'S1 rollback stopped: no saved definition. Was the lot applied?'; END IF;
  EXECUTE v_def;
END $$;
DROP TRIGGER IF EXISTS trg_guard_meeting_participant_self_update ON public.meeting_participants;
DROP FUNCTION IF EXISTS public.guard_meeting_participant_self_update();
DELETE FROM public.overhaul_sql_backup WHERE lot = 'S1';
COMMIT;
