import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { friendlyError } from "@/lib/foundingCircle/console";

type Rpc = (fn: string, args?: Record<string, unknown>) => Promise<{ data: unknown; error: { message: string } | null }>;
const rpc: Rpc = (fn, args) => (supabase.rpc as unknown as Rpc)(fn, args ?? {});

export interface MyBadge { member_no: number; visible: boolean; status: "active" | "suspended" | "revoked" }

/** What a visitor may see: the number, or null. A hidden, suspended or revoked membership and no membership all read the same. Any error reads as nothing. */
export function usePublicBadge(userId: string | undefined, enabled: boolean) {
  return useQuery<number | null>({
    queryKey: ["founding-circle", "badge", "public", userId], enabled: enabled && !!userId, staleTime: 5 * 60_000, retry: 0,
    queryFn: async () => {
      const { data, error } = await rpc("fc_badge_for", { p_user: userId });
      if (error) return null;
      const n = (data as { member_no?: number } | null)?.member_no;
      return typeof n === "number" ? n : null;
    },
  });
}

/** The owner's own membership, including a badge that is not public. Null when the account has no membership. */
export function useMyBadge(userId: string | undefined, enabled: boolean) {
  return useQuery<MyBadge | null>({
    queryKey: ["founding-circle", "badge", "mine", userId], enabled: enabled && !!userId, staleTime: 60_000, retry: 0,
    queryFn: async () => {
      const { data, error } = await rpc("fc_my_badge", {});
      if (error) return null;
      return (data as MyBadge | null) ?? null;
    },
  });
}

export function useSetBadgeVisibility(userId: string | undefined) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, boolean>({
    mutationFn: async (visible) => {
      const { data, error } = await rpc("fc_set_badge_visibility", { p_visible: visible });
      if (error) throw new Error(friendlyError(error.message));
      return data;
    },
    onSettled: () => qc.invalidateQueries({ queryKey: ["founding-circle", "badge"] }),
  });
}
