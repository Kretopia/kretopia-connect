import { describe, expect, it } from "vitest";
import {
  READ_ACTIONS, callerKey, cleanDate, cleanInstant, cleanReferenceLink, generateGuestToken, generateVerificationCode, mapBookingDbError, mapVerificationRefusal,
  normaliseHandle, parseBookingRequest, sha256Hex,
} from "../../../supabase/functions/_shared/bookingPublic";

const TOKEN = "bkg_" + "A".repeat(43);
const UUID = "0b1f2a3c-4d5e-4f60-8a7b-9c0d1e2f3a4b";
const bad = (body: unknown) => expect(parseBookingRequest(body).ok).toBe(false);

describe("handles and dates", () => {
  it("normalises handles and rejects what cannot be a username", () => {
    expect(normaliseHandle(" @Noe_1 ")).toBe("noe_1");
    for (const h of ["ab", "a b", "x".repeat(31), "no-e", "", 5, null]) expect(normaliseHandle(h)).toBeNull();
  });
  it("accepts only real calendar dates", () => {
    expect(cleanDate("2026-12-14")).toBe("2026-12-14");
    expect(cleanDate("2026-02-30")).toBeNull();
    expect(cleanDate("14/12/2026")).toBeNull();
  });
  it("accepts only instants with an explicit zone, normalised to UTC", () => {
    expect(cleanInstant("2026-12-14T10:00:00+08:00")).toBe("2026-12-14T02:00:00.000Z");
    expect(cleanInstant("2026-12-14T10:00:00")).toBeNull();
    expect(cleanInstant("tomorrow Z")).toBeNull();
  });
  it("accepts https reference links without credentials", () => {
    expect(cleanReferenceLink("https://example.com/a.jpg")).toBeTruthy();
    expect(cleanReferenceLink("http://example.com")).toBeNull();
    expect(cleanReferenceLink("https://user:pw@example.com")).toBeNull();
    expect(cleanReferenceLink("javascript:alert(1)")).toBeNull();
  });
});

describe("request parsing", () => {
  it("parses a service read and a bounded slot range", () => {
    expect(parseBookingRequest({ action: "services", handle: "@Noe" })).toEqual({ ok: true, request: { action: "services", handle: "noe" } });
    expect(parseBookingRequest({ action: "slots", handle: "noe", slug: "small-tattoo", from: "2026-12-14", to: "2026-12-27" }).ok).toBe(true);
    bad({ action: "slots", handle: "noe", slug: "small-tattoo", from: "2026-12-14", to: "2027-03-01" });
    bad({ action: "slots", handle: "noe", slug: "small-tattoo", from: "2026-12-20", to: "2026-12-14" });
    bad({ action: "slots", handle: "noe", slug: "Bad Slug", from: "2026-12-14", to: "2026-12-15" });
  });
  it("rejects bodies that are not objects, unknown actions and bad handles", () => {
    bad(null); bad([]); bad("x"); bad({ action: "drop_tables", handle: "noe" }); bad({ action: "services", handle: "x" });
  });
  it("needs a valid email, a name and a 6-digit code", () => {
    bad({ action: "start_verification", handle: "noe", email: "nope", name: "Ana" });
    bad({ action: "start_verification", handle: "noe", email: "ana@example.com", name: "  " });
    expect(parseBookingRequest({ action: "start_verification", handle: "noe", email: "ana@example.com", name: "Ana" }).ok).toBe(true);
    bad({ action: "verify", handle: "noe", challenge_id: UUID, code: "12345" });
    bad({ action: "verify", handle: "noe", challenge_id: "nope", code: "123456" });
    expect(parseBookingRequest({ action: "verify", handle: "noe", challenge_id: UUID, code: "123456" }).ok).toBe(true);
  });
  const fixed = { action: "book_fixed", handle: "noe", token: TOKEN, slug: "small-tattoo", resource_id: UUID, start_iso: "2026-12-14T10:00:00+08:00", policy_ack: true, idempotency_key: "bk-abcdefgh1234" };
  it("books only with a token, an accepted policy and an idempotency key", () => {
    expect(parseBookingRequest(fixed).ok).toBe(true);
    bad({ ...fixed, token: "bkg_short" }); bad({ ...fixed, policy_ack: false }); bad({ ...fixed, policy_ack: "true" });
    bad({ ...fixed, idempotency_key: "x" }); bad({ ...fixed, start_iso: "2026-12-14T10:00:00" });
  });
  it("keeps only known tracking keys, and only when consent is true", () => {
    const withUtm = (attribution: unknown) => parseBookingRequest({ ...fixed, attribution });
    const ok = withUtm({ consent: true, utm: { utm_source: "ig", evil: "x" }, referrer: "https://instagram.com/p/abc?secret=1" });
    expect(ok.ok && (ok.request as { attribution: unknown }).attribution).toEqual({ consent: true, utm: { utm_source: "ig" }, referrerHost: "instagram.com" });
    const no = withUtm({ consent: false, utm: { utm_source: "ig" } });
    expect(no.ok && (no.request as { attribution: unknown }).attribution).toBeNull();
  });
  const enquiry = { action: "enquiry", handle: "noe", token: TOKEN, slug: "custom-piece", idempotency_key: "bk-abcdefgh1234", answers: { idea: "A fern" } };
  it("bounds enquiry links and dates", () => {
    expect(parseBookingRequest({ ...enquiry, references: ["https://example.com/1"], preferred_dates: ["2026-12-20"] }).ok).toBe(true);
    bad({ ...enquiry, references: Array(6).fill("https://example.com/1") });
    bad({ ...enquiry, references: ["http://example.com"] });
    bad({ ...enquiry, preferred_dates: ["2026-13-01"] });
    bad({ ...enquiry, preferred_dates: Array(6).fill("2026-12-20") });
  });
  it("needs an accepted policy to accept a quote", () => {
    const body = { action: "accept_quote", handle: "noe", token: TOKEN, quote_id: UUID, policy_ack: true };
    expect(parseBookingRequest(body).ok).toBe(true);
    bad({ ...body, policy_ack: false });
  });
});

describe("secrets and keys", () => {
  it("draws six digits without bias and discards the top of the range", () => {
    expect(generateVerificationCode((a) => { a[0] = 123; return a; })).toBe("000123");
    const draws = [0xffffffff, 4_000_000_001];
    let i = 0;
    expect(generateVerificationCode((a) => { a[0] = draws[Math.min(i++, 1)]; if (i > 1) a[0] = 42; return a; })).toBe("000042");
  });
  it("makes 47-character URL-safe tokens", () => {
    const t = generateGuestToken();
    expect(t).toMatch(/^bkg_[A-Za-z0-9_-]{43}$/);
    expect(generateGuestToken()).not.toBe(t);
  });
  it("hashes deterministically and never stores a raw address", async () => {
    expect(await sha256Hex("abc")).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
    const k = await callerKey("203.0.113.9, 10.0.0.1");
    expect(k).toMatch(/^[0-9a-f]{64}$/);
    expect(k).toBe(await callerKey("203.0.113.9"));
    expect(k).not.toContain("203");
  });
});

describe("what the database said", () => {
  it("turns refusals into words a guest can act on", () => {
    expect(mapBookingDbError("booking: slot_taken").status).toBe(409);
    expect(mapBookingDbError('conflicting key value violates exclusion constraint "booking_no_double_booking"').code).toBe("slot_taken");
    expect(mapBookingDbError("booking: token_invalid")).toMatchObject({ status: 401, code: "session_expired" });
  });
  it("hides everything it does not know behind one generic error", () => {
    const m = mapBookingDbError('relation "booking_clients" does not exist, secret detail');
    expect(m).toEqual({ status: 500, code: "server_error", error: "Something went wrong. Please try again." });
    expect(mapBookingDbError(undefined).status).toBe(500);
  });
  it("maps the verification refusals, the unknown one as generic", () => {
    expect(mapVerificationRefusal("rate_limited").status).toBe(429);
    expect(mapVerificationRefusal("code_invalid").code).toBe("code_invalid");
    expect(mapVerificationRefusal("weird").status).toBe(500);
  });
});

describe("a client's 'I have paid'", () => {
  const REQ = "c2000000-0000-0000-0000-000000000001";
  const base = { action: "submit_claim", handle: "nara", token: TOKEN, request_id: REQ, amount_idr: 500000, method: "qris", reference: "RRN-12345", paid_at: "2026-12-10T03:00:00Z", idempotency_key: "claim-0001-aaaa" };
  const parse = (over: Record<string, unknown>) => parseBookingRequest({ ...base, ...over });

  it("parses a complete claim", () => {
    const p = parse({});
    expect(p).toMatchObject({ ok: true, request: { action: "submit_claim", requestId: REQ, amountIdr: 500000, method: "qris", reference: "RRN-12345", paidAtIso: "2026-12-10T03:00:00.000Z", proof: null } });
  });
  it("needs a reference or a screenshot, so a bare claim is not evidence", () => {
    expect(parse({ reference: undefined })).toMatchObject({ ok: false });
    expect(parse({ reference: "" })).toMatchObject({ ok: false });
    expect(parse({ reference: undefined, proof: { mime: "image/png", data: "A".repeat(64) } })).toMatchObject({ ok: true });
  });
  it("refuses a bad amount, method, time, key or token", () => {
    for (const over of [{ amount_idr: 0 }, { amount_idr: 12.5 }, { amount_idr: "500000" }, { amount_idr: 1e12 }, { method: "cash" }, { method: undefined }, { paid_at: "2026-12-10T03:00:00" }, { paid_at: "yesterday" },
      { idempotency_key: "short" }, { token: "nope" }, { request_id: "not-a-uuid" }]) {
      expect(parse(over)).toMatchObject({ ok: false });
    }
  });
  it("refuses a payment reference that is not a transaction id (no markup, no short ids)", () => {
    for (const bad of ["abc", "<b>RRN-1234</b>", "RRN-1234;drop", "x".repeat(65)]) expect(parse({ reference: bad })).toMatchObject({ ok: false });
  });
  it("carries a file only in the proof field, and only as plain base64 text of bounded size", () => {
    expect(parse({ proof: { mime: "image/png", data: "A".repeat(64) } })).toMatchObject({ ok: true, request: { proof: { mime: "image/png" } } });
    expect(parse({ proof: { mime: 5, data: "A".repeat(64) } })).toMatchObject({ ok: false });
    expect(parse({ proof: { mime: "image/png", data: "A" } })).toMatchObject({ ok: false });
    expect(parse({ proof: { mime: "image/png", data: "A".repeat(6_000_001) } })).toMatchObject({ ok: false });
  });
  it("is a change to data, so it is limited like one", () => { expect(READ_ACTIONS.has("submit_claim")).toBe(false); });
  it("the payment refusals read plainly and reveal nothing", () => {
    expect(mapBookingDbError("booking: claim_already_pending")).toMatchObject({ status: 409, code: "claim_pending" });
    expect(mapBookingDbError("booking: request_not_open").code).toBe("request_closed");
    expect(mapBookingDbError("booking: duplicate_reference").status).toBe(409);
    expect(mapBookingDbError("booking: request not found").status).toBe(404);
    expect(mapBookingDbError("booking: bad proof file").status).toBe(400);
  });
});

describe("a client's review and credit answer", () => {
  const P = "c3000000-0000-0000-0000-000000000001";
  const review = (over: Record<string, unknown>) => parseBookingRequest({ action: "submit_review", handle: "nara", token: TOKEN, project_id: P, rating: 5, body: "Lovely.", consent: true, ...over });

  it("parses a review with a whole-number rating from 1 to 5", () => {
    expect(review({})).toMatchObject({ ok: true, request: { action: "submit_review", projectId: P, rating: 5, body: "Lovely.", consent: true } });
    for (const rating of [0, 6, 4.5, "5", null, undefined]) expect(review({ rating })).toMatchObject({ ok: false });
  });
  it("treats consent to publish as off unless it is exactly true", () => {
    for (const consent of [undefined, "true", 1, null]) expect(review({ consent })).toMatchObject({ ok: true, request: { consent: false } });
  });
  it("needs a session and a booking, and bounds the text", () => {
    expect(review({ token: undefined })).toMatchObject({ ok: false });
    expect(review({ project_id: "nope" })).toMatchObject({ ok: false });
    expect(review({ body: "x".repeat(4001) })).toMatchObject({ ok: false });
    expect(review({ body: 5 })).toMatchObject({ ok: false });
    expect(review({ body: undefined })).toMatchObject({ ok: true, request: { body: null } });
  });
  it("answers a credit request with an explicit yes or no", () => {
    const D = "c4000000-0000-0000-0000-000000000001";
    const choice = (over: Record<string, unknown>) => parseBookingRequest({ action: "credit_choice", handle: "nara", token: TOKEN, draft_id: D, allow: true, ...over });
    expect(choice({})).toMatchObject({ ok: true, request: { action: "credit_choice", draftId: D, allow: true } });
    expect(choice({ allow: false })).toMatchObject({ ok: true, request: { allow: false } });
    for (const allow of ["true", 1, undefined, null]) expect(choice({ allow })).toMatchObject({ ok: false });
    expect(choice({ token: undefined })).toMatchObject({ ok: false });
  });
  it("only reading the public reviews is metered as a read", () => {
    expect(parseBookingRequest({ action: "reviews", handle: "nara" })).toMatchObject({ ok: true, request: { action: "reviews" } });
    expect(READ_ACTIONS.has("reviews")).toBe(true);
    expect(READ_ACTIONS.has("submit_review")).toBe(false);
    expect(READ_ACTIONS.has("credit_choice")).toBe(false);
  });
  it("the refusals read plainly", () => {
    expect(mapBookingDbError("booking: a review needs an invitation")).toMatchObject({ status: 409, code: "review_not_open" });
    expect(mapBookingDbError("booking: review_exists")).toMatchObject({ status: 409, code: "review_exists" });
    expect(mapBookingDbError("booking: credit_not_open").code).toBe("credit_closed");
    expect(mapBookingDbError("booking: plan_limit_projects")).toMatchObject({ status: 409, code: "service_not_bookable" });
    expect(mapBookingDbError("booking: plan_limit_projects").error).not.toMatch(/plan|limit|free|trial/i);
  });
});
