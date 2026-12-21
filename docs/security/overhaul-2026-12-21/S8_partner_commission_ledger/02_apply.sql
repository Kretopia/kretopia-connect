-- LOT S8 -- partner introductions and the commission ledger -- 02 APPLY. One transaction. Needs S6. A second run is refused.
-- Mirrors supabase/functions/_shared/referralCommission.ts: 20% of net collected subscription revenue, 45-day hold, 12 calendar months
-- from the first paid invoice, 90 days from the accepted introduction, first accepted introduction wins, reversals never exceed the
-- commission. Amounts are integers in the currency's smallest unit.
BEGIN;

DO $$
BEGIN
  IF to_regclass('public.organization_members') IS NULL THEN RAISE EXCEPTION 'S8 stopped: lot S6 is not applied.'; END IF;
  IF to_regclass('public.partner_leads') IS NOT NULL OR to_regclass('public.partner_commission_entries') IS NOT NULL THEN
    RAISE EXCEPTION 'S8 stopped: this lot is already applied.';
  END IF;
END $$;

-- An introduction of a company by a partner. Written by the server only. No foreign key to the account or the company on purpose:
-- a financial record must survive the deletion of either, and must never block that deletion.
CREATE TABLE public.partner_leads (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  partner_user_id uuid NOT NULL,
  org_id uuid NOT NULL,
  introduced_at timestamptz NOT NULL DEFAULT now(),
  accepted_at timestamptz NULL,          -- NULL: not a lead yet. A click or a registration never sets this.
  accepted_by uuid NULL,
  existing_customer boolean NOT NULL DEFAULT false,
  first_paid_at timestamptz NULL,        -- fixed once by the first paid subscription invoice; never moved afterwards
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (partner_user_id, org_id),
  CONSTRAINT partner_leads_acceptance_check CHECK (accepted_at IS NOT NULL OR accepted_by IS NULL)
);
-- The first accepted introduction of a company wins: a second acceptance is refused by the database.
CREATE UNIQUE INDEX partner_leads_one_accepted_per_company ON public.partner_leads (org_id) WHERE accepted_at IS NOT NULL;

-- The ledger. Rows are added, never changed and never deleted.
CREATE TABLE public.partner_commission_entries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  lead_id uuid NOT NULL REFERENCES public.partner_leads(id),
  partner_user_id uuid NOT NULL,
  org_id uuid NOT NULL,
  kind text NOT NULL CHECK (kind IN ('commission', 'reversal')),
  invoice_id text NOT NULL CHECK (length(invoice_id) BETWEEN 1 AND 200),
  provider_event_id text NOT NULL UNIQUE CHECK (length(provider_event_id) BETWEEN 1 AND 200),
  currency text NOT NULL CHECK (currency ~ '^[A-Z]{3}$'),
  base_minor bigint NOT NULL CHECK (base_minor >= 0),     -- commission: the net base; reversal: the part of the base returned
  amount_minor bigint NOT NULL CHECK (amount_minor >= 0), -- commission: what is credited; reversal: what is taken back
  collected_at timestamptz NULL,
  eligible_at timestamptz NULL,                            -- commission only: collected_at + 45 days
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT partner_commission_entries_dates_check CHECK ((kind = 'commission') = (collected_at IS NOT NULL AND eligible_at IS NOT NULL))
);
CREATE UNIQUE INDEX partner_commission_one_per_invoice ON public.partner_commission_entries (invoice_id) WHERE kind = 'commission';
CREATE INDEX partner_commission_entries_partner ON public.partner_commission_entries (partner_user_id, created_at DESC);
CREATE INDEX partner_commission_entries_invoice ON public.partner_commission_entries (invoice_id);
CREATE INDEX partner_commission_entries_lead ON public.partner_commission_entries (lead_id);

CREATE FUNCTION public.guard_partner_commission_entries() RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $f$
BEGIN
  RAISE EXCEPTION 'The commission ledger is append-only: add a reversal instead of changing or deleting an entry' USING ERRCODE = '42501';
END;
$f$;
REVOKE ALL ON FUNCTION public.guard_partner_commission_entries() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER trg_partner_commission_entries_append_only BEFORE UPDATE OR DELETE ON public.partner_commission_entries
  FOR EACH ROW EXECUTE FUNCTION public.guard_partner_commission_entries();
CREATE TRIGGER trg_partner_commission_entries_no_truncate BEFORE TRUNCATE ON public.partner_commission_entries
  FOR EACH STATEMENT EXECUTE FUNCTION public.guard_partner_commission_entries();

ALTER TABLE public.partner_leads ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.partner_commission_entries ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.partner_leads, public.partner_commission_entries FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON public.partner_leads, public.partner_commission_entries TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.partner_leads TO service_role;
GRANT SELECT, INSERT ON public.partner_commission_entries TO service_role;
CREATE POLICY "A partner reads their own introductions" ON public.partner_leads FOR SELECT TO authenticated
  USING (partner_user_id = (SELECT auth.uid()));
CREATE POLICY "A partner reads their own ledger" ON public.partner_commission_entries FOR SELECT TO authenticated
  USING (partner_user_id = (SELECT auth.uid()));

-- One collected subscription invoice: the entry it creates, or the reason it creates none. Replaying the same provider event or the
-- same invoice records nothing twice. _subscription_minor is the sum of the subscription lines only: project funds and AI top-ups
-- are never part of the base.
CREATE FUNCTION public.record_partner_commission(
  _org_id uuid, _invoice_id text, _provider_event_id text, _currency text, _subscription_minor bigint, _collected_at timestamptz,
  _tax_minor bigint DEFAULT 0, _discount_minor bigint DEFAULT 0, _credit_minor bigint DEFAULT 0)
RETURNS TABLE (recorded boolean, reason text, amount_minor bigint)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $f$
#variable_conflict use_column
DECLARE l public.partner_leads; v_base bigint; v_first timestamptz; v_amount bigint;
BEGIN
  IF _org_id IS NULL OR _invoice_id IS NULL OR _provider_event_id IS NULL OR _collected_at IS NULL OR _currency IS NULL
     OR _subscription_minor IS NULL OR _subscription_minor < 0 OR coalesce(_tax_minor, 0) < 0 OR coalesce(_discount_minor, 0) < 0 OR coalesce(_credit_minor, 0) < 0 THEN
    RAISE EXCEPTION 'invalid_request' USING ERRCODE = '22023';
  END IF;
  SELECT * INTO l FROM public.partner_leads pl WHERE pl.org_id = _org_id AND pl.accepted_at IS NOT NULL FOR UPDATE;
  IF NOT FOUND THEN RETURN QUERY SELECT false, 'lead_not_accepted'::text, 0::bigint; RETURN; END IF;
  IF EXISTS (SELECT 1 FROM public.partner_commission_entries e WHERE e.provider_event_id = _provider_event_id
              OR (e.kind = 'commission' AND e.invoice_id = _invoice_id)) THEN
    RETURN QUERY SELECT false, 'already_recorded'::text, 0::bigint; RETURN;
  END IF;
  IF EXISTS (SELECT 1 FROM public.organization_members om WHERE om.org_id = _org_id AND om.user_id = l.partner_user_id)
     OR EXISTS (SELECT 1 FROM public.organizations o WHERE o.id = _org_id AND o.owner_id = l.partner_user_id) THEN
    RETURN QUERY SELECT false, 'self_referral'::text, 0::bigint; RETURN;
  END IF;
  IF l.existing_customer THEN RETURN QUERY SELECT false, 'existing_customer'::text, 0::bigint; RETURN; END IF;

  v_base := greatest(0, _subscription_minor - coalesce(_tax_minor, 0) - coalesce(_discount_minor, 0) - coalesce(_credit_minor, 0));
  v_first := coalesce(l.first_paid_at, _collected_at);
  IF l.first_paid_at IS NULL AND v_base > 0 THEN
    UPDATE public.partner_leads pl SET first_paid_at = _collected_at WHERE pl.id = l.id;
  END IF;
  -- The first payment comes after the acceptance and within 90 days of it.
  IF v_first < l.accepted_at OR v_first > l.accepted_at + interval '2160 hours' THEN
    RETURN QUERY SELECT false, 'outside_attribution_window'::text, 0::bigint; RETURN;
  END IF;
  -- 12 calendar months from the first paid invoice, in UTC, clamped to the month's last day.
  IF _collected_at < v_first OR _collected_at >= ((v_first AT TIME ZONE 'UTC') + interval '12 months') AT TIME ZONE 'UTC' THEN
    RETURN QUERY SELECT false, 'outside_commission_window'::text, 0::bigint; RETURN;
  END IF;
  IF v_base = 0 THEN RETURN QUERY SELECT false, 'nothing_collected'::text, 0::bigint; RETURN; END IF;

  v_amount := (v_base * 2000) / 10000; -- 20%, rounded down
  INSERT INTO public.partner_commission_entries (lead_id, partner_user_id, org_id, kind, invoice_id, provider_event_id, currency, base_minor, amount_minor, collected_at, eligible_at)
  VALUES (l.id, l.partner_user_id, _org_id, 'commission', _invoice_id, _provider_event_id, upper(_currency), v_base, v_amount, _collected_at, _collected_at + interval '1080 hours');
  RETURN QUERY SELECT true, NULL::text, v_amount;
END;
$f$;

-- A refund or a chargeback: takes back the commission on the part of the base that was returned, never more than what is left of it.
CREATE FUNCTION public.record_partner_reversal(_invoice_id text, _provider_event_id text, _returned_base_minor bigint)
RETURNS TABLE (recorded boolean, reason text, amount_minor bigint)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $f$
#variable_conflict use_column
DECLARE c public.partner_commission_entries; v_left bigint; v_amount bigint; v_returned bigint;
BEGIN
  IF _invoice_id IS NULL OR _provider_event_id IS NULL OR _returned_base_minor IS NULL OR _returned_base_minor < 0 THEN
    RAISE EXCEPTION 'invalid_request' USING ERRCODE = '22023';
  END IF;
  SELECT * INTO c FROM public.partner_commission_entries e WHERE e.kind = 'commission' AND e.invoice_id = _invoice_id FOR UPDATE;
  IF NOT FOUND THEN RETURN QUERY SELECT false, 'no_commission'::text, 0::bigint; RETURN; END IF;
  IF EXISTS (SELECT 1 FROM public.partner_commission_entries e WHERE e.provider_event_id = _provider_event_id) THEN
    RETURN QUERY SELECT false, 'already_recorded'::text, 0::bigint; RETURN;
  END IF;
  v_returned := least(_returned_base_minor, c.base_minor);
  v_left := greatest(0, c.amount_minor - coalesce((SELECT sum(e.amount_minor) FROM public.partner_commission_entries e
                                                    WHERE e.kind = 'reversal' AND e.invoice_id = _invoice_id), 0));
  v_amount := least((v_returned * 2000) / 10000, v_left);
  IF v_amount = 0 THEN RETURN QUERY SELECT false, 'nothing_to_reverse'::text, 0::bigint; RETURN; END IF;
  INSERT INTO public.partner_commission_entries (lead_id, partner_user_id, org_id, kind, invoice_id, provider_event_id, currency, base_minor, amount_minor)
  VALUES (c.lead_id, c.partner_user_id, c.org_id, 'reversal', _invoice_id, _provider_event_id, c.currency, v_returned, v_amount);
  RETURN QUERY SELECT true, NULL::text, v_amount;
END;
$f$;

REVOKE ALL ON FUNCTION public.record_partner_commission(uuid, text, text, text, bigint, timestamptz, bigint, bigint, bigint),
  public.record_partner_reversal(text, text, bigint) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_partner_commission(uuid, text, text, text, bigint, timestamptz, bigint, bigint, bigint),
  public.record_partner_reversal(text, text, bigint) TO service_role;

COMMIT;
