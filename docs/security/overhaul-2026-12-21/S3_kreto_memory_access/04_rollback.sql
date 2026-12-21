-- LOT S3 -- 04 ROLLBACK. Only if needed. One transaction. Puts back the saved touch_copilot_memory.
-- It does NOT give visitors or members the right to call the two functions back: that would reopen the finding. The rights that
-- existed before are listed by the last statement, for a decision by hand.
BEGIN;
DO $$
DECLARE v_def text;
BEGIN
  SELECT definition INTO v_def FROM public.overhaul_sql_backup WHERE lot = 'S3' AND object = 'public.touch_copilot_memory(uuid)';
  IF v_def IS NULL THEN RAISE EXCEPTION 'S3 rollback stopped: no saved definition. Was the lot applied?'; END IF;
  EXECUTE v_def;
END $$;
CREATE TEMP TABLE s3_previous_rights ON COMMIT DROP AS
  SELECT object, definition AS rights_before FROM public.overhaul_sql_backup WHERE lot = 'S3' AND object LIKE 'acl %';
DELETE FROM public.overhaul_sql_backup WHERE lot = 'S3';
SELECT * FROM s3_previous_rights;
COMMIT;
