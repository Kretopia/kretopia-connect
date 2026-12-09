import { useCallback } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/hooks/useAuth";
import { supabase } from "@/integrations/supabase/client";
import { recallBankPick, summarizeConnectedBank, type ConnectedBank } from "@/lib/banks/connectedBank";

const keyFor = (userId: string | undefined) => ["invoice-sepa-beneficiary", userId] as const;

/**
 * The one place the signed-in person's connected bank is read, so "Bank transfer for invoices" and the
 * KrePay overview always agree. Owner-only (row-level security), and masked before it reaches any component.
 */
export function useConnectedBank() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const userId = user?.id;

  const query = useQuery({
    queryKey: keyFor(userId),
    enabled: !!userId,
    retry: false,
    staleTime: 60_000,
    queryFn: async (): Promise<ConnectedBank | null> => {
      const { data, error } = await supabase
        .from("invoice_sepa_beneficiaries")
        .select("beneficiary_name, iban, bic")
        .eq("user_id", userId as string)
        .maybeSingle();
      if (error) throw error;
      return data ? summarizeConnectedBank(data.beneficiary_name, data.iban, data.bic, recallBankPick(userId)) : null;
    },
  });

  const setConnected = useCallback(
    (value: ConnectedBank | null) => queryClient.setQueryData(keyFor(userId), value),
    [queryClient, userId],
  );

  return { connected: query.data ?? null, loading: !!userId && query.isLoading, setConnected };
}
