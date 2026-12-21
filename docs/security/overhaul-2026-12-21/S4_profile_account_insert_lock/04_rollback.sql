-- LOT S4 -- 04 ROLLBACK. Only if needed. One transaction. Puts INSERT on profile_account back exactly as it was recorded.
BEGIN;
DO $$
DECLARE r record;
BEGIN
  IF to_regclass('public.profile_account') IS NULL OR to_regclass('public.overhaul_sql_backup') IS NULL
     OR NOT EXISTS (SELECT 1 FROM public.overhaul_sql_backup WHERE lot = 'S4') THEN
    RAISE EXCEPTION 'S4 rollback stopped: nothing recorded. Was the lot applied?';
  END IF;
  REVOKE INSERT ON public.profile_account FROM authenticated, anon;
  IF (SELECT definition FROM public.overhaul_sql_backup WHERE lot = 'S4' AND object = 'table insert authenticated') = 'true' THEN
    GRANT INSERT ON public.profile_account TO authenticated;
  END IF;
  IF (SELECT definition FROM public.overhaul_sql_backup WHERE lot = 'S4' AND object = 'table insert anon') = 'true' THEN
    GRANT INSERT ON public.profile_account TO anon;
  END IF;
  FOR r IN SELECT split_part(object, ' ', 3) AS grantee, split_part(object, ' ', 4) AS col
             FROM public.overhaul_sql_backup WHERE lot = 'S4' AND object LIKE 'column insert %' LOOP
    IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'profile_account' AND column_name = r.col) THEN
      EXECUTE format('GRANT INSERT (%I) ON public.profile_account TO %I', r.col, r.grantee);
    END IF;
  END LOOP;
  DELETE FROM public.overhaul_sql_backup WHERE lot = 'S4';
END $$;
COMMIT;
