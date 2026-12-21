-- LOT S8 -- 04 ROLLBACK. Only if needed. One transaction. Refused as soon as the ledger holds one entry: a financial record is
-- exported and reviewed, never dropped by a script.
BEGIN;
DO $$
BEGIN
  IF to_regclass('public.partner_commission_entries') IS NULL THEN RAISE EXCEPTION 'S8 rollback stopped: the lot is not applied.'; END IF;
  IF EXISTS (SELECT 1 FROM public.partner_commission_entries) THEN
    RAISE EXCEPTION 'S8 rollback stopped: the commission ledger holds entries. Nothing was removed.';
  END IF;
END $$;
DROP FUNCTION public.record_partner_reversal(text, text, bigint);
DROP FUNCTION public.record_partner_commission(uuid, text, text, text, bigint, timestamptz, bigint, bigint, bigint);
DROP TABLE public.partner_commission_entries;
DROP FUNCTION public.guard_partner_commission_entries();
DROP TABLE public.partner_leads;
COMMIT;
