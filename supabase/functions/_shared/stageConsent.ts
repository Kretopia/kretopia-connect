/**
 * Consent gate for audition stages ("recorded and reviewed").
 *
 * A stage that records AND has review switched on must not put a candidate on stage until that candidate has accepted the notice
 * (stage_audition_consents). Decided here, once, so start-stage-turn, promote-raised-hand and raise-hand-stage cannot drift apart.
 *
 *  - Feature absent (the migration has not been pasted: Postgres 42703 "column does not exist") → not required. Nothing is reviewed yet.
 *  - Any other lookup failure → refused ("could not check"). A recorded candidate is never let through on a guess.
 */

export type ConsentCode = "CONSENT_REQUIRED" | "CONSENT_CHECK_FAILED";
export type ConsentResult =
  | { ok: true; required: boolean }
  | { ok: false; code: ConsentCode; message: string };

export const CONSENT_REQUIRED_MESSAGE =
  "This stage is recorded and reviewed. The candidate has to accept that notice before they can come on stage.";
export const CONSENT_CHECK_FAILED_MESSAGE =
  "We couldn't check the recording consent for this stage, so nobody was put on stage. Try again in a moment.";

// A Supabase client, loosely typed so a test can pass a fake.
// deno-lint-ignore no-explicit-any
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = { from(table: string): any };

const isMissingColumn = (e: { code?: string; message?: string } | null | undefined) =>
  !!e && (e.code === "42703" || /review_enabled/.test(e.message ?? "") && /column|does not exist|schema cache/i.test(e.message ?? ""));

export function consentRequired(stage: { review_enabled?: boolean | null; recording_enabled?: boolean | null } | null | undefined): boolean {
  return !!stage && stage.review_enabled === true && stage.recording_enabled === true;
}

export async function checkAuditionConsent(db: Db, stageId: string, candidateUserId: string): Promise<ConsentResult> {
  let stage: { review_enabled?: boolean | null; recording_enabled?: boolean | null } | null = null;
  try {
    const res = await db.from("curated_stages").select("review_enabled, recording_enabled").eq("id", stageId).maybeSingle();
    if (res.error) {
      if (isMissingColumn(res.error)) return { ok: true, required: false };
      return { ok: false, code: "CONSENT_CHECK_FAILED", message: CONSENT_CHECK_FAILED_MESSAGE };
    }
    stage = res.data ?? null;
  } catch {
    return { ok: false, code: "CONSENT_CHECK_FAILED", message: CONSENT_CHECK_FAILED_MESSAGE };
  }
  if (!stage) return { ok: false, code: "CONSENT_CHECK_FAILED", message: CONSENT_CHECK_FAILED_MESSAGE };
  if (!consentRequired(stage)) return { ok: true, required: false };

  try {
    const res = await db.from("stage_audition_consents").select("user_id").eq("stage_id", stageId).eq("user_id", candidateUserId).maybeSingle();
    // Review is on: any failure here (even a missing table) refuses rather than records someone unasked.
    if (res.error) return { ok: false, code: "CONSENT_CHECK_FAILED", message: CONSENT_CHECK_FAILED_MESSAGE };
    if (!res.data) return { ok: false, code: "CONSENT_REQUIRED", message: CONSENT_REQUIRED_MESSAGE };
    return { ok: true, required: true };
  } catch {
    return { ok: false, code: "CONSENT_CHECK_FAILED", message: CONSENT_CHECK_FAILED_MESSAGE };
  }
}
