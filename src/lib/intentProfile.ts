import { supabase } from "@/integrations/supabase/client";
import { normalizeIntents, type PrimaryIntent } from "@/lib/intents";

const weekStart = () => {
  const d = new Date();
  const day = d.getDay() || 7;
  d.setDate(d.getDate() - day + 1);
  return d.toISOString().slice(0, 10);
};

const sameSet = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((x) => b.includes(x));

/**
 * Saves the member's intents (an empty list clears them) and confirms what the database kept. An UPDATE that matches no row
 * succeeds without saving anything, so success is only reported when the returned row holds what was sent.
 */
export async function saveIntents(userId: string, intents: readonly PrimaryIntent[]): Promise<PrimaryIntent[]> {
  const list = [...intents];
  const { data, error } = await supabase
    .from("profiles")
    .update({
      primary_intents: list,
      primary_intent: list[0] ?? null,
      intent_set_at: list.length ? new Date().toISOString() : null,
      intent_week_start: list.length ? weekStart() : null,
    })
    .eq("user_id", userId)
    .select("user_id, primary_intents")
    .single();
  if (error) throw error;
  const kept = normalizeIntents(data?.primary_intents);
  if (data?.user_id !== userId || !sameSet(kept, list)) throw new Error("Your choice could not be saved. Try again.");
  return kept;
}
