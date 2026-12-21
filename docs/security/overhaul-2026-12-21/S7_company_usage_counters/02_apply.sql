-- LOT S7 -- company usage counters -- 02 APPLY. One transaction. Needs S6. A second run is refused.
-- Mirrors supabase/functions/_shared/companyPlan.ts (COMPANY_LIMITS, periodStart, decideUsage, inviteCreditsToCharge, kretoCreditsAfter).
-- Seats, live jobs and active Studios are levels: they are counted from the rows that exist, not from a counter, and are not in this lot.
BEGIN;

DO $$
BEGIN
  IF to_regclass('public.company_plan_state') IS NULL OR to_regprocedure('public.company_plan(uuid, timestamptz)') IS NULL THEN
    RAISE EXCEPTION 'S7 stopped: lot S6 is not applied.';
  END IF;
  IF to_regclass('public.company_usage') IS NOT NULL OR to_regclass('public.company_usage_actions') IS NOT NULL THEN
    RAISE EXCEPTION 'S7 stopped: this lot is already applied.';
  END IF;
END $$;

-- What each plan allows. One place in the database, kept equal to COMPANY_LIMITS by supabase/tests/overhaul_2026_12_21.sql.
CREATE FUNCTION public.company_limit(_plan text, _meter text) RETURNS integer
LANGUAGE sql IMMUTABLE SET search_path = public AS $f$
  SELECT CASE _plan
    WHEN 'free' THEN CASE _meter WHEN 'seats' THEN 1 WHEN 'live_jobs' THEN 3 WHEN 'active_studios' THEN 1 WHEN 'talent_invites' THEN 5 WHEN 'kreto_text_actions' THEN 10 END
    WHEN 'pro' THEN CASE _meter WHEN 'seats' THEN 3 WHEN 'live_jobs' THEN 20 WHEN 'active_studios' THEN 10 WHEN 'talent_invites' THEN 50 WHEN 'kreto_text_actions' THEN 100 END
    WHEN 'trial' THEN CASE _meter WHEN 'seats' THEN 3 WHEN 'live_jobs' THEN 20 WHEN 'active_studios' THEN 10 WHEN 'talent_invites' THEN 50 WHEN 'kreto_text_actions' THEN 100 END
  END;
$f$;

-- The start of the pool a company's usage is counted in. Free: the 1st of the month, 00:00 UTC. Evaluation: its own start, one pool
-- that never resets. Pro: the most recent monthly boundary of the billing anchor, clamped to the month's last day.
CREATE FUNCTION public.company_period_start(_org_id uuid, _now timestamptz DEFAULT now()) RETURNS timestamptz
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $f$
DECLARE
  v_plan text := public.company_plan(_org_id, _now);
  v_anchor timestamptz; v_trial timestamptz;
  n timestamp := _now AT TIME ZONE 'UTC'; a timestamp; m timestamp; c timestamp;
BEGIN
  IF v_plan = 'free' THEN RETURN date_trunc('month', n) AT TIME ZONE 'UTC'; END IF;
  SELECT s.billing_anchor, s.trial_started_at INTO v_anchor, v_trial FROM public.company_plan_state s WHERE s.org_id = _org_id;
  IF v_plan = 'trial' THEN RETURN v_trial; END IF;
  IF v_anchor IS NULL THEN RAISE EXCEPTION 'anchor_required'; END IF;
  IF _now < v_anchor THEN RETURN v_anchor; END IF;
  a := date_trunc('second', v_anchor AT TIME ZONE 'UTC');
  m := date_trunc('month', n);
  FOR i IN 1..2 LOOP
    c := m + (least(extract(day FROM a)::int, extract(day FROM (m + interval '1 month' - interval '1 day'))::int) - 1) * interval '1 day'
           + (a - date_trunc('day', a));
    EXIT WHEN c <= n;
    m := m - interval '1 month';
  END LOOP;
  RETURN c AT TIME ZONE 'UTC';
END;
$f$;

-- One counter per company, meter and pool.
CREATE TABLE public.company_usage (
  org_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  meter text NOT NULL CHECK (meter IN ('talent_invites', 'kreto_text_actions')),
  period_start timestamptz NOT NULL,
  used integer NOT NULL DEFAULT 0 CHECK (used >= 0),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (org_id, meter, period_start)
);
-- What was counted, so the same invitation or the same Kreto action is counted once, and a failed one is given back once.
-- action_key: the invited profile's id for talent_invites, the request id for kreto_text_actions.
CREATE TABLE public.company_usage_actions (
  org_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  meter text NOT NULL CHECK (meter IN ('talent_invites', 'kreto_text_actions')),
  period_start timestamptz NOT NULL,
  action_key text NOT NULL CHECK (length(action_key) BETWEEN 1 AND 200),
  units integer NOT NULL CHECK (units > 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  released_at timestamptz NULL,
  PRIMARY KEY (org_id, meter, period_start, action_key)
);
ALTER TABLE public.company_usage ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.company_usage_actions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.company_usage, public.company_usage_actions FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.company_usage, public.company_usage_actions TO service_role;
-- No policy and no grant for members: they read their remaining allowance through company_usage_overview() below.

-- May this company use _units more of a meter? Decided and counted in one locked step, so two requests at once cannot both pass.
-- The same action in the same pool is allowed again without being counted again (a retry is free).
CREATE FUNCTION public.consume_company_usage(_org_id uuid, _meter text, _action_key text, _units integer DEFAULT 1)
RETURNS TABLE (allowed boolean, reason text, used integer, cap integer, charged integer)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $f$
#variable_conflict use_column
DECLARE v_start timestamptz; v_cap integer; v_used integer;
BEGIN
  IF _org_id IS NULL OR _meter IS NULL OR _meter NOT IN ('talent_invites', 'kreto_text_actions')
     OR _action_key IS NULL OR length(_action_key) NOT BETWEEN 1 AND 200
     OR NOT EXISTS (SELECT 1 FROM public.organizations o WHERE o.id = _org_id) THEN
    RETURN QUERY SELECT false, 'invalid_request'::text, 0, 0, 0; RETURN;
  END IF;
  v_start := public.company_period_start(_org_id, now());
  v_cap := public.company_limit(public.company_plan(_org_id, now()), _meter);
  INSERT INTO public.company_usage (org_id, meter, period_start) VALUES (_org_id, _meter, v_start)
    ON CONFLICT (org_id, meter, period_start) DO NOTHING;
  SELECT cu.used INTO v_used FROM public.company_usage cu
   WHERE cu.org_id = _org_id AND cu.meter = _meter AND cu.period_start = v_start FOR UPDATE;
  IF _units IS NULL OR _units <= 0 THEN
    RETURN QUERY SELECT false, 'invalid_request'::text, v_used, v_cap, 0; RETURN;
  END IF;
  IF EXISTS (SELECT 1 FROM public.company_usage_actions a WHERE a.org_id = _org_id AND a.meter = _meter
              AND a.period_start = v_start AND a.action_key = _action_key AND a.released_at IS NULL) THEN
    RETURN QUERY SELECT true, NULL::text, v_used, v_cap, 0; RETURN;
  END IF;
  IF v_used + _units > v_cap THEN
    RETURN QUERY SELECT false, 'limit_reached'::text, v_used, v_cap, 0; RETURN;
  END IF;
  UPDATE public.company_usage cu SET used = cu.used + _units, updated_at = now()
   WHERE cu.org_id = _org_id AND cu.meter = _meter AND cu.period_start = v_start;
  INSERT INTO public.company_usage_actions AS a (org_id, meter, period_start, action_key, units)
  VALUES (_org_id, _meter, v_start, _action_key, _units)
  ON CONFLICT (org_id, meter, period_start, action_key) DO UPDATE SET units = EXCLUDED.units, created_at = now(), released_at = NULL;
  RETURN QUERY SELECT true, NULL::text, v_used + _units, v_cap, _units;
END;
$f$;

-- Gives back what one action used (a failed send, a failed Kreto action). Once: a second call returns false and changes nothing.
CREATE FUNCTION public.release_company_usage(_org_id uuid, _meter text, _action_key text) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $f$
DECLARE v_start timestamptz; v_units integer;
BEGIN
  SELECT a.period_start INTO v_start FROM public.company_usage_actions a
   WHERE a.org_id = _org_id AND a.meter = _meter AND a.action_key = _action_key AND a.released_at IS NULL
   ORDER BY a.period_start DESC LIMIT 1;
  IF v_start IS NULL THEN RETURN false; END IF;
  -- Same lock order as consume_company_usage: the counter first, then the action.
  PERFORM 1 FROM public.company_usage cu WHERE cu.org_id = _org_id AND cu.meter = _meter AND cu.period_start = v_start FOR UPDATE;
  UPDATE public.company_usage_actions a SET released_at = now()
   WHERE a.org_id = _org_id AND a.meter = _meter AND a.period_start = v_start AND a.action_key = _action_key AND a.released_at IS NULL
   RETURNING a.units INTO v_units;
  IF v_units IS NULL THEN RETURN false; END IF;
  UPDATE public.company_usage cu SET used = greatest(0, cu.used - v_units), updated_at = now()
   WHERE cu.org_id = _org_id AND cu.meter = _meter AND cu.period_start = v_start;
  RETURN true;
END;
$f$;

-- What a member of the company sees: the plan, and for each counted meter what is used and what the plan allows in the current pool.
CREATE FUNCTION public.company_usage_overview(_org_id uuid)
RETURNS TABLE (plan text, meter text, used integer, cap integer, period_start timestamptz)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $f$
#variable_conflict use_column
DECLARE v_plan text; v_start timestamptz;
BEGIN
  IF auth.uid() IS NOT NULL AND NOT public.is_org_member(_org_id, auth.uid()) THEN RETURN; END IF;
  v_plan := public.company_plan(_org_id, now());
  v_start := public.company_period_start(_org_id, now());
  RETURN QUERY
    SELECT v_plan, m.meter, coalesce(cu.used, 0), public.company_limit(v_plan, m.meter), v_start
      FROM (VALUES ('talent_invites'), ('kreto_text_actions')) AS m(meter)
      LEFT JOIN public.company_usage cu ON cu.org_id = _org_id AND cu.meter = m.meter AND cu.period_start = v_start;
END;
$f$;

REVOKE ALL ON FUNCTION public.company_limit(text, text), public.company_period_start(uuid, timestamptz),
  public.consume_company_usage(uuid, text, text, integer), public.release_company_usage(uuid, text, text),
  public.company_usage_overview(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.company_limit(text, text), public.company_period_start(uuid, timestamptz),
  public.consume_company_usage(uuid, text, text, integer), public.release_company_usage(uuid, text, text),
  public.company_usage_overview(uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.company_usage_overview(uuid) TO authenticated;

COMMIT;
