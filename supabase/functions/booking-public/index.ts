// Public endpoint for service booking: a client with NO account looks at a professional's services, proves an email address, books a fixed-price
// service or sends an enquiry for a custom one, and comes back to their own bookings. verify_jwt = false (there is nothing to sign in to).
//
// This function holds no booking rule of its own. It (1) parses and bounds the request, (2) meters the caller by network address
// (fail-closed), (3) resolves the workspace from the public handle, (4) calls ONE database function through the service role and
// (5) maps the database's refusal to a sentence a guest can act on. The rules (slots, holds, limits, tokens) live in the database,
// where a lost race or a replayed request cannot get around them. A secret (the email code, the session token) is generated here
// from the platform's secure random source: the code only travels by email, only a hash of either is ever stored.
import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.57.2";
import { GuardError, corsFor, safeError } from "../_shared/guard.ts";
import { publicPerimeter } from "../_shared/publicPerimeter.ts";
import { MAX_PROOF_BYTES, checkBase64Image, proofPath } from "../_shared/bookingFiles.ts";
import {
  MAX_BODY_BYTES, MAX_CLAIM_BODY_BYTES, READ_ACTIONS,
  callerKey, generateGuestToken, generateVerificationCode,
  mapBookingDbError, mapVerificationRefusal, parseBookingRequest,
} from "../_shared/bookingPublic.ts";

const CODE_MINUTES = 10;
/** A signed link to the merchant's QRIS image lives this long; the raw storage path never reaches the browser. */
const QRIS_LINK_SECONDS = 600;
/** Private bucket for a client's redacted proof of payment. Written here (service role) after the file was checked and cleaned; read only through a signed link the professional asks for. */
const PROOF_BUCKET = "booking-payment-proofs";
const QRIS_BUCKET = "booking-payment-qris";

serve(async (req) => {
  const cors = corsFor(req);
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  const json = (body: unknown, status = 200, extra: Record<string, string> = {}) =>
    new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json", ...extra } });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  try {
    // Everything is small except a payment claim, which may carry one image.
    const declared = Number(req.headers.get("Content-Length") ?? "0");
    if (declared > MAX_CLAIM_BODY_BYTES) return json({ error: "Request too large" }, 413);
    const text = await req.text();
    if (text.length > MAX_CLAIM_BODY_BYTES) return json({ error: "Request too large" }, 413);
    let raw: unknown;
    try { raw = JSON.parse(text); } catch { return json({ error: "Invalid request" }, 400); }
    if (text.length > MAX_BODY_BYTES && (raw as { action?: unknown } | null)?.action !== "submit_claim") return json({ error: "Request too large" }, 413);
    const parsed = parseBookingRequest(raw);
    if (!parsed.ok) return json({ error: parsed.error, code: "invalid_request" }, 400);
    const r = parsed.request;

    // Metering first and fail-closed: reading is cheap, everything that writes is limited harder.
    await publicPerimeter(req, READ_ACTIONS.has(r.action) ? "booking-public:read" : "booking-public:write", READ_ACTIONS.has(r.action) ? 60 : 12);

    const url = Deno.env.get("SUPABASE_URL");
    const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!url || !key) throw new Error("Booking configuration unavailable");
    const admin = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });

    // The workspace is whoever owns this public handle. A handle that is not a person is "not found" for every action alike.
    const { data: owner } = await admin.from("public_profiles_safe").select("user_id, full_name, avatar_url, username").ilike("username", r.handle).maybeSingle();
    const ownerId: string | undefined = owner?.user_id ?? undefined;
    if (!ownerId) return json({ error: "This page isn't available.", code: "not_found" }, 404);
    const owned = { handle: owner?.username ?? r.handle, name: owner?.full_name ?? null, avatar_url: owner?.avatar_url ?? null };

    // deno-lint-ignore no-explicit-any
    const db = (name: string, args: Record<string, unknown>): PromiseLike<{ data: any; error: { message?: string } | null }> => admin.rpc(name, args);
    const refuse = (m: { status: number; code: string; error: string }) => json({ error: m.error, code: m.code }, m.status);
    const fail = (error: { message?: string } | null) => {
      const m = mapBookingDbError(error?.message);
      if (m.status === 500) console.error("[booking-public] database error");   // never the message: it may hold a name or an address
      return refuse(m);
    };

    // Counted per workspace per day with no person in it (see booking_funnel_counts); a failure here never changes the answer.
    const funnel = (event: string) => { void Promise.resolve(db("booking_count_funnel", { p_owner: ownerId, p_event: event })).catch(() => undefined); };

    switch (r.action) {
      case "services": {
        funnel("services_viewed");
        const { data, error } = await db("booking_public_services", { p_owner: ownerId });
        if (error) return fail(error);
        return json({ owner: owned, services: data ?? [] }, 200, { "Cache-Control": "public, max-age=20, stale-while-revalidate=60" });
      }
      case "slots": {
        funnel("slots_viewed");
        const { data, error } = await db("booking_public_slots", { p_owner: ownerId, p_slug: r.slug, p_from: r.from, p_to: r.to });
        if (error) return fail(error);
        return json({ slots: data ?? [] });
      }
      case "start_verification": {
        funnel("verification_started");
        const code = generateVerificationCode();
        const { data, error } = await db("booking_guest_start_challenge", { p_owner: ownerId, p_email: r.email, p_name: r.name, p_code: code, p_ip_key: await callerKey(req.headers.get("x-forwarded-for")) });
        if (error) return fail(error);
        if (!data?.ok) return refuse(mapVerificationRefusal(data?.reason));
        // The code travels only by email. A failed send is reported honestly instead of leaving the guest waiting for a message that will not come.
        const sent = await fetch(`${url}/functions/v1/send-transactional-email`, {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}`, apikey: key },
          body: JSON.stringify({ templateName: "booking-verification", recipientEmail: r.email, idempotencyKey: `booking-otp-${data.challenge_id}`, templateData: { code, hostName: owner.full_name ?? undefined, minutes: CODE_MINUTES } }),
        }).catch(() => null);
        if (!sent?.ok) { console.error("[booking-public] verification email not sent:", sent?.status); return json({ error: "We couldn't send the code. Please try again in a few minutes.", code: "email_failed" }, 502); }
        return json({ challenge_id: data.challenge_id, expires_in_seconds: data.expires_in_seconds });
      }
      case "verify": {
        const token = generateGuestToken();
        const { data, error } = await db("booking_guest_verify", { p_owner: ownerId, p_challenge: r.challengeId, p_code: r.code, p_token: token, p_ttl_minutes: 1440 });
        if (error) return fail(error);
        if (!data?.ok) return refuse({ ...mapVerificationRefusal(data?.reason) });
        return json({ token, expires_at: data.expires_at });
      }
      case "book_fixed": {
        const { data, error } = await db("booking_guest_create_fixed", { p_token: r.token, p_owner: ownerId, p_slug: r.slug, p_resource: r.resourceId, p_start: r.startIso, p_policy_ack: r.policyAck, p_idem: r.idempotencyKey, p_note: r.note });
        if (error) return fail(error);
        await recordAttribution(db, r.token, ownerId, data?.project_id, r.attribution);
        return json({ booking: await withQrisLinks(admin, data) });
      }
      case "enquiry": {
        const { data, error } = await db("booking_guest_create_enquiry", { p_token: r.token, p_owner: ownerId, p_slug: r.slug, p_answers: r.answers, p_references: r.references, p_preferred_dates: r.preferredDates, p_idem: r.idempotencyKey });
        if (error) return fail(error);
        await recordAttribution(db, r.token, ownerId, data?.project_id, r.attribution);
        return json({ booking: data });
      }
      case "new_slot": {
        const { data, error } = await db("booking_guest_new_slot", { p_token: r.token, p_owner: ownerId, p_project: r.projectId, p_resource: r.resourceId, p_start: r.startIso });
        if (error) return fail(error);
        return json({ booking: await withQrisLinks(admin, data) });
      }
      case "accept_quote": {
        const { data, error } = await db("booking_guest_accept_quote", { p_token: r.token, p_owner: ownerId, p_quote: r.quoteId, p_policy_ack: r.policyAck });
        if (error) return fail(error);
        return json({ booking: await withQrisLinks(admin, data) });
      }
      case "submit_claim": {
        // 1. which project is this payment for (and is it really this guest's)? Nothing is stored before this answers.
        const target = await db("booking_guest_claim_target", { p_token: r.token, p_owner: ownerId, p_request: r.requestId });
        if (target.error) return fail(target.error);
        const projectId = target.data as string;
        // 2. the file: looked at byte by byte, rebuilt without its metadata, stored privately under this project's own folder.
        let storedPath: string | null = null;
        if (r.proof) {
          const checked = checkBase64Image(r.proof.data, r.proof.mime, MAX_PROOF_BYTES);
          if (!checked.ok) return json({ error: checked.error, code: checked.code === "too_large" ? "file_too_large" : "file_refused" }, checked.code === "too_large" ? 413 : 400);
          const path = proofPath(ownerId, projectId, checked.file.ext);
          const { error: uploadError } = await admin.storage.from(PROOF_BUCKET).upload(path, checked.file.bytes, { contentType: checked.file.mime, upsert: false, cacheControl: "0" });
          if (uploadError) { console.error("[booking-public] proof upload failed"); return json({ error: "We couldn't save your screenshot. Please try again.", code: "server_error" }, 500); }
          storedPath = path;
        }
        // 3. the claim itself: evidence for the professional to check. It never records money.
        const { data, error } = await db("booking_guest_submit_claim", { p_token: r.token, p_owner: ownerId, p_request: r.requestId, p_amount: r.amountIdr, p_method: r.method, p_reference: r.reference, p_paid_at: r.paidAtIso, p_proof_path: storedPath, p_idem: r.idempotencyKey });
        if (error || data?.ok === false) {
          if (storedPath) await admin.storage.from(PROOF_BUCKET).remove([storedPath]).catch(() => undefined);   // a refused claim leaves no file behind
          return error ? fail(error) : refuse(mapVerificationRefusal(data?.reason));
        }
        if (storedPath) {
          // a retry of an earlier submission keeps the earlier file: remove the duplicate this attempt stored
          const { data: kept } = await admin.from("booking_payment_claims").select("proof_storage_path").eq("request_id", r.requestId).eq("idempotency_key", r.idempotencyKey).maybeSingle();
          if (kept && kept.proof_storage_path !== storedPath) await admin.storage.from(PROOF_BUCKET).remove([storedPath]).catch(() => undefined);
        }
        try {
          await admin.from("notifications").insert({ user_id: ownerId, type: "new_booking", title: "A client says they paid", message: "Check your account, then confirm or reject the payment.", link: "/manage/bookings", action_url: "/manage/bookings", action_text: "Review payment", category: "general" });
        } catch { /* optional */ }
        return json({ booking: await withQrisLinks(admin, data) });
      }
      case "reviews": {
        const { data, error } = await db("booking_public_reviews", { p_owner: ownerId });
        if (error) return fail(error);
        return json({ reviews: data ?? { count: 0, average: null, reviews: [] } }, 200, { "Cache-Control": "public, max-age=60, stale-while-revalidate=120" });
      }
      case "submit_review": {
        const { data, error } = await db("booking_guest_submit_review", { p_token: r.token, p_owner: ownerId, p_project: r.projectId, p_rating: r.rating, p_body: r.body, p_consent: r.consent });
        if (error) return fail(error);
        if (data?.ok === false) return refuse(mapVerificationRefusal(data?.reason));
        return json({ booking: await withQrisLinks(admin, data) });
      }
      case "credit_choice": {
        const { data, error } = await db("booking_guest_credit_choice", { p_token: r.token, p_owner: ownerId, p_draft: r.draftId, p_allow: r.allow });
        if (error) return fail(error);
        return json({ booking: await withQrisLinks(admin, data) });
      }
      case "portal": {
        const { data, error } = await db("booking_guest_portal", { p_token: r.token, p_owner: ownerId });
        if (error) return fail(error);
        const projects = Array.isArray(data?.projects) ? await Promise.all(data.projects.map((p: unknown) => withQrisLinks(admin, p))) : [];
        return json({ owner: owned, portal: { ...data, projects } });
      }
      case "sign_out": {
        const { error } = await db("booking_guest_revoke_self", { p_owner: ownerId, p_token: r.token });
        if (error) return fail(error);
        return json({ ok: true });
      }
    }
  } catch (e) {
    if (e instanceof GuardError) return e.response(req);
    return safeError(e, req);
  }
});

/** Best effort and consent-gated: a failure here never fails the booking. */
async function recordAttribution(db: (n: string, a: Record<string, unknown>) => PromiseLike<{ error: unknown }>, token: string, ownerId: string, projectId: unknown, attribution: Attribution | null) {
  if (!attribution || typeof projectId !== "string") return;
  try { await db("booking_guest_record_attribution", { p_token: token, p_owner: ownerId, p_project: projectId, p_consent: true, p_utm: attribution.utm, p_referrer_host: attribution.referrerHost }); } catch { /* optional */ }
}

/** Replaces the private storage path of a QRIS image with a short-lived signed link (or nothing). The raw path never leaves the server. */
// deno-lint-ignore no-explicit-any
async function withQrisLinks(admin: any, summary: any) {
  if (!summary || !Array.isArray(summary.payment_requests)) return summary;
  const requests = await Promise.all(summary.payment_requests.map(async (request: any) => {
    const destination = request?.destination;
    if (!destination) return request;
    const { qris_storage_path: path, ...rest } = destination;
    let qris_url: string | null = null;
    if (typeof path === "string" && path) {
      try { const { data } = await admin.storage.from(QRIS_BUCKET).createSignedUrl(path, QRIS_LINK_SECONDS); qris_url = data?.signedUrl ?? null; } catch { qris_url = null; }
    }
    return { ...request, destination: { ...rest, qris_url } };
  }));
  return { ...summary, payment_requests: requests };
}
