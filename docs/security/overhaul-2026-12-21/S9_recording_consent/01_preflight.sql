-- LOT S9 -- who agreed to a recording, when, and to which wording (UX-04) -- 01 PREFLIGHT.
-- Read-only. Paste the whole result back before running 02_apply.sql. The lot creates one table, one trigger and two functions; it
-- changes no existing table and no row. Best after S1, so that a removed attendee cannot record a consent.
SELECT 'meetings_has_id_and_host_id_(expect_true)' AS finding, ((SELECT count(*) FROM information_schema.columns WHERE table_schema = 'public'
        AND table_name = 'meetings' AND column_name IN ('id', 'host_id')) = 2)::text AS detail
UNION ALL SELECT 'is_meeting_member_exists_(expect_true)', (to_regprocedure('public.is_meeting_member(uuid, uuid)') IS NOT NULL)::text
UNION ALL SELECT 'lot_S1_is_applied_(recommended)', (to_regprocedure('public.guard_meeting_participant_self_update()') IS NOT NULL)::text
UNION ALL SELECT 'this_lot_already_applied_(expect_false)', (to_regclass('public.recording_consents') IS NOT NULL)::text
UNION ALL SELECT 'names_this_lot_uses_are_free_(expect_true)', (NOT EXISTS (SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
        WHERE n.nspname = 'public' AND p.proname IN ('record_recording_consent', 'withdraw_recording_consent', 'guard_recording_consents')))::text;
