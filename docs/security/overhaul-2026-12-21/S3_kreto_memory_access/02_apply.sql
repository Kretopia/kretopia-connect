-- LOT S3 -- Kreto's memory functions answer the server only -- 02 APPLY. One transaction. Run 01_preflight.sql first.
-- If the preflight showed member=true on either function, a member-token caller stops working after this. No such caller exists in
-- the repository: thrive-ai-chat, embed-copilot-memory and extract-copilot-memory all use the server key.
BEGIN;

DO $$
BEGIN
  IF (SELECT count(*) FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = 'public' AND p.proname = 'match_copilot_memories') <> 1
     OR to_regprocedure('public.touch_copilot_memory(uuid)') IS NULL
     OR (SELECT count(*) FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = 'public' AND p.proname = 'touch_copilot_memory') <> 1 THEN
    RAISE EXCEPTION 'S3 stopped: expected exactly one match_copilot_memories and one touch_copilot_memory(uuid) in public.';
  END IF;
  IF (SELECT proargnames FROM pg_proc WHERE oid = to_regprocedure('public.touch_copilot_memory(uuid)')) IS DISTINCT FROM ARRAY['p_memory_id']
     OR (SELECT prorettype FROM pg_proc WHERE oid = to_regprocedure('public.touch_copilot_memory(uuid)')) <> 'void'::regtype
     OR NOT (SELECT prosrc ILIKE '%use_count%' AND prosrc ILIKE '%last_used_at%' FROM pg_proc WHERE oid = to_regprocedure('public.touch_copilot_memory(uuid)')) THEN
    RAISE EXCEPTION 'S3 stopped: touch_copilot_memory is not the version this lot replaces. Paste the preflight result back.';
  END IF;
  IF (SELECT count(*) FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'copilot_memories'
        AND column_name IN ('user_id', 'last_used_at', 'use_count')) <> 3 THEN
    RAISE EXCEPTION 'S3 stopped: copilot_memories does not have the expected columns.';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_tables WHERE schemaname = 'public' AND tablename = 'overhaul_sql_backup')
     AND EXISTS (SELECT 1 FROM public.overhaul_sql_backup WHERE lot = 'S3') THEN
    RAISE EXCEPTION 'S3 stopped: this lot is already applied.';
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS public.overhaul_sql_backup (
  lot text NOT NULL, object text NOT NULL, definition text NOT NULL, saved_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (lot, object)
);
ALTER TABLE public.overhaul_sql_backup ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.overhaul_sql_backup FROM PUBLIC, anon, authenticated;

INSERT INTO public.overhaul_sql_backup (lot, object, definition)
SELECT 'S3', 'public.touch_copilot_memory(uuid)', pg_get_functiondef(to_regprocedure('public.touch_copilot_memory(uuid)'));
-- Who could call each function before this lot. Kept as a record; the rollback does not give a member the right back.
INSERT INTO public.overhaul_sql_backup (lot, object, definition)
SELECT 'S3', 'acl ' || p.oid::regprocedure::text, coalesce(p.proacl::text, 'default (PUBLIC may execute)')
  FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
 WHERE n.nspname = 'public' AND p.proname IN ('match_copilot_memories', 'touch_copilot_memory');

-- 1. The server only, for both functions.
DO $$
DECLARE f record;
BEGIN
  FOR f IN SELECT p.oid::regprocedure::text AS sig FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
            WHERE n.nspname = 'public' AND p.proname IN ('match_copilot_memories', 'touch_copilot_memory') LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated', f.sig);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', f.sig);
  END LOOP;
END $$;

-- 2. Even if the right to call it is ever given back by mistake, a signed-in member can only touch their own memory.
--    The server (no signed-in user) behaves as before.
CREATE OR REPLACE FUNCTION public.touch_copilot_memory(p_memory_id uuid)
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  UPDATE public.copilot_memories
     SET last_used_at = now(),
         use_count = use_count + 1
   WHERE id = p_memory_id
     AND (auth.uid() IS NULL OR user_id = auth.uid());
$$;

COMMIT;
