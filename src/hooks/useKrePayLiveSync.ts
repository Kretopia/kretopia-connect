import { useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { krePayOverviewKey } from "@/hooks/useKrePayOverview";
import { krePayProofsKey } from "@/hooks/useKrePayProofs";

/** Raised by the invoice form and the expense flows once something was saved, so KrePay reads it again at once. */
export const KREPAY_ACTIVITY_EVENTS = ["thrivepay:activity-changed", "thrivepay:expense-added"] as const;

/**
 * Keeps KrePay's figures and Recent Activity current: an invoice or expense saved on this page (an event), or changed from
 * another tab or device (a realtime change on the person's own rows). Mount it once per page. `live` is true only while the
 * realtime channel is really subscribed; the events work either way.
 */
export function useKrePayLiveSync(userId: string | undefined, onChange?: () => void) {
  const queryClient = useQueryClient();
  const [live, setLive] = useState(false);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  useEffect(() => {
    if (!userId) return;
    const refresh = () => {
      void queryClient.invalidateQueries({ queryKey: krePayOverviewKey(userId) });
      void queryClient.invalidateQueries({ queryKey: krePayProofsKey(userId) });
      onChangeRef.current?.();
    };
    for (const name of KREPAY_ACTIVITY_EVENTS) window.addEventListener(name, refresh);

    let channel: ReturnType<typeof supabase.channel> | null = null;
    try {
      if (typeof supabase.channel === "function") {
        const on = (table: string, column: string) => ({ event: "*" as const, schema: "public", table, filter: `${column}=eq.${userId}` });
        channel = supabase
          .channel(`krepay-activity-${userId}`)
          .on("postgres_changes", on("invoices", "issued_by"), refresh)
          .on("postgres_changes", on("expenses", "user_id"), refresh)
          .on("postgres_changes", on("transactions", "user_id"), refresh)
          .subscribe((status) => setLive(status === "SUBSCRIBED"));
      }
    } catch {
      // No realtime on this backend: saves on this page still refresh through the events above.
    }

    return () => {
      for (const name of KREPAY_ACTIVITY_EVENTS) window.removeEventListener(name, refresh);
      setLive(false);
      if (channel) void supabase.removeChannel(channel);
    };
  }, [queryClient, userId]);

  return { live };
}
