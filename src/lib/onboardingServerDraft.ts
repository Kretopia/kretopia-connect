import type { SupabaseClient } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";

/**
 * The server copy of the onboarding draft (flag FEATURE_ONBOARDING_V2_SERVER_DRAFT; table in docs/security/ONBOARDING_DRAFTS_PASTE.sql).
 *
 * It exists so a closed tab or another device resumes where the person was. It is owner-only, never a profile, and never shown as "saved":
 * the profile is written only by the person's own final save. Production's database is the legacy backend, which may not have the table
 * yet: when, and only when, the database says the table does not exist, every call here quietly answers "unavailable" and the browser draft
 * remains the only one. Any other failure is reported as such and never retried silently as success.
 */
const untyped = supabase as unknown as SupabaseClient;

export const SERVER_DRAFT_TTL_MS = 30 * 24 * 60 * 60 * 1000;
/** The database refuses payloads above 64 KB; stay under it with room for the JSON overhead. */
export const SERVER_DRAFT_MAX_CHARS = 60_000;
/** The browser draft is only trusted for a day (sessionStorage is per tab); the server draft lasts as long as its row. */
export const LOCAL_DRAFT_TTL_MS = 24 * 60 * 60 * 1000;

export interface DraftPayload { ts?: number; [key: string]: unknown }

export type ServerDraftResult =
  | { state: "found"; draft: DraftPayload; savedAt: number }
  | { state: "none" }
  | { state: "unavailable" }
  | { state: "error" };

interface DbError { code?: string | null; message?: string | null }

/** The table is not in the database (Postgres 42P01) or not in PostgREST's schema cache (PGRST205 / 404). */
export const isMissingDraftTable = (e: DbError | null | undefined): boolean =>
  !!e && (e.code === "42P01" || e.code === "PGRST205" || e.code === "PGRST204" || (/onboarding_drafts/.test(e.message ?? "") && /does not exist|schema cache/i.test(e.message ?? "")));

let tableMissing = false;
/** Test hook: forget that the table was found missing. */
export const resetServerDraftAvailability = () => { tableMissing = false; };

/** Whether there is anything worth keeping: an empty form must not create a row. */
export function hasDraftContent(d: { profileUrl?: string; role?: string; bio?: string; skills?: unknown[]; discoveredCredits?: unknown[]; primaryIntents?: unknown[]; fullName?: string; location?: string }): boolean {
  return !!(d.profileUrl?.trim() || d.role?.trim() || d.bio?.trim() || d.location?.trim() || d.skills?.length || d.discoveredCredits?.length || d.primaryIntents?.length || d.fullName?.trim());
}

/**
 * Which draft to resume: the more recent one that has not expired. A browser draft older than a day is ignored (as before); a server
 * draft is ignored once its expiry has passed. Ties go to the browser draft, which is the one already on screen.
 */
export function pickDraft(
  local: DraftPayload | null,
  server: { draft: DraftPayload; savedAt: number } | null,
  now = Date.now(),
): { draft: DraftPayload; from: "browser" | "server" } | null {
  const localOk = local && typeof local.ts === "number" && now - local.ts < LOCAL_DRAFT_TTL_MS ? local : null;
  const serverOk = server && now - server.savedAt < SERVER_DRAFT_TTL_MS ? server : null;
  if (localOk && serverOk) return serverOk.savedAt > (localOk.ts as number) ? { draft: serverOk.draft, from: "server" } : { draft: localOk, from: "browser" };
  if (serverOk) return { draft: serverOk.draft, from: "server" };
  if (localOk) return { draft: localOk, from: "browser" };
  return null;
}

export async function loadServerDraft(userId: string): Promise<ServerDraftResult> {
  if (tableMissing) return { state: "unavailable" };
  try {
    const { data, error } = await untyped.from("onboarding_drafts").select("payload, updated_at, expires_at").eq("user_id", userId).maybeSingle();
    if (error) {
      if (isMissingDraftTable(error)) { tableMissing = true; return { state: "unavailable" }; }
      return { state: "error" };
    }
    if (!data) return { state: "none" };
    const row = data as { payload: DraftPayload | null; updated_at: string; expires_at: string };
    if (!row.payload || typeof row.payload !== "object") return { state: "none" };
    if (Date.parse(row.expires_at) < Date.now()) { void deleteServerDraft(userId); return { state: "none" }; }
    return { state: "found", draft: row.payload, savedAt: Date.parse(row.updated_at) || 0 };
  } catch {
    return { state: "error" };
  }
}

/** "saved" only when the database returned the row it stored; anything else is not a success. */
export async function saveServerDraft(userId: string, payload: DraftPayload): Promise<"saved" | "unavailable" | "too_large" | "error"> {
  if (tableMissing) return "unavailable";
  if (JSON.stringify(payload).length > SERVER_DRAFT_MAX_CHARS) return "too_large";
  try {
    const now = new Date();
    const { data, error } = await untyped
      .from("onboarding_drafts")
      .upsert({ user_id: userId, payload, updated_at: now.toISOString(), expires_at: new Date(now.getTime() + SERVER_DRAFT_TTL_MS).toISOString() }, { onConflict: "user_id" })
      .select("user_id")
      .single();
    if (error) {
      if (isMissingDraftTable(error)) { tableMissing = true; return "unavailable"; }
      return "error";
    }
    return (data as { user_id?: string } | null)?.user_id === userId ? "saved" : "error";
  } catch {
    return "error";
  }
}

export async function deleteServerDraft(userId: string): Promise<void> {
  if (tableMissing) return;
  try {
    const { error } = await untyped.from("onboarding_drafts").delete().eq("user_id", userId);
    if (error && isMissingDraftTable(error)) tableMissing = true;
  } catch { /* best effort: an expired row is ignored on read anyway */ }
}
