-- Kreto invoice prefill: one more metered feature on the existing per-user allowance and global envelope.
-- Without this row the gate has no allowance for 'invoice_prefill' and the function refuses every call (fail closed).
-- Proposed defaults, editable here without a deploy: 15 reads per person per day, estimated 0.006 credits each
-- (a document read, close to attachment_parse), output capped by the function at 1500 tokens. Not applied automatically.
-- Rollback: DELETE FROM public.ai_credit_config WHERE feature = 'invoice_prefill';

INSERT INTO public.ai_credit_config (feature, daily_allowance, est_credits, max_output_tokens, model) VALUES
  ('invoice_prefill', 15, 0.006, 1500, NULL)
ON CONFLICT (feature) DO NOTHING;
