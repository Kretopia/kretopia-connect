import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { toCreditReward, type CreditReward } from "@/lib/passport/creditRewards";

/**
 * The next verified credit the owner has not been congratulated for. Rewards are written by the server when a credit is genuinely verified
 * (never by the owner), so this only reads them, and acknowledges one once it has been shown so it is not shown again.
 */
export function useCreditReward(userId: string | undefined) {
  const [reward, setReward] = useState<CreditReward | null>(null);
  const [totalXp, setTotalXp] = useState<number | null>(null);

  useEffect(() => {
    if (!userId) { setReward(null); return; }
    let cancelled = false;
    (async () => {
      try {
        const { data, error } = await supabase
          .from("credit_verification_rewards" as never)
          .select("credit_id, status, points, credits(project_name)")
          .eq("user_id", userId)
          .is("seen_at", null)
          .order("awarded_at", { ascending: true })
          .limit(1);
        if (cancelled || error) return;
        const next = toCreditReward((data as unknown[] | null)?.[0]);
        if (!next) return;
        const { data: profile } = await supabase.from("profiles").select("xp").eq("user_id", userId).maybeSingle();
        if (cancelled) return;
        setTotalXp(typeof profile?.xp === "number" ? profile.xp : null);
        setReward(next);
      } catch {
        /* The celebration is a bonus: a failed read never gets in the way. */
      }
    })();
    return () => { cancelled = true; };
  }, [userId]);

  const acknowledge = useCallback(async () => {
    const current = reward;
    setReward(null);
    if (!current) return;
    try { await supabase.rpc("ack_credit_reward" as never, { p_credit_id: current.creditId } as never); } catch { /* shown again next time at worst */ }
  }, [reward]);

  return { reward, totalXp, acknowledge };
}
