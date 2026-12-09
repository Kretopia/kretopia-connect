import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/hooks/useAuth";
import { supabase } from "@/integrations/supabase/client";
import type { OverviewExpense, OverviewInvoice } from "@/lib/krePayOverview";

export const krePayOverviewKey = (userId: string | undefined) => ["krepay-overview", userId] as const;

/**
 * The person's own invoices and expenses, read once and shared by KrePay's money deck and Recent Activity (one query key, so
 * one fetch). Row-level security keeps both to the owner. `useKrePayLiveSync` keeps it current.
 */
export function useKrePayOverview() {
  const { user } = useAuth();
  const userId = user?.id;
  const query = useQuery({
    queryKey: krePayOverviewKey(userId),
    enabled: !!userId,
    retry: false,
    staleTime: 30_000,
    queryFn: async () => {
      const [invoiceResult, expenseResult] = await Promise.all([
        supabase
          .from("invoices")
          .select("id,invoice_number,recipient_name,document_type,total_amount,amount,currency,status,paid_at,due_date,created_at")
          .eq("issued_by", userId as string),
        supabase.from("expenses").select("id,title,vendor,category,amount,currency,date").eq("user_id", userId as string),
      ]);
      if (invoiceResult.error) throw invoiceResult.error;
      if (expenseResult.error) throw expenseResult.error;
      return {
        invoices: (invoiceResult.data ?? []) as OverviewInvoice[],
        expenses: (expenseResult.data ?? []) as OverviewExpense[],
      };
    },
  });
  return { userId, ...query };
}
