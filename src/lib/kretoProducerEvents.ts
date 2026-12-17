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

/** What Kreto proposed. The producer's next moves, plus the two drafts it writes for the person to edit. */
export type KretoEventKind = ProducerKind | "application_draft" | "collab_brief_draft";
export type KretoEventName = ProducerEvent | "edited" | "accepted" | "completed";
export type KretoEventSurface = "kreto_page" | "scout" | "collab_request";

/** The values the database accepts (supabase/migrations/20261217100000_kreto_proposal_events.sql); a test keeps the two lists in step. */
export const KRETO_EVENT_KINDS: readonly KretoEventKind[] = ["cosign_to_answer", "enquiry_to_answer", "session_soon", "passport_gap", "intent_step", "ask_cosign", "application_draft", "collab_brief_draft"];
export const KRETO_EVENT_NAMES: readonly KretoEventName[] = ["shown", "opened", "drafted", "edited", "accepted", "dismissed", "completed"];
export const KRETO_EVENT_SURFACES: readonly KretoEventSurface[] = ["kreto_page", "scout", "collab_request"];

let unavailable = false;
const shownThisVisit = new Set<string>();
/** Test hook. */
export const resetProducerEvents = () => { unavailable = false; shownThisVisit.clear(); };

const isMissingFunction = (e: { code?: string | null; message?: string | null } | null) =>
  !!e && (e.code === "PGRST202" || e.code === "42883" || (/log_kreto_event/.test(e.message ?? "") && /does not exist|schema cache/i.test(e.message ?? "")));

export interface KretoEventExtras {
  /** Was the draft changed before it was used? Omitted when not applicable. */
  draftChanged?: boolean;
  /** 0 = used as drafted, 1 = fully rewritten. Computed in the browser; the text never leaves it. */
  editRatio?: number;
}

export async function logKretoEvent(
  kind: KretoEventKind, event: KretoEventName, surface: KretoEventSurface = "kreto_page", extras: KretoEventExtras = {},
): Promise<"sent" | "skipped" | "unavailable" | "error"> {
  if (unavailable) return "unavailable";
  if (event === "shown") {
    const key = `${surface}:${kind}`;
    if (shownThisVisit.has(key)) return "skipped";
    shownThisVisit.add(key);
  }
  try {
    const args: Record<string, unknown> = { p_kind: kind, p_surface: surface, p_event: event };
    if (typeof extras.draftChanged === "boolean") args.p_draft_changed = extras.draftChanged;
    if (typeof extras.editRatio === "number" && Number.isFinite(extras.editRatio)) args.p_edit_ratio = Math.min(1, Math.max(0, extras.editRatio));
    const { error } = await untyped.rpc("log_kreto_event", args);
    if (error) {
      if (isMissingFunction(error)) { unavailable = true; return "unavailable"; }
      return "error";
    }
    return "sent";
  } catch {
    return "error";
  }
}

/** The producer card's own events (kept as it was: same call, same arguments). */
export const logProducerEvent = (kind: ProducerKind, event: ProducerEvent) => logKretoEvent(kind, event, "kreto_page");
