-- KrePay: let a creator remove their own invoice bank-transfer details (additive; NOT applied remotely: paste it yourself).
-- The client's "Remove" button calls this. Until it exists, Remove answers "Couldn't remove"; nothing else depends on it.
-- Same pattern as set_invoice_sepa_beneficiary: SECURITY DEFINER, no direct client DELETE policy, owner only.
-- Rollback: DROP FUNCTION public.remove_invoice_sepa_beneficiary();

CREATE OR REPLACE FUNCTION public.remove_invoice_sepa_beneficiary()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_deleted integer;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;
  DELETE FROM public.invoice_sepa_beneficiaries WHERE user_id = auth.uid();
  GET DIAGNOSTICS v_deleted = ROW_COUNT;
  RETURN jsonb_build_object('removed', v_deleted > 0);
END;
$$;

REVOKE ALL ON FUNCTION public.remove_invoice_sepa_beneficiary() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.remove_invoice_sepa_beneficiary() TO authenticated;
