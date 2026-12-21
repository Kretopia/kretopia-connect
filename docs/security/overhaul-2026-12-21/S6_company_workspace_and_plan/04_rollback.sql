-- LOT S6 -- 04 ROLLBACK. Only if needed. One transaction. Refused when it would delete a company, a plan or an evaluation, and
-- while S7 or S8 are applied (roll those back first).
BEGIN;
DO $$
DECLARE v_made text;
BEGIN
  SELECT definition INTO v_made FROM public.overhaul_sql_backup WHERE lot = 'S6' AND object = 'company tables';
  IF v_made IS NULL THEN RAISE EXCEPTION 'S6 rollback stopped: no record of this lot. Was it applied?'; END IF;
  IF to_regclass('public.company_usage') IS NOT NULL OR to_regclass('public.partner_leads') IS NOT NULL THEN
    RAISE EXCEPTION 'S6 rollback stopped: S7 or S8 is applied. Roll those back first.';
  END IF;
  IF EXISTS (SELECT 1 FROM public.company_plan_state) THEN
    RAISE EXCEPTION 'S6 rollback stopped: company_plan_state holds rows. Export them and decide with the founders before deleting plan records.';
  END IF;
  DROP FUNCTION public.start_company_trial(uuid);
  DROP FUNCTION public.my_company_plan(uuid);
  DROP FUNCTION public.company_plan(uuid, timestamptz);
  DROP TABLE public.company_plan_state;
  IF v_made = 'created' THEN
    IF EXISTS (SELECT 1 FROM public.organizations) THEN
      RAISE EXCEPTION 'S6 rollback stopped: companies exist. Nothing was removed.';
    END IF;
    DROP FUNCTION public.create_organization(text);
    DROP TABLE public.organization_members;
    DROP TABLE public.organizations;
    DROP FUNCTION public.is_org_admin(uuid, uuid);
    DROP FUNCTION public.is_org_member(uuid, uuid);
  END IF;
  DELETE FROM public.overhaul_sql_backup WHERE lot = 'S6';
END $$;
COMMIT;
