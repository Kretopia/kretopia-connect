import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { fetchInbox } from "@/lib/booking/bookingStudioApi";
import { normalizeIntents } from "@/lib/intents";
import type { ProducerSignals } from "@/lib/kretoProducer";

/**
 * What is waiting for this person, read with their own session (row security applies). Each part is read on its own: a part that
 * cannot be read is `null` (unknown) and the others still count. Nothing here calls a model or sends anything.
 */
export function useProducerSignals(userId: string | undefined, enabled = true) {
  return useQuery({
    queryKey: ["kreto-producer-signals", userId],
    enabled: !!userId && enabled,
    staleTime: 5 * 60_000,
    queryFn: async (): Promise<ProducerSignals> => {
      const uid = userId!;
      const [profile, credits, sent, incoming, inbox] = await Promise.allSettled([
        supabase.from("profiles").select("full_name, role, bio, primary_intents, primary_intent").eq("user_id", uid).maybeSingle(),
        supabase.from("credits").select("id", { count: "exact", head: true }).eq("user_id", uid),
        supabase.from("credit_endorsements").select("status").eq("requested_by", uid),
        supabase.from("credit_endorsements").select("token").eq("endorser_id", uid).eq("status", "pending").order("requested_at", { ascending: false }),
        fetchInbox(uid),
      ]);
      const ok = <T,>(r: PromiseSettledResult<T>): T | null => (r.status === "fulfilled" ? r.value : null);

      const p = ok(profile);
      const c = ok(credits);
      const s = ok(sent);
      const i = ok(incoming);
      const inb = ok(inbox);
      const row = p && !p.error ? p.data : null;

      const passport = row && c && !c.error && s && !s.error
        ? { profile: { full_name: row.full_name, role: row.role, bio: row.bio }, creditCount: c.count ?? 0, cosignStates: (s.data ?? []).map((r) => String(r.status)) }
        : null;
      const waiting = i && !i.error ? i.data ?? [] : null;
      const nextSession = inb?.upcoming?.[0] ? { startAt: inb.upcoming[0].start_at, title: inb.upcoming[0].title } : null;

      return {
        cosign: waiting ? { waiting: waiting.length, openHref: waiting.find((w) => w.token)?.token ? `/credit-verify?token=${encodeURIComponent(String(waiting.find((w) => w.token)!.token))}` : null } : null,
        enquiries: inb ? inb.enquiries?.length ?? 0 : null,
        nextSession,
        passport,
        intents: row ? normalizeIntents(row.primary_intents ?? row.primary_intent) : null,
      };
    },
  });
}
