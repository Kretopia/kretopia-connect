import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { buildReferralCode } from "@/lib/talentManagerCode";
import type { Commission, Referral } from "@/lib/talentManagerAnalytics";

export interface ManagerData {
  id: string;
  referral_code: string;
  commission_rate: number;
  display_name: string | null;
  organization: string | null;
  total_referred: number;
  total_earned: number;
  is_active: boolean;
}

export interface TalentProfile {
  user_id: string;
  full_name: string | null;
  avatar_url: string | null;
  role: string | null;
  username: string | null;
}

export interface ManagerBundle {
  manager: ManagerData | null;
  referrals: Referral[];
  commissions: Commission[];
}

const key = (userId: string | undefined) => ["talent-manager", userId] as const;

/** The manager row with the roster and commissions booked on it: one read, shared by every section of the page. */
export function useManagerBundle(userId: string | undefined) {
  return useQuery({
    queryKey: key(userId),
    enabled: !!userId,
    queryFn: async (): Promise<ManagerBundle> => {
      const { data: manager, error } = await supabase.from("talent_managers").select("*").eq("manager_user_id", userId!).maybeSingle();
      if (error) throw error;
      if (!manager) return { manager: null, referrals: [], commissions: [] };
      const [refs, comms] = await Promise.all([
        supabase.from("talent_referrals").select("*").eq("manager_id", manager.id).order("referred_at", { ascending: false }),
        supabase.from("referral_commissions").select("*").eq("manager_id", manager.id).order("created_at", { ascending: false }),
      ]);
      if (refs.error) throw refs.error;
      if (comms.error) throw comms.error;
      return { manager: manager as ManagerData, referrals: (refs.data || []) as Referral[], commissions: (comms.data || []) as Commission[] };
    },
  });
}

/** Link visits are optional: until the counter exists the read fails and nothing is shown. */
export function useLinkVisits(managerId: string | undefined) {
  return useQuery({
    queryKey: ["talent-manager-visits", managerId],
    enabled: !!managerId,
    retry: false,
    queryFn: async (): Promise<number | null> => {
      try {
        const { data, error } = await (supabase as unknown as { from: (t: string) => { select: (c: string) => { eq: (c: string, v: string) => Promise<{ data: { visits: number }[] | null; error: unknown }> } } })
          .from("referral_link_visits").select("visits").eq("manager_id", managerId!);
        if (error || !data) return null;
        return data.reduce((n, r) => n + r.visits, 0);
      } catch {
        return null;
      }
    },
  });
}

/** The public face of the talents on the roster (name, avatar, role): only what a guest could see anyway. */
export function useTalentProfiles(ids: string[]) {
  const sorted = [...new Set(ids)].sort();
  return useQuery({
    queryKey: ["talent-manager-profiles", sorted],
    enabled: sorted.length > 0,
    staleTime: 5 * 60_000,
    queryFn: async (): Promise<Record<string, TalentProfile>> => {
      const { data } = await supabase.from("public_profiles_safe").select("user_id, full_name, avatar_url, role, username").in("user_id", sorted.slice(0, 200));
      const out: Record<string, TalentProfile> = {};
      for (const p of (data || []) as TalentProfile[]) if (p.user_id) out[p.user_id] = p;
      return out;
    },
  });
}

/** Creates the manager row, then switches manager mode on, exactly as the page did before. */
export function useActivateManager(userId: string | undefined, onDone?: () => void) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (custom: string) => {
      const built = buildReferralCode(custom);
      if (built.ok !== true) throw new Error(built.error);
      const { data: profile } = await supabase.from("profiles").select("full_name").eq("user_id", userId!).single();
      const { error } = await supabase.from("talent_managers").insert({
        manager_user_id: userId!,
        referral_code: built.code,
        display_name: profile?.full_name || null,
        commission_rate: 10,
      });
      if (error) throw error;
      await supabase.from("profiles").update({ is_manager_mode: true }).eq("user_id", userId!);
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: key(userId) });
      toast.success("Manager profile created!");
      onDone?.();
    },
    onError: (error: { code?: string; message?: string }) => {
      if (error?.code === "23505") toast.error("That referral code is already taken. Try another.");
      else if (error?.message && /letters or numbers|reserved/.test(error.message)) toast.error(error.message);
      else toast.error("Failed to create manager profile");
    },
  });
}
