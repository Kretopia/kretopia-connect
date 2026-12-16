import type { SupabaseClient } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
import { isFeatureEnabled } from "@/lib/featureFlags";

/**
 * Candidate side of audition consent (docs/product/SOUNDSTAGES_REVIEW_SCREEN.md). The same rule is enforced on the server by
 * supabase/functions/_shared/stageConsent.ts; this file only decides what the screen shows.
 */
const untyped = supabase as unknown as SupabaseClient;

export interface ReviewedStage { review_enabled?: boolean | null; recording_enabled?: boolean | null; status?: string }

/** The notice applies to a stage that records AND has review switched on — and only while the feature flag is on. */
export function consentRequired(stage: ReviewedStage | null | undefined): boolean {
  return isFeatureEnabled("FEATURE_STAGE_AUDITION_REVIEW") && !!stage && stage.review_enabled === true && stage.recording_enabled === true;
}

/** true / false, or null when it could not be read: unknown is never shown as "not accepted" or as "accepted". */
export async function hasAcceptedConsent(stageId: string, userId: string): Promise<boolean | null> {
  const { data, error } = await untyped.from("stage_audition_consents").select("user_id").eq("stage_id", stageId).eq("user_id", userId).maybeSingle();
  if (error) return null;
  return !!data;
}

/** Host only (RLS): who has accepted, as a set of user ids; null when it could not be read. */
export async function consentedUserIds(stageId: string): Promise<Set<string> | null> {
  const { data, error } = await untyped.from("stage_audition_consents").select("user_id").eq("stage_id", stageId);
  if (error || !Array.isArray(data)) return null;
  return new Set((data as { user_id: string }[]).map((r) => r.user_id));
}

/** The host turns review on or off; it only makes sense for a recorded stage that has not ended. */
export async function setReviewEnabled(stageId: string, enabled: boolean): Promise<{ ok: true } | { ok: false; message: string }> {
  const { data, error } = await untyped.from("curated_stages").update({ review_enabled: enabled }).eq("id", stageId).select("id").maybeSingle();
  if (error) {
    const missing = /review_enabled/.test(error.message ?? "") || error.code === "42703";
    return { ok: false, message: missing ? "Audition review isn't switched on for this account yet." : "That didn't save. Nothing changed." };
  }
  if (!data) return { ok: false, message: "Only the host can change this." };
  return { ok: true };
}

/** An edge function that answers 4xx carries its own sentence in the body; supabase-js only exposes a generic message. */
export async function functionErrorMessage(e: unknown, fallback: string): Promise<string> {
  try {
    const ctx = (e as { context?: Response })?.context;
    if (ctx && typeof ctx.json === "function") {
      const body = await ctx.clone().json();
      if (body && typeof body.error === "string" && body.error.length < 300) return body.error;
    }
  } catch { /* fall through */ }
  const m = (e as { message?: string })?.message;
  return m && !/non-2xx/i.test(m) ? m : fallback;
}
