-- LOT S9 -- 04 ROLLBACK. Only if needed. One transaction. Refused as soon as one consent is stored: a consent record is evidence.
BEGIN;
DO $$
BEGIN
  IF to_regclass('public.recording_consents') IS NULL THEN RAISE EXCEPTION 'S9 rollback stopped: the lot is not applied.'; END IF;
  IF EXISTS (SELECT 1 FROM public.recording_consents) THEN
    RAISE EXCEPTION 'S9 rollback stopped: consents are stored. Nothing was removed.';
  END IF;
END $$;
DROP FUNCTION public.withdraw_recording_consent(uuid);
DROP FUNCTION public.record_recording_consent(uuid, text, text, text);
DROP TABLE public.recording_consents;
DROP FUNCTION public.guard_recording_consents();
COMMIT;
