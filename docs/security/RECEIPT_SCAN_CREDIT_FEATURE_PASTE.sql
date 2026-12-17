-- Kreto receipt scan: one more metered feature on the existing per-user allowance and global envelope.
-- Without this row the gate has no allowance for 'receipt_scan' and scan-receipt refuses every call (fail closed).
-- Paste this BEFORE redeploying scan-receipt, or receipt scanning stops working until you do.
-- Proposed defaults, editable here without a deploy: 20 receipts per person per day, estimated 0.006 credits each
-- (a document read, the same as invoice_prefill), output capped by the function at 1200 tokens. Not applied automatically.
-- RUN THIS ON THE LOVABLE CLOUD BACKEND ONLY. The credit ledger (ai_credit_config, try_reserve_ai_credit) lives there; production's
-- legacy database does not have it (docs/security/phase5/LOT4_PASTE_KIT.md), and must not get it from here.
--
-- PRECHECK (run alone first; expect one row with has_table = true and no 'receipt_scan' row yet):
--   SELECT to_regclass('public.ai_credit_config') IS NOT NULL AS has_table,
--          (SELECT count(*) FROM public.ai_credit_config WHERE feature = 'receipt_scan') AS existing_rows;
-- POSTCHECK (expect one row: receipt_scan | 20 | 0.006 | 1200):
--   SELECT feature, daily_allowance, est_credits, max_output_tokens FROM public.ai_credit_config WHERE feature = 'receipt_scan';
-- ROLLBACK (receipt scanning then stops, fail closed):
--   DELETE FROM public.ai_credit_config WHERE feature = 'receipt_scan';

DO $$
BEGIN
  IF to_regclass('public.ai_credit_config') IS NULL THEN
    RAISE EXCEPTION 'public.ai_credit_config is missing: this is not the Cloud backend. Nothing was changed.';
  END IF;
END $$;

INSERT INTO public.ai_credit_config (feature, daily_allowance, est_credits, max_output_tokens, model) VALUES
  ('receipt_scan', 20, 0.006, 1200, NULL)
ON CONFLICT (feature) DO NOTHING;
