import { useEffect, useRef } from "react";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { useAuth } from "@/hooks/useAuth";
import { supabase } from "@/integrations/supabase/client";
import { fmtMoney } from "@/lib/krePayMoney";
import { newProofs, toProofs, type PaymentProof, type ProofRow } from "@/lib/krePayProofs";

export const krePayProofsKey = (userId: string | undefined) => ["krepay-proofs", userId] as const;

const BASE = "id,invoice_number,recipient_name,recipient_email,total_amount,amount,currency,status,paid_at,created_at,due_date,payment_method";

/**
 * The person's paid invoices as proofs of payment. The provider reference lives in a column some backends do not have yet, so
 * it is asked for first and, if the backend refuses, the proofs are read without it (and read as recorded by the issuer).
 */
export function useKrePayProofs() {
  const { user } = useAuth();
  const userId = user?.id;
  const query = useQuery({
    queryKey: krePayProofsKey(userId),
    enabled: !!userId,
    retry: false,
    staleTime: 30_000,
    queryFn: async (): Promise<PaymentProof[]> => {
      const read = (columns: string) =>
        supabase.from("invoices").select(columns).eq("issued_by", userId as string).eq("status", "paid").order("paid_at", { ascending: false }).limit(40);
      let result = await read(`${BASE},stripe_payment_intent_id`);
      if (result.error) result = await read(BASE);
      if (result.error) throw result.error;
      return toProofs((result.data ?? []) as unknown as ProofRow[]);
    },
  });
  return { userId, ...query };
}

/** Says so, once, when a payment arrives while the page is open (a paid invoice that was not in the last read). */
export function usePaymentArrivals(proofs: PaymentProof[] | undefined, onOpen: (proof: PaymentProof) => void) {
  const seen = useRef<Set<string> | null>(null);
  useEffect(() => {
    if (!proofs) return;
    for (const proof of newProofs(seen.current, proofs)) {
      toast.success(`Payment received: ${fmtMoney(proof.amount, proof.currency)}${proof.client ? ` from ${proof.client}` : ""}`, {
        description: proof.providerConfirmed ? "Confirmed by Stripe." : "Recorded on your invoice.",
        action: { label: "View proof", onClick: () => onOpen(proof) },
      });
    }
    seen.current = new Set(proofs.map((p) => p.id));
  }, [proofs, onOpen]);
}
