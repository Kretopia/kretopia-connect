import type { SupabaseClient } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
import type { ProducerKind } from "@/lib/kretoProducer";

/**
 * Usefulness events for the producer card (docs/ux/PROPOSALS.md P9): shown, opened, drafted, dismissed. Enumerated values only: no text,
 * no content, no names. The database function does not exist until Noé applies the paste script; until then (and on any failure) this does
 * nothing and never affects the screen. "shown" is sent once per kind per visit.
 */
const untyped = supabase as unknown as SupabaseClient;

export type ProducerEvent = "shown" | "opened" | "drafted" | "dismissed";

let unavailable = false;
const shownThisVisit = new Set<string>();
/** Test hook. */
export const resetProducerEvents = () => { unavailable = false; shownThisVisit.clear(); };

const isMissingFunction = (e: { code?: string | null; message?: string | null } | null) =>
  !!e && (e.code === "PGRST202" || e.code === "42883" || (/log_kreto_event/.test(e.message ?? "") && /does not exist|schema cache/i.test(e.message ?? "")));

export async function logProducerEvent(kind: ProducerKind, event: ProducerEvent): Promise<"sent" | "skipped" | "unavailable" | "error"> {
  if (unavailable) return "unavailable";
  if (event === "shown") {
    if (shownThisVisit.has(kind)) return "skipped";
    shownThisVisit.add(kind);
  }
  try {
    const { error } = await untyped.rpc("log_kreto_event", { p_kind: kind, p_surface: "kreto_page", p_event: event });
    if (error) {
      if (isMissingFunction(error)) { unavailable = true; return "unavailable"; }
      return "error";
    }
    return "sent";
  } catch {
    return "error";
  }
}
