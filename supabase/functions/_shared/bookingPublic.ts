// Input rules and answers for the PUBLIC booking endpoint (a client with no account). Pure and dependency-free so a test can run
// them without Deno: the edge function parses with these, calls the database with exactly what they return, and maps its refusals back to
// words a guest can act on. Nothing here talks to a network or a table.
import { cleanFreeText, cleanRecipientEmail, singleLine } from "./outboundText.ts";

export const MAX_SLOT_RANGE_DAYS = 31;
const HANDLE_RE = /^[a-z0-9_]{3,30}$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const SLUG_RE = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TOKEN_RE = /^bkg_[A-Za-z0-9_-]{43}$/;
const IDEM_RE = /^[A-Za-z0-9_-]{8,120}$/;
const UTM_KEYS = ["utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_term"] as const;

export const MAX_BODY_BYTES = 32_000;
/** Only a payment claim may carry a file (a base64 image of up to 4 MiB); every other action keeps the small cap. */
export const MAX_CLAIM_BODY_BYTES = 6_000_000;

export type BookingRequest =
  | { action: "services"; handle: string }
  | { action: "slots"; handle: string; slug: string; from: string; to: string }
  | { action: "start_verification"; handle: string; email: string; name: string }
  | { action: "verify"; handle: string; challengeId: string; code: string }
  | { action: "book_fixed"; handle: string; token: string; slug: string; resourceId: string; startIso: string; policyAck: boolean; idempotencyKey: string; note: string | null; attribution: Attribution | null }
  | { action: "enquiry"; handle: string; token: string; slug: string; answers: Record<string, string>; references: string[]; preferredDates: string[]; idempotencyKey: string; attribution: Attribution | null }
  | { action: "new_slot"; handle: string; token: string; projectId: string; resourceId: string; startIso: string }
  | { action: "accept_quote"; handle: string; token: string; quoteId: string; policyAck: boolean }
  | { action: "submit_claim"; handle: string; token: string; requestId: string; amountIdr: number; method: "qris" | "bank_transfer"; reference: string | null; paidAtIso: string; idempotencyKey: string; proof: { mime: string; data: string } | null }
  | { action: "submit_review"; handle: string; token: string; projectId: string; rating: number; body: string | null; consent: boolean }
  | { action: "credit_choice"; handle: string; token: string; draftId: string; allow: boolean }
  | { action: "reviews"; handle: string }
  | { action: "portal"; handle: string; token: string }
  | { action: "sign_out"; handle: string; token: string };

export interface Attribution { consent: true; utm: Record<string, string>; referrerHost: string | null }

export type Parsed = { ok: true; request: BookingRequest } | { ok: false; error: string };

/** Actions that only read public data. Everything else changes something and is limited harder. */
export const READ_ACTIONS: ReadonlySet<string> = new Set(["services", "slots", "reviews"]);

const fail = (error: string): Parsed => ({ ok: false, error });

/** `@Handle`, ` handle `, `HANDLE` -> `handle`; null when it cannot be a username (3-30 of a-z, 0-9, _). */
export function normaliseHandle(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const handle = raw.trim().replace(/^@/, "").toLowerCase();
  return HANDLE_RE.test(handle) ? handle : null;
}

/** A real calendar date `YYYY-MM-DD`, or null (`2026-02-30` is not a date). */
export function cleanDate(raw: unknown): string | null {
  if (typeof raw !== "string" || !DATE_RE.test(raw)) return null;
  const d = new Date(`${raw}T00:00:00Z`);
  return Number.isFinite(d.getTime()) && d.toISOString().slice(0, 10) === raw ? raw : null;
}

/** An instant with an explicit zone (`Z` or an offset), normalised to UTC ISO; null for a bare local time, which would be ambiguous. */
export function cleanInstant(raw: unknown): string | null {
  if (typeof raw !== "string" || raw.length > 40 || !/(Z|[+-]\d{2}:?\d{2})$/i.test(raw.trim())) return null;
  const d = new Date(raw.trim());
  return Number.isFinite(d.getTime()) ? d.toISOString() : null;
}

/** An https link a client may attach as a reference for a custom piece: no credentials in it, a sensible length. */
export function cleanReferenceLink(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  try {
    const url = new URL(raw.trim());
    if (url.protocol !== "https:" || url.username || url.password) return null;
    const text = url.toString();
    return text.length <= 500 ? text : null;
  } catch {
    return null;
  }
}

/** Only the host of a referring page (never its path or query), lower-case; null when it is not an http(s) address. */
export function referrerHostOf(raw: unknown): string | null {
  if (typeof raw !== "string" || raw.length === 0 || raw.length > 2000) return null;
  try {
    const url = new URL(raw);
    if (url.protocol !== "https:" && url.protocol !== "http:") return null;
    const host = url.hostname.toLowerCase();
    return host.length > 0 && host.length <= 120 ? host : null;
  } catch {
    return null;
  }
}

/** The answers to a service's questions: a small flat object of short plain texts. */
function parseAnswers(raw: unknown): Record<string, string> | null {
  if (raw === undefined) return {};
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const entries = Object.entries(raw as Record<string, unknown>);
  if (entries.length > 12) return null;
  const answers: Record<string, string> = {};
  let total = 0;
  for (const [key, value] of entries) {
    if (!/^[a-z][a-z0-9_]{0,39}$/.test(key) || typeof value !== "string") return null;
    const text = cleanFreeText(value, 1000);
    if (text === null) continue;
    total += text.length;
    if (total > 4000) return null;
    answers[key] = text;
  }
  return answers;
}

/** Attribution exists only with the guest's consent, keeps five well-known keys of short values and a referring HOST. */
function parseAttribution(raw: unknown): Attribution | null {
  if (!raw || typeof raw !== "object") return null;
  const a = raw as Record<string, unknown>;
  if (a.consent !== true) return null;
  const utm: Record<string, string> = {};
  const source = a.utm && typeof a.utm === "object" ? (a.utm as Record<string, unknown>) : {};
  for (const key of UTM_KEYS) {
    const value = source[key];
    if (typeof value === "string" && value.trim()) utm[key] = singleLine(value, 80);
  }
  return { consent: true, utm, referrerHost: referrerHostOf(a.referrer) };
}

export function parseBookingRequest(body: unknown): Parsed {
  if (!body || typeof body !== "object" || Array.isArray(body)) return fail("Invalid request");
  const b = body as Record<string, unknown>;
  const handle = normaliseHandle(b.handle);
  if (!handle) return fail("Invalid request");
  const token = typeof b.token === "string" && TOKEN_RE.test(b.token) ? b.token : null;
  const slug = typeof b.slug === "string" && b.slug.length >= 2 && b.slug.length <= 60 && SLUG_RE.test(b.slug) ? b.slug : null;
  const idem = typeof b.idempotency_key === "string" && IDEM_RE.test(b.idempotency_key) ? b.idempotency_key : null;

  switch (b.action) {
    case "services":
      return { ok: true, request: { action: "services", handle } };
    case "slots": {
      const from = cleanDate(b.from), to = cleanDate(b.to);
      if (!slug || !from || !to) return fail("Invalid request");
      const days = (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000;
      if (days < 0 || days > MAX_SLOT_RANGE_DAYS) return fail("Invalid date range");
      return { ok: true, request: { action: "slots", handle, slug, from, to } };
    }
    case "start_verification": {
      const email = cleanRecipientEmail(b.email);
      const name = cleanFreeText(b.name, 120);
      if (!email) return fail("Enter a valid email address");
      if (!name) return fail("Enter your name");
      return { ok: true, request: { action: "start_verification", handle, email, name: singleLine(name, 120) } };
    }
    case "verify": {
      if (typeof b.challenge_id !== "string" || !UUID_RE.test(b.challenge_id)) return fail("Invalid request");
      if (typeof b.code !== "string" || !/^\d{6}$/.test(b.code.trim())) return fail("Enter the 6-digit code");
      return { ok: true, request: { action: "verify", handle, challengeId: b.challenge_id.toLowerCase(), code: b.code.trim() } };
    }
    case "book_fixed": {
      const resourceId = typeof b.resource_id === "string" && UUID_RE.test(b.resource_id) ? b.resource_id.toLowerCase() : null;
      const startIso = cleanInstant(b.start_iso);
      if (!token || !slug || !resourceId || !startIso || !idem) return fail("Invalid request");
      if (b.policy_ack !== true) return fail("Accept the cancellation terms to continue");
      return { ok: true, request: { action: "book_fixed", handle, token, slug, resourceId, startIso, policyAck: true, idempotencyKey: idem, note: cleanFreeText(b.note, 500), attribution: parseAttribution(b.attribution) } };
    }
    case "enquiry": {
      if (!token || !slug || !idem) return fail("Invalid request");
      const answers = parseAnswers(b.answers);
      if (!answers) return fail("Check your answers and try again");
      const refsRaw = b.references === undefined ? [] : b.references;
      if (!Array.isArray(refsRaw) || refsRaw.length > 5) return fail("Add at most 5 reference links");
      const references: string[] = [];
      for (const r of refsRaw) { const clean = cleanReferenceLink(r); if (!clean) return fail("Reference links must start with https://"); references.push(clean); }
      const datesRaw = b.preferred_dates === undefined ? [] : b.preferred_dates;
      if (!Array.isArray(datesRaw) || datesRaw.length > 5) return fail("Choose at most 5 preferred dates");
      const preferredDates: string[] = [];
      for (const d of datesRaw) { const clean = cleanDate(d); if (!clean) return fail("A preferred date is not valid"); preferredDates.push(clean); }
      return { ok: true, request: { action: "enquiry", handle, token, slug, answers, references, preferredDates, idempotencyKey: idem, attribution: parseAttribution(b.attribution) } };
    }
    case "new_slot": {
      const projectId = typeof b.project_id === "string" && UUID_RE.test(b.project_id) ? b.project_id.toLowerCase() : null;
      const resourceId = typeof b.resource_id === "string" && UUID_RE.test(b.resource_id) ? b.resource_id.toLowerCase() : null;
      const startIso = cleanInstant(b.start_iso);
      if (!token || !projectId || !resourceId || !startIso) return fail("Invalid request");
      return { ok: true, request: { action: "new_slot", handle, token, projectId, resourceId, startIso } };
    }
    case "accept_quote": {
      const quoteId = typeof b.quote_id === "string" && UUID_RE.test(b.quote_id) ? b.quote_id.toLowerCase() : null;
      if (!token || !quoteId) return fail("Invalid request");
      if (b.policy_ack !== true) return fail("Accept the quote and its terms to continue");
      return { ok: true, request: { action: "accept_quote", handle, token, quoteId, policyAck: true } };
    }
    case "submit_claim": {
      const requestId = typeof b.request_id === "string" && UUID_RE.test(b.request_id) ? b.request_id.toLowerCase() : null;
      const paidAtIso = cleanInstant(b.paid_at);
      if (!token || !requestId || !idem) return fail("Invalid request");
      if (typeof b.amount_idr !== "number" || !Number.isInteger(b.amount_idr) || b.amount_idr < 1 || b.amount_idr > 100_000_000_000) return fail("Enter the amount you paid");
      if (b.method !== "qris" && b.method !== "bank_transfer") return fail("Choose how you paid");
      if (!paidAtIso) return fail("Enter when you paid");
      let reference: string | null = null;
      if (b.reference !== undefined && b.reference !== null && b.reference !== "") {
        if (typeof b.reference !== "string") return fail("Check the payment reference");
        const ref = b.reference.trim();
        if (!/^[A-Za-z0-9][A-Za-z0-9 ._/-]{3,63}$/.test(ref)) return fail("The payment reference should be 4 to 64 letters and numbers");
        reference = ref;
      }
      let proof: { mime: string; data: string } | null = null;
      if (b.proof !== undefined && b.proof !== null) {
        const pr = b.proof as Record<string, unknown>;
        if (typeof pr !== "object" || typeof pr.mime !== "string" || pr.mime.length > 30 || typeof pr.data !== "string" || pr.data.length < 8 || pr.data.length > MAX_CLAIM_BODY_BYTES) return fail("Check the file you attached");
        proof = { mime: pr.mime, data: pr.data };
      }
      if (!reference && !proof) return fail("Add the payment reference or a screenshot of your payment");
      return { ok: true, request: { action: "submit_claim", handle, token, requestId, amountIdr: b.amount_idr, method: b.method, reference, paidAtIso, idempotencyKey: idem, proof } };
    }
    case "submit_review": {
      const projectId = typeof b.project_id === "string" && UUID_RE.test(b.project_id) ? b.project_id.toLowerCase() : null;
      if (!token || !projectId) return fail("Invalid request");
      if (typeof b.rating !== "number" || !Number.isInteger(b.rating) || b.rating < 1 || b.rating > 5) return fail("Choose a rating from 1 to 5");
      if (b.body !== undefined && b.body !== null && typeof b.body !== "string") return fail("Check your review");
      if (typeof b.body === "string" && b.body.length > 4000) return fail("Your review is too long");
      const reviewBody = typeof b.body === "string" ? cleanFreeText(b.body, 2000) : null;
      return { ok: true, request: { action: "submit_review", handle, token, projectId, rating: b.rating, body: reviewBody, consent: b.consent === true } };
    }
    case "credit_choice": {
      const draftId = typeof b.draft_id === "string" && UUID_RE.test(b.draft_id) ? b.draft_id.toLowerCase() : null;
      if (!token || !draftId || typeof b.allow !== "boolean") return fail("Invalid request");
      return { ok: true, request: { action: "credit_choice", handle, token, draftId, allow: b.allow } };
    }
    case "reviews":
      return { ok: true, request: { action: "reviews", handle } };
    case "portal":
      return token ? { ok: true, request: { action: "portal", handle, token } } : fail("Invalid request");
    case "sign_out":
      return token ? { ok: true, request: { action: "sign_out", handle, token } } : fail("Invalid request");
    default:
      return fail("Invalid request");
  }
}

// ── secrets: always from the platform's secure random source ───────────────────────────────────────────────────────────

/** A six-digit code without modulo bias (values from the top of the range that would skew the draw are discarded). */
export function generateVerificationCode(fill: (a: Uint32Array) => Uint32Array = (a) => { globalThis.crypto.getRandomValues(a as never); return a; }): string {
  const limit = Math.floor(0x1_0000_0000 / 1_000_000) * 1_000_000;
  for (;;) {
    const n = fill(new Uint32Array(1))[0];
    if (n < limit) return String(n % 1_000_000).padStart(6, "0");
  }
}

/** 32 random bytes as URL-safe text, prefixed so a leaked value is recognisable: `bkg_...` (47 characters). */
export function generateGuestToken(fill: (a: Uint8Array) => Uint8Array = (a) => { globalThis.crypto.getRandomValues(a as never); return a; }): string {
  const bytes = fill(new Uint8Array(32));
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return "bkg_" + btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export async function sha256Hex(text: string): Promise<string> {
  const digest = await globalThis.crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

/** A caller identity for the limiter: the first forwarded address, hashed, so no address is stored or sent on. */
export async function callerKey(forwardedFor: string | null): Promise<string> {
  const first = forwardedFor?.split(",")[0]?.trim();
  return sha256Hex(first && first.length <= 64 ? first : "unknown");
}

// ── what the database said, in words a guest can act on ───────────────────────────────────────────────────────────────

export interface Mapped { status: number; code: string; error: string }

const DB_REASONS: Record<string, Mapped> = {
  slot_taken: { status: 409, code: "slot_taken", error: "That time was just taken. Please choose another." },
  slot_not_offered: { status: 409, code: "slot_not_offered", error: "That time is no longer available. Please choose another." },
  slot_outside_availability: { status: 409, code: "slot_not_offered", error: "That time is no longer available. Please choose another." },
  slot_in_the_past: { status: 409, code: "slot_not_offered", error: "That time has passed. Please choose another." },
  policy_not_accepted: { status: 400, code: "policy_not_accepted", error: "Accept the cancellation terms to continue." },
  token_invalid: { status: 401, code: "session_expired", error: "Your session has ended. Please verify your email again." },
  too_many_holds: { status: 429, code: "too_many_holds", error: "You already have times on hold. Finish or let one expire first." },
  too_many_open_bookings: { status: 429, code: "too_many_open_bookings", error: "You have several open requests already. Please wait for a reply before sending another." },
  service_needs_quote: { status: 400, code: "service_needs_quote", error: "This service is quoted first. Send an enquiry instead." },
  service_is_fixed_price: { status: 400, code: "service_is_fixed_price", error: "This service can be booked directly." },
  service_not_bookable: { status: 409, code: "service_not_bookable", error: "This service can't be booked online right now." },
  no_payment_destination: { status: 409, code: "service_not_bookable", error: "This service can't be booked online right now." },
  project_not_open: { status: 409, code: "project_not_open", error: "This booking can no longer be changed here." },
  session_already_active: { status: 409, code: "session_already_active", error: "This booking already has a time on hold." },
  quote_expired: { status: 409, code: "quote_expired", error: "This quote has expired. Ask for a new one." },
  quote_not_open: { status: 409, code: "quote_not_open", error: "This quote is no longer open." },
  "idempotency key in use": { status: 409, code: "conflict", error: "That request was already used. Please start again." },
  "service not found": { status: 404, code: "not_found", error: "This service isn't available." },
  "project not found": { status: 404, code: "not_found", error: "We couldn't find that booking." },
  "quote not found": { status: 404, code: "not_found", error: "We couldn't find that quote." },
  "request not found": { status: 404, code: "not_found", error: "We couldn't find that payment." },
  "a review needs an invitation": { status: 409, code: "review_not_open", error: "Reviews open once your professional invites you to write one." },
  review_not_allowed_yet: { status: 409, code: "review_not_open", error: "You can review once the work is finished." },
  "only work that really happened can be reviewed": { status: 409, code: "review_not_open", error: "You can review once the work is finished." },
  review_exists: { status: 409, code: "review_exists", error: "You already sent a review for this booking." },
  "bad review": { status: 400, code: "invalid_request", error: "Check your rating and review." },
  "credit draft not found": { status: 404, code: "not_found", error: "We couldn't find that credit request." },
  credit_not_open: { status: 409, code: "credit_closed", error: "This credit request has already been answered." },
  plan_limit_projects: { status: 409, code: "service_not_bookable", error: "This service can't be booked online right now." },
  plan_limit_services: { status: 409, code: "service_not_bookable", error: "This service can't be booked online right now." },
  claim_already_pending: { status: 409, code: "claim_pending", error: "You already told us you paid. It is waiting to be checked." },
  request_not_open: { status: 409, code: "request_closed", error: "This payment is no longer open." },
  duplicate_reference: { status: 409, code: "duplicate_reference", error: "That payment reference has already been used." },
  "bad payment method": { status: 400, code: "invalid_request", error: "Choose how you paid." },
  "bad amount": { status: 400, code: "invalid_request", error: "Check the amount you paid." },
  "bad payment time": { status: 400, code: "invalid_request", error: "Check the date and time you paid." },
  "bad reference": { status: 400, code: "invalid_request", error: "Check the payment reference." },
  "bad proof file": { status: 400, code: "invalid_request", error: "Check the file you attached." },
};

/** Maps `booking: <reason>` (a database exception) to a guest message; anything unknown is a generic 500 and logs nothing personal. */
export function mapBookingDbError(message: unknown): Mapped {
  const text = typeof message === "string" ? message : "";
  const match = /booking:\s*([a-z_ ]+)/i.exec(text);
  const reason = match?.[1]?.trim().toLowerCase();
  if (reason && DB_REASONS[reason]) return DB_REASONS[reason];
  if (/booking_no_double_booking|exclusion/i.test(text)) return DB_REASONS.slot_taken;
  return { status: 500, code: "server_error", error: "Something went wrong. Please try again." };
}

/** The refusals the database RETURNS (so its counters survive) for the verification steps. */
export function mapVerificationRefusal(reason: unknown): Mapped {
  switch (reason) {
    case "bad_email": return { status: 400, code: "bad_email", error: "Enter a valid email address." };
    case "bad_name": return { status: 400, code: "bad_name", error: "Enter your name." };
    case "not_found": return { status: 404, code: "not_found", error: "This service isn't available." };
    case "rate_limited": return { status: 429, code: "rate_limited", error: "Too many attempts. Please try again in a while." };
    case "code_invalid": return { status: 400, code: "code_invalid", error: "That code isn't right." };
    case "challenge_expired": return { status: 410, code: "code_expired", error: "That code has expired. Request a new one." };
    case "too_many_attempts": return { status: 429, code: "too_many_attempts", error: "Too many wrong codes. Request a new one." };
    default: return { status: 500, code: "server_error", error: "Something went wrong. Please try again." };
  }
}
