// The professional's side of booking. Reads and writes go to database functions that check the signed-in user is the workspace owner
// (nothing here is trusted for that), plus `booking-studio` for the two things a database function cannot do: private files and signed links.
// Every refusal is turned into a sentence the professional can act on; anything unknown reads as one generic message and shows no internals.
import { supabase } from "@/integrations/supabase/client";

export class StudioError extends Error {
  constructor(message: string, public code: string = "error") { super(message); this.name = "StudioError"; }
}

const REASONS: Array<[RegExp, string]> = [
  [/merchant_check_required/, "Check your own account for this payment first, then tick the box."],
  [/claim_already_reviewed/, "This payment was already reviewed."],
  [/a rejection needs a reason/, "Add a short reason so your client knows what to fix."],
  [/confirmed amount required/, "Enter the amount you received."],
  [/slot_taken|no_double_booking|overlap/, "That time is no longer free."],
  [/slot_outside_availability|outside/, "That time is outside your weekly hours."],
  [/slot_in_the_past|in the past/, "That time has already passed."],
  [/policy_not_accepted/, "Confirm that your client agreed to the written terms."],
  [/valid_until must be in the future/, "The quote's expiry must be in the future."],
  [/project is /, "This booking has already moved on, so that can't be done now."],
  [/cannot go from/, "This booking can't move to that step right now."],
  [/deposit.*(reconciled|not)|needs.*deposit/, "The deposit has not been confirmed yet."],
  [/kind_cannot_change/, "A service can't change between fixed price and quote. Make a new service instead."],
  [/service_archived/, "This service was archived."],
  [/needs a price/, "A fixed-price service needs a price."],
  [/check constraint|deposit/, "Check the amounts: a deposit can't be more than the price."],
  [/client contact required/, "Add an email or a phone number for your client."],
  [/bad email/, "That email address doesn't look right."],
  [/client name required/, "Add your client's name."],
  [/service not found/, "That service isn't available."],
  [/not_owner|not allowed|permission denied/, "You don't have access to this workspace."],
  [/bad hours|weekday|time zone|timezone/, "Check your weekly hours and time zone."],
  [/idempotency/, "Please try again."],
  [/plan_limit_services/, "Your free plan has reached its limit of published services. Start your 30-day trial or archive one first."],
  [/plan_limit_projects/, "Your free plan has reached this month's limit of new bookings. Start your 30-day trial to keep taking bookings."],
  [/trial_already_used/, "Your 30-day trial has already been used on this workspace."],
  [/already_pro/, "This workspace is already on the full plan."],
  [/review_consent_missing/, "This client didn't allow their review to be shown, so it stays private."],
  [/review_not_allowed_yet|a review needs/, "Reviews open once the work is delivered."],
  [/credit_exists/, "A credit request already exists for this booking."],
  [/credit_permission_missing/, "The client hasn't allowed this credit yet."],
  [/review not found/, "That review isn't available."],
];

export function describeStudioError(raw: unknown): string {
  const text = raw instanceof Error ? raw.message : typeof raw === "string" ? raw : typeof (raw as { message?: unknown })?.message === "string" ? (raw as { message: string }).message : "";
  for (const [pattern, message] of REASONS) if (pattern.test(text)) return message;
  return "Something went wrong. Please try again.";
}

/** One database function as the signed-in user. The owner id is sent because the function checks it equals the caller; it is never the authority. */
export async function ownerRpc<T = unknown>(fn: string, args: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.rpc(fn as never, args as never);
  if (error) throw new StudioError(describeStudioError(error), "rpc");
  return data as T;
}

export async function callStudioEndpoint<T = Record<string, unknown>>(body: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.functions.invoke("booking-studio", { body });
  if (error) {
    // The endpoint's own sentence travels in the response body; fall back to a generic one.
    let message = "Something went wrong. Please try again.";
    try { const ctx = (error as { context?: Response }).context; if (ctx) { const j = await ctx.clone().json(); if (typeof j?.error === "string") message = j.error; } } catch { /* generic */ }
    throw new StudioError(message, "endpoint");
  }
  return data as T;
}

// ── read models (shapes mirror booking_owner_inbox / booking_owner_project) ────────────────────────────────────────────────────

export interface InboxEnquiry { project_id: string; title: string; client_name: string | null; created_at: string; source: string }
export interface InboxAwaiting { project_id: string; title: string; client_name: string | null; status: string; created_at: string }
export interface InboxClaim { claim_id: string; project_id: string; title: string; client_name: string | null; request_kind: string; requested_idr: number; claimed_idr: number; method: string; reference: string | null; paid_at: string; has_proof: boolean; submitted_at: string; exception: string | null }
export interface InboxException { claim_id: string; project_id: string; title: string; client_name: string | null; reason: string; status: string; requested_idr: number; claimed_idr: number; confirmed_idr: number | null; submitted_at: string }
export interface InboxSession { session_id: string; project_id: string; title: string; client_name: string | null; status?: string; start_at: string; end_at?: string; time_zone: string; hold_expires_at?: string | null }
export interface Inbox { enquiries: InboxEnquiry[]; awaiting_client: InboxAwaiting[]; claims: InboxClaim[]; exceptions: InboxException[]; upcoming: InboxSession[]; to_close: InboxSession[] }

export interface StudioClaim { id: string; status: "PENDING_REVIEW" | "MERCHANT_CONFIRMED" | "REJECTED"; claimed_idr: number; confirmed_idr: number | null; method: string; reference: string | null; paid_at: string; submitted_at: string; has_proof: boolean; rejection_reason: string | null; exception: string | null; exception_resolved_at: string | null; exception_note: string | null }
export interface StudioRequest { id: string; kind: string; amount_idr: number; status: string; due_at: string | null; net_received_idr: number; claims: StudioClaim[]; receipts: Array<{ id: number; type: string; amount_idr: number; created_at: string; reason: string | null; reverses: number | null }> }
export interface StudioSession { id: string; resource_id: string; status: string; start_at: string; end_at: string; time_zone: string; rescheduled_count: number; hold_expires_at: string | null }
export interface StudioQuote { id: string; version: number; amount_idr: number; deposit_idr: number; scope_summary: string; status: string; valid_until: string; accepted_at: string | null; proposed_session_id: string | null }
export interface StudioProject {
  project: { id: string; title: string; kind: "fixed" | "quote"; status: string; scope: Record<string, unknown> | null; total_idr: number | null; deposit_due_idr: number; source: string; policy_accepted_at: string | null; policy_snapshot: unknown; created_at: string; net_received_idr: number; service_slug: string | null; review_invited_at: string | null };
  client: { id: string; name: string | null; email: string | null; phone: string | null; email_verified: boolean; notes: string | null };
  sessions: StudioSession[]; quotes: StudioQuote[]; requests: StudioRequest[]; activity: Array<{ event: string; actor: string; at: string }>;
}

export interface ServiceVersion { id: string; version: number; title: string; description: string | null; duration_minutes: number; buffer_before_minutes: number; buffer_after_minutes: number; price_idr: number | null; price_is_from: boolean; deposit_idr: number; cancellation_policy: string; hold_minutes: number; template: Record<string, unknown> }
export interface OwnerService { service_id: string; slug: string; vertical: string; kind: "fixed" | "quote"; status: "draft" | "published" | "archived"; published: ServiceVersion | null; latest: ServiceVersion | null; has_unpublished_changes: boolean; open_projects: number }
export interface OwnerHours { resource_id: string; name: string; timezone: string; rules: Array<{ weekday: number; start_minute: number; end_minute: number }> }
export interface PaymentDestination { id: string; version: number; merchant_name: string; qris_storage_path: string | null; bank_name: string | null; account_name: string | null; account_number: string | null; created_at: string }

// ── trust (reviews and credits) and the plan ─────────────────────────────────────────────────────────────────────────────────
export interface TrustReview { id: string; project_id: string; title: string; client_name: string | null; rating: number; body: string | null; consent_to_publish: boolean; status: "submitted" | "published" | "hidden"; created_at: string; published_at: string | null }
export interface TrustCredit { id: string; project_id: string; title: string; client_name: string | null; caption: string; allowed: boolean; status: string; created_at: string; published_at: string | null }
export interface FinishedWork { project_id: string; title: string; client_name: string | null; review_invited: boolean; has_review: boolean; has_credit: boolean }
export interface Trust { reviews: TrustReview[]; credits: TrustCredit[]; finished: FinishedWork[] }
export interface PlanStatus {
  plan: "free" | "trial" | "pro"; trial_started_at: string | null; trial_ends_at: string | null; trial_days_left: number | null; trial_available: boolean;
  limits: { published_services: number | null; new_projects_per_month: number | null };
  usage: { published_services: number; new_projects_this_month: number };
}

export const fetchTrust = (owner: string) => ownerRpc<Trust>("booking_owner_trust", { p_owner: owner });
export const fetchPlan = (owner: string) => ownerRpc<PlanStatus>("booking_plan_status", { p_owner: owner });
export const startTrial = (owner: string) => ownerRpc<string>("booking_start_trial", { p_owner: owner });
export const setReviewStatus = (owner: string, review: string, status: "published" | "hidden") => ownerRpc<null>("booking_owner_set_review_status", { p_owner: owner, p_review: review, p_status: status });
export const inviteReview = (owner: string, project: string) => ownerRpc<null>("booking_invite_review", { p_owner: owner, p_project: project });
export const addCreditDraft = (owner: string, project: string, caption: string) => ownerRpc<string>("booking_owner_add_credit_draft", { p_owner: owner, p_project: project, p_caption: caption });
export const publishCredit = (owner: string, draft: string) => ownerRpc<null>("booking_publish_credit_draft", { p_owner: owner, p_draft: draft });

export const fetchInbox = (owner: string) => ownerRpc<Inbox>("booking_owner_inbox", { p_owner: owner });
export const fetchProject = (owner: string, project: string) => ownerRpc<StudioProject>("booking_owner_project", { p_owner: owner, p_project: project });
export const fetchServices = (owner: string) => ownerRpc<OwnerService[]>("booking_owner_services", { p_owner: owner });
export const fetchHours = (owner: string) => ownerRpc<OwnerHours | null>("booking_owner_hours", { p_owner: owner });
export async function fetchDestination(owner: string): Promise<PaymentDestination | null> {
  const { data, error } = await supabase.from("booking_payment_destinations" as never).select("id, version, merchant_name, qris_storage_path, bank_name, account_name, account_number, created_at").eq("owner_id" as never, owner as never).is("superseded_at" as never, null as never).maybeSingle();
  if (error) throw new StudioError(describeStudioError(error), "rpc");
  return (data as PaymentDestination | null) ?? null;
}

// ── money in minutes and rupiah, the way the screens and the database want them ───────────────────────────────────────────────────

/** `10:30` -> 630 minutes after midnight; null for anything else. */
export function parseClock(text: string): number | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(text.trim());
  if (!m) return null;
  const h = Number(m[1]), min = Number(m[2]);
  return h <= 24 && min < 60 && h * 60 + min <= 1440 ? h * 60 + min : null;
}
export function formatMinute(minute: number): string { return `${String(Math.floor(minute / 60)).padStart(2, "0")}:${String(minute % 60).padStart(2, "0")}`; }
export const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"] as const;

/** Whole rupiah from what a person typed (`1.500.000`, `Rp 1,500,000`); null when it is not a positive whole number. */
export function parseIdr(text: string): number | null {
  const digits = text.replace(/[^\d]/g, "");
  if (!digits || digits.length > 12) return null;
  const n = Number(digits);
  return Number.isSafeInteger(n) && n > 0 ? n : null;
}
