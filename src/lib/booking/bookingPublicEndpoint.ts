// The browser's side of the public booking endpoint (`booking-public`). It never talks to a table and never holds a secret: it sends the
// publishable key only, and a guest's own session token, which the server hashed before storing. Every refusal comes back as a BookingApiError
// with a sentence the guest can act on and a stable code the screens branch on.
import type { PublicSlot } from "@/lib/booking/bookingTime";

const URL_BASE = (import.meta.env.VITE_SUPABASE_URL as string | undefined) ?? "";
const PUBLISHABLE_KEY = (import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined) ?? "";

export class BookingApiError extends Error {
  constructor(message: string, public code: string, public status: number) { super(message); this.name = "BookingApiError"; }
  /** The time the guest chose is gone: go back to the time list. */
  get slotGone() { return this.code === "slot_taken" || this.code === "slot_not_offered"; }
  get sessionEnded() { return this.code === "session_expired"; }
}

export interface PublicOwner { name: string | null; avatar_url: string | null; handle: string }
export interface PublicService {
  slug: string; vertical: string; kind: "fixed" | "quote"; version_id: string; version: number;
  title: string; description: string | null; duration_minutes: number;
  price_idr: number | null; price_is_from: boolean; deposit_idr: number;
  cancellation_policy: string; hold_minutes: number; template: Record<string, unknown>; bookable: boolean;
}
export interface PaymentDestination { merchant_name: string; qris_url?: string | null; bank_name: string | null; account_name: string | null; account_number: string | null }
export interface GuestClaim { status: "PENDING_REVIEW" | "MERCHANT_CONFIRMED" | "REJECTED"; submitted_at: string; claimed_idr: number; confirmed_idr: number | null; rejection_reason: string | null }
export interface GuestPaymentRequest { id: string; kind: "deposit" | "balance" | "other"; amount_idr: number; status: string; due_at: string | null; destination: PaymentDestination | null; claim?: GuestClaim | null }
export interface GuestSession { id: string; status: string; start_at: string; end_at: string; time_zone: string }
export interface GuestQuote {
  id: string; version: number; amount_idr: number; deposit_idr: number; scope_summary: string; line_items: unknown[]; policy: string; valid_until: string;
  proposed_start_at: string | null; proposed_end_at: string | null; time_zone: string | null;
}
/** Whether the professional asked for a review, and what the guest sent. `submitted` is never public until the professional publishes it. */
export interface GuestReview { invited: boolean; submitted: { rating: number; status: "submitted" | "published" | "hidden"; consent_to_publish: boolean } | null }
/** A request to be credited ("tattoo by ...") on the professional's Passport. Allowing is a separate, one-time yes. */
export interface GuestCreditRequest { id: string; caption: string; allowed: boolean }
export interface GuestBooking {
  project_id: string; title: string; kind: "fixed" | "quote"; status: string; total_idr: number | null; deposit_due_idr: number; service_slug: string | null;
  sessions: GuestSession[]; hold_expires_at: string | null; open_quote: GuestQuote | null; payment_requests: GuestPaymentRequest[];
  review?: GuestReview; credit_requests?: GuestCreditRequest[];
}
export interface PublicReview { name: string | null; rating: number; body: string | null; published_at: string | null }
export interface PublicReviews { count: number; average: number | null; reviews: PublicReview[] }
export interface GuestPortal { client_name: string | null; projects: GuestBooking[] }
export interface Attribution { consent: true; utm: Record<string, string>; referrer: string | null }

async function call<T>(body: Record<string, unknown>, signal?: AbortSignal): Promise<T> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 20_000);
  const onAbort = () => controller.abort();
  signal?.addEventListener("abort", onAbort);
  try {
    const response = await fetch(`${URL_BASE}/functions/v1/booking-public`, {
      method: "POST",
      signal: controller.signal,
      headers: { "Content-Type": "application/json", apikey: PUBLISHABLE_KEY },
      body: JSON.stringify(body),
    });
    const payload = await response.json().catch(() => null) as (T & { error?: string; code?: string }) | null;
    if (!response.ok || !payload) {
      throw new BookingApiError(payload?.error || "Something went wrong. Please try again.", payload?.code || (response.status === 404 ? "not_found" : "server_error"), response.status);
    }
    return payload;
  } catch (error) {
    if (error instanceof BookingApiError) throw error;
    if (signal?.aborted) throw error;
    throw new BookingApiError("We couldn't reach the booking service. Check your connection and try again.", "network", 0);
  } finally {
    clearTimeout(timeout);
    signal?.removeEventListener("abort", onAbort);
  }
}

const cleanHandle = (handle: string) => handle.replace(/^@/, "").toLowerCase();

// Services change rarely and are read by every Passport view: one shared, short-lived copy per professional (and one request in flight).
const SERVICES_TTL_MS = 30_000;
const servicesCache = new Map<string, { at: number; promise: Promise<{ owner: PublicOwner; services: PublicService[] }> }>();

export function fetchServices(handle: string, options: { fresh?: boolean } = {}): Promise<{ owner: PublicOwner; services: PublicService[] }> {
  const key = cleanHandle(handle);
  const hit = servicesCache.get(key);
  if (hit && !options.fresh && Date.now() - hit.at < SERVICES_TTL_MS) return hit.promise;
  const promise = call<{ owner: PublicOwner; services: PublicService[] }>({ action: "services", handle: key });
  servicesCache.set(key, { at: Date.now(), promise });
  promise.catch(() => { if (servicesCache.get(key)?.promise === promise) servicesCache.delete(key); });   // a failure is never cached
  return promise;
}

/** Warms the shared copy (hover/focus prefetch): errors are swallowed, the page asks again when it really needs it. */
export function prefetchServices(handle: string): void {
  void fetchServices(handle).catch(() => undefined);
}

export async function fetchSlots(handle: string, slug: string, from: string, to: string, signal?: AbortSignal): Promise<PublicSlot[]> {
  const r = await call<{ slots: PublicSlot[] }>({ action: "slots", handle: cleanHandle(handle), slug, from, to }, signal);
  return Array.isArray(r.slots) ? r.slots : [];
}

export const startVerification = (handle: string, email: string, name: string) =>
  call<{ challenge_id: string; expires_in_seconds: number }>({ action: "start_verification", handle: cleanHandle(handle), email, name });

export const verifyCode = (handle: string, challengeId: string, code: string) =>
  call<{ token: string; expires_at: string }>({ action: "verify", handle: cleanHandle(handle), challenge_id: challengeId, code });

const wire = (a: Attribution | undefined) => (a ? { consent: true, utm: a.utm, referrer: a.referrer } : undefined);

export async function bookFixed(handle: string, input: { token: string; slug: string; resourceId: string; startIso: string; idempotencyKey: string; note?: string; attribution?: Attribution }): Promise<GuestBooking> {
  const r = await call<{ booking: GuestBooking }>({ action: "book_fixed", handle: cleanHandle(handle), token: input.token, slug: input.slug, resource_id: input.resourceId, start_iso: input.startIso, policy_ack: true, idempotency_key: input.idempotencyKey, note: input.note, attribution: wire(input.attribution) });
  return r.booking;
}

export async function sendEnquiry(handle: string, input: { token: string; slug: string; answers: Record<string, string>; references: string[]; preferredDates: string[]; idempotencyKey: string; attribution?: Attribution }): Promise<GuestBooking> {
  const r = await call<{ booking: GuestBooking }>({ action: "enquiry", handle: cleanHandle(handle), token: input.token, slug: input.slug, answers: input.answers, references: input.references, preferred_dates: input.preferredDates, idempotency_key: input.idempotencyKey, attribution: wire(input.attribution) });
  return r.booking;
}

export async function chooseNewSlot(handle: string, input: { token: string; projectId: string; resourceId: string; startIso: string }): Promise<GuestBooking> {
  const r = await call<{ booking: GuestBooking }>({ action: "new_slot", handle: cleanHandle(handle), token: input.token, project_id: input.projectId, resource_id: input.resourceId, start_iso: input.startIso });
  return r.booking;
}

export async function acceptQuote(handle: string, input: { token: string; quoteId: string }): Promise<GuestBooking> {
  const r = await call<{ booking: GuestBooking }>({ action: "accept_quote", handle: cleanHandle(handle), token: input.token, quote_id: input.quoteId, policy_ack: true });
  return r.booking;
}

export interface ClaimInput { token: string; requestId: string; amountIdr: number; method: "qris" | "bank_transfer"; reference?: string; paidAtIso: string; proof?: { mime: string; data: string }; idempotencyKey: string }

/** "I have paid": evidence for the professional to check. It records no money; only their own review does. */
export async function submitClaim(handle: string, input: ClaimInput): Promise<GuestBooking> {
  const r = await call<{ booking: GuestBooking }>({ action: "submit_claim", handle: cleanHandle(handle), token: input.token, request_id: input.requestId, amount_idr: input.amountIdr, method: input.method, reference: input.reference || undefined, paid_at: input.paidAtIso, proof: input.proof, idempotency_key: input.idempotencyKey });
  return r.booking;
}

/** The client's review of finished work. It stays private until the professional publishes it, and never without the client's own tick. */
export async function submitReview(handle: string, input: { token: string; projectId: string; rating: number; body?: string; consentToPublish: boolean }): Promise<GuestBooking> {
  const r = await call<{ booking: GuestBooking }>({ action: "submit_review", handle: cleanHandle(handle), token: input.token, project_id: input.projectId, rating: input.rating, body: input.body || undefined, consent: input.consentToPublish });
  return r.booking;
}

/** An explicit yes or no to one credit request. */
export async function chooseCredit(handle: string, input: { token: string; draftId: string; allow: boolean }): Promise<GuestBooking> {
  const r = await call<{ booking: GuestBooking }>({ action: "credit_choice", handle: cleanHandle(handle), token: input.token, draft_id: input.draftId, allow: input.allow });
  return r.booking;
}

export async function fetchReviews(handle: string): Promise<PublicReviews> {
  const r = await call<{ reviews: PublicReviews }>({ action: "reviews", handle: cleanHandle(handle) });
  return r.reviews;
}

export async function fetchPortal(handle: string, token: string): Promise<{ owner: PublicOwner; portal: GuestPortal }> {
  return call<{ owner: PublicOwner; portal: GuestPortal }>({ action: "portal", handle: cleanHandle(handle), token });
}

export async function signOutGuest(handle: string, token: string): Promise<void> {
  await call<{ ok: true }>({ action: "sign_out", handle: cleanHandle(handle), token });
}

// ── attribution: only ever with the guest's own tick ───────────────────────────────────────────────────────────────────

const UTM_KEYS = ["utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_term"] as const;

function currentUtm(): Record<string, string> {
  const out: Record<string, string> = {};
  try {
    const params = new URLSearchParams(window.location.search);
    for (const key of UTM_KEYS) { const value = params.get(key)?.trim(); if (value) out[key] = value.slice(0, 80); }
  } catch { /* no window */ }
  return out;
}

function referrerOnAnotherSite(): string | null {
  try {
    if (!document.referrer) return null;
    const url = new URL(document.referrer);
    return url.host && url.host !== window.location.host ? `${url.protocol}//${url.host}/` : null;
  } catch { return null; }
}

/** Is there anything worth asking the guest to share? (No utm and no outside referrer: do not even show the tick.) */
export function hasAttributionToShare(): boolean {
  return Object.keys(currentUtm()).length > 0 || referrerOnAnotherSite() !== null;
}

/** The attribution to send, or undefined unless the guest ticked the box. */
export function collectAttribution(consent: boolean): Attribution | undefined {
  if (!consent || !hasAttributionToShare()) return undefined;
  return { consent: true, utm: currentUtm(), referrer: referrerOnAnotherSite() };
}
