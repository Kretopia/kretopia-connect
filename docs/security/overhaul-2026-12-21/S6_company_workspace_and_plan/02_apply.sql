-- LOT S6 -- company workspace, its members and its plan state -- 02 APPLY. One transaction. Run 01_preflight.sql first.
-- An error anywhere means nothing was changed. A second run is refused.
-- Mirrors supabase/functions/_shared/companyPlan.ts (resolveCompanyPlan, startTrial). A change to one must be made in the other.
BEGIN;

DO $$
BEGIN
  IF to_regclass('auth.users') IS NULL THEN RAISE EXCEPTION 'S6 stopped: auth.users does not exist here. Is this the kretopia-app database?'; END IF;
  IF to_regclass('public.company_plan_state') IS NOT NULL THEN RAISE EXCEPTION 'S6 stopped: this lot is already applied.'; END IF;
  IF (to_regclass('public.organizations') IS NULL) <> (to_regclass('public.organization_members') IS NULL) THEN
    RAISE EXCEPTION 'S6 stopped: only one of organizations and organization_members exists. Paste the preflight result back.';
  END IF;
  IF to_regclass('public.organizations') IS NOT NULL AND (
       (SELECT count(*) FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'organizations' AND column_name IN ('id', 'owner_id')) <> 2
    OR (SELECT count(*) FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'organization_members' AND column_name IN ('org_id', 'user_id', 'role')) <> 3
    OR to_regprocedure('public.is_org_member(uuid, uuid)') IS NULL) THEN
    RAISE EXCEPTION 'S6 stopped: the company tables exist but are not the ones this lot expects. Paste the preflight result back.';
  END IF;
  IF to_regprocedure('public.company_plan(uuid, timestamptz)') IS NOT NULL OR to_regprocedure('public.my_company_plan(uuid)') IS NOT NULL
     OR to_regprocedure('public.start_company_trial(uuid)') IS NOT NULL THEN
    RAISE EXCEPTION 'S6 stopped: a function this lot creates already exists. Paste the preflight result back.';
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS public.overhaul_sql_backup (
  lot text NOT NULL, object text NOT NULL, definition text NOT NULL, saved_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (lot, object)
);
ALTER TABLE public.overhaul_sql_backup ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.overhaul_sql_backup FROM PUBLIC, anon, authenticated;

-- 1. The company and its members, only when absent. Members read; nobody writes a membership from the app: seats are limited by the
--    plan, so adding, changing or removing a member belongs to the server.
DO $$
BEGIN
  IF to_regclass('public.organizations') IS NOT NULL THEN
    INSERT INTO public.overhaul_sql_backup (lot, object, definition) VALUES ('S6', 'company tables', 'kept');
    RETURN;
  END IF;
  INSERT INTO public.overhaul_sql_backup (lot, object, definition) VALUES ('S6', 'company tables', 'created');

  CREATE TABLE public.organizations (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    name text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 120),
    owner_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
  );
  CREATE INDEX idx_organizations_owner_id ON public.organizations (owner_id);
  CREATE TABLE public.organization_members (
    org_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
    user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    role text NOT NULL DEFAULT 'member' CHECK (role IN ('owner', 'admin', 'member')),
    joined_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (org_id, user_id)
  );
  CREATE INDEX idx_organization_members_user_id ON public.organization_members (user_id, org_id);
  ALTER TABLE public.organizations ENABLE ROW LEVEL SECURITY;
  ALTER TABLE public.organization_members ENABLE ROW LEVEL SECURITY;
  REVOKE ALL ON public.organizations, public.organization_members FROM PUBLIC, anon, authenticated;
  GRANT SELECT, UPDATE (name) ON public.organizations TO authenticated;
  GRANT SELECT ON public.organization_members TO authenticated;
  GRANT ALL ON public.organizations, public.organization_members TO service_role;

  CREATE FUNCTION public.is_org_member(_org_id uuid, _user_id uuid) RETURNS boolean
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $f$
    SELECT EXISTS (SELECT 1 FROM public.organization_members WHERE org_id = _org_id AND user_id = _user_id);
  $f$;
  CREATE FUNCTION public.is_org_admin(_org_id uuid, _user_id uuid) RETURNS boolean
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $f$
    SELECT EXISTS (SELECT 1 FROM public.organization_members WHERE org_id = _org_id AND user_id = _user_id AND role IN ('owner', 'admin'));
  $f$;
  REVOKE ALL ON FUNCTION public.is_org_member(uuid, uuid), public.is_org_admin(uuid, uuid) FROM PUBLIC, anon;
  GRANT EXECUTE ON FUNCTION public.is_org_member(uuid, uuid), public.is_org_admin(uuid, uuid) TO authenticated, service_role;

  CREATE POLICY "Members can view their company" ON public.organizations FOR SELECT TO authenticated
    USING (public.is_org_member(id, (SELECT auth.uid())));
  CREATE POLICY "The owner can rename the company" ON public.organizations FOR UPDATE TO authenticated
    USING (owner_id = (SELECT auth.uid())) WITH CHECK (owner_id = (SELECT auth.uid()));
  CREATE POLICY "Members can view their company roster" ON public.organization_members FOR SELECT TO authenticated
    USING (public.is_org_member(org_id, (SELECT auth.uid())));

  -- The only way a member creates a company: they become its owner, in the same transaction.
  CREATE FUNCTION public.create_organization(_name text) RETURNS uuid
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $f$
  DECLARE v_uid uuid := auth.uid(); v_org uuid;
  BEGIN
    IF v_uid IS NULL THEN RAISE EXCEPTION 'Not signed in' USING ERRCODE = '42501'; END IF;
    IF _name IS NULL OR length(btrim(_name)) NOT BETWEEN 1 AND 120 THEN RAISE EXCEPTION 'A company name of 1 to 120 characters is required' USING ERRCODE = '22023'; END IF;
    INSERT INTO public.organizations (name, owner_id) VALUES (btrim(_name), v_uid) RETURNING id INTO v_org;
    INSERT INTO public.organization_members (org_id, user_id, role) VALUES (v_org, v_uid, 'owner');
    RETURN v_org;
  END;
  $f$;
  REVOKE ALL ON FUNCTION public.create_organization(text) FROM PUBLIC, anon;
  GRANT EXECUTE ON FUNCTION public.create_organization(text) TO authenticated;
END $$;

-- 2. The plan state of a company. No row = Free. Written by the server only (billing provider events, the evaluation function below).
CREATE TABLE public.company_plan_state (
  org_id uuid PRIMARY KEY REFERENCES public.organizations(id) ON DELETE CASCADE,
  billing_status text NOT NULL DEFAULT 'none' CHECK (billing_status IN ('none', 'active', 'past_due', 'canceled')),
  billing_anchor timestamptz NULL,   -- when the paid subscription started: the monthly pools of S7 reset on its day and time
  grace_until timestamptz NULL,      -- past_due keeps Pro until this instant and no longer
  paid_through timestamptz NULL,     -- canceled keeps Pro until the end of the period that was paid
  trial_started_at timestamptz NULL, -- set once in the life of the company, never cleared
  trial_ends_at timestamptz NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT company_plan_state_anchor_check CHECK (billing_status = 'none' OR billing_anchor IS NOT NULL),
  CONSTRAINT company_plan_state_trial_check CHECK (
    (trial_started_at IS NULL AND trial_ends_at IS NULL)
    OR (trial_started_at IS NOT NULL AND trial_ends_at IS NOT NULL AND extract(epoch FROM (trial_ends_at - trial_started_at)) = 30 * 86400))
);
ALTER TABLE public.company_plan_state ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.company_plan_state FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.company_plan_state TO authenticated;
GRANT ALL ON public.company_plan_state TO service_role;
CREATE POLICY "Members can view their company plan state" ON public.company_plan_state FOR SELECT TO authenticated
  USING (public.is_org_member(org_id, (SELECT auth.uid())));

-- The plan a company is on at an instant: 'pro', 'trial' or 'free'. Server only.
CREATE FUNCTION public.company_plan(_org_id uuid, _now timestamptz DEFAULT now()) RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $f$
  SELECT coalesce((SELECT CASE
      WHEN s.billing_status = 'active' THEN 'pro'
      WHEN s.billing_status = 'past_due' AND s.grace_until > _now THEN 'pro'
      WHEN s.billing_status = 'canceled' AND s.paid_through > _now THEN 'pro'
      WHEN s.trial_started_at <= _now AND s.trial_ends_at > _now THEN 'trial'
      ELSE 'free' END
    FROM public.company_plan_state s WHERE s.org_id = _org_id), 'free');
$f$;
REVOKE ALL ON FUNCTION public.company_plan(uuid, timestamptz) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.company_plan(uuid, timestamptz) TO service_role;

-- The same answer for a member of the company. NULL for anyone else.
CREATE FUNCTION public.my_company_plan(_org_id uuid) RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $f$
  SELECT CASE WHEN public.is_org_member(_org_id, auth.uid()) THEN public.company_plan(_org_id, now()) END;
$f$;
REVOKE ALL ON FUNCTION public.my_company_plan(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.my_company_plan(uuid) TO authenticated, service_role;

-- The owner starts the 30-day evaluation: once in the life of the company, never while it pays, no card, nothing billed at the end.
CREATE FUNCTION public.start_company_trial(_org_id uuid) RETURNS timestamptz
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $f$
DECLARE v_uid uuid := auth.uid(); v_now timestamptz := now(); v_started timestamptz;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Not signed in' USING ERRCODE = '42501'; END IF;
  -- The same answer for a company that does not exist and one the caller does not own.
  IF NOT EXISTS (SELECT 1 FROM public.organizations o WHERE o.id = _org_id AND o.owner_id = v_uid) THEN
    RAISE EXCEPTION 'not_owner' USING ERRCODE = '42501';
  END IF;
  INSERT INTO public.company_plan_state (org_id) VALUES (_org_id) ON CONFLICT (org_id) DO NOTHING;
  SELECT s.trial_started_at INTO v_started FROM public.company_plan_state s WHERE s.org_id = _org_id FOR UPDATE;
  IF public.company_plan(_org_id, v_now) = 'pro' THEN RAISE EXCEPTION 'already_pro' USING ERRCODE = 'P0001'; END IF;
  IF v_started IS NOT NULL THEN RAISE EXCEPTION 'already_used' USING ERRCODE = 'P0001'; END IF;
  UPDATE public.company_plan_state SET trial_started_at = v_now, trial_ends_at = v_now + interval '720 hours', updated_at = v_now
   WHERE org_id = _org_id;
  RETURN v_now + interval '720 hours';
END;
$f$;
REVOKE ALL ON FUNCTION public.start_company_trial(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.start_company_trial(uuid) TO authenticated;

COMMIT;
