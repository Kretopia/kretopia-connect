// The professional's own booking endpoint (signed in; verify_jwt may stay on). Three things the database cannot do alone:
//   * set_payment_destination — store the merchant's QRIS image (checked and rebuilt like every private file) and write a NEW destination
//     version through the service-role function, after re-authenticating the caller and telling them by email (changing where clients send
//     money is the most valuable change to an account, so the real owner always hears about it);
//   * qris_preview            — a short signed link to the image clients are shown;
//   * proof_link              — a short signed link to ONE client's proof file, only for a claim in the caller's own workspace.
// Everything else the professional does (quotes, requests, reviews, sessions) goes straight to the database functions as the signed-in user.
//
// Deployment note: like the migrations and booking-public, this belongs on the backend that holds the booking tables (production's legacy
// backend today), so it is a review file there: deployed by pasting.

import { createClient } from "https://esm.sh/@supabase/supabase-js@2.57.2";
import { corsFor, GuardError, rateLimit, requireUser, safeError } from "../_shared/guard.ts";
import { MAX_QRIS_BYTES, checkBase64Image, pathBelongsToOwner, qrisPath } from "../_shared/bookingFiles.ts";
import { MAX_STUDIO_BODY_BYTES, parseStudioRequest } from "../_shared/bookingStudio.ts";

const QRIS_BUCKET = "booking-payment-qris";
const PROOF_BUCKET = "booking-payment-proofs";
const LINK_SECONDS = 300;

Deno.serve(async (req) => {
  const cors = corsFor(req);
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json", "Cache-Control": "no-store" } });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  try {
    const declared = Number(req.headers.get("Content-Length") ?? "0");
    if (declared > MAX_STUDIO_BODY_BYTES) return json({ error: "Request too large" }, 413);
    const text = await req.text();
    if (text.length > MAX_STUDIO_BODY_BYTES) return json({ error: "Request too large" }, 413);
    let raw: unknown;
    try { raw = JSON.parse(text); } catch { return json({ error: "Invalid request" }, 400); }
    const parsed = parseStudioRequest(raw);
    if ("error" in parsed) return json({ error: parsed.error, code: "invalid_request" }, 400);
    const r = parsed.request;

    const url = Deno.env.get("SUPABASE_URL"), key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!url || !key) return json({ error: "Something went wrong. Please try again.", code: "server_error" }, 500);
    const admin = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
    // The caller is whoever the auth server says they are, checked against this very backend. Never a body field.
    const user = await requireUser(req, admin);
    const ownerId = user.id as string;
    await rateLimit(admin, ownerId, `booking-studio:${r.action}`, r.action === "set_payment_destination" ? 6 : 30);

    switch (r.action) {
      case "qris_preview": {
        const { data: dest } = await admin.from("booking_payment_destinations").select("qris_storage_path").eq("owner_id", ownerId).is("superseded_at", null).maybeSingle();
        const path = dest?.qris_storage_path as string | null | undefined;
        if (!path || !pathBelongsToOwner(path, ownerId)) return json({ url: null });
        const { data } = await admin.storage.from(QRIS_BUCKET).createSignedUrl(path, LINK_SECONDS);
        return json({ url: data?.signedUrl ?? null });
      }

      case "proof_link": {
        const { data: claim } = await admin.from("booking_payment_claims").select("owner_id, project_id, proof_storage_path").eq("id", r.claimId).maybeSingle();
        // The same answer for "no such claim", "someone else's claim" and "no file", so a stranger learns nothing about other workspaces.
        const path = claim?.owner_id === ownerId ? (claim.proof_storage_path as string | null) : null;
        if (!path || !pathBelongsToOwner(path, ownerId)) return json({ error: "There is no file for this payment.", code: "not_found" }, 404);
        const { data, error } = await admin.storage.from(PROOF_BUCKET).createSignedUrl(path, LINK_SECONDS);
        if (error || !data?.signedUrl) return json({ error: "We couldn't open the file. Please try again.", code: "server_error" }, 500);
        await admin.rpc("booking_log", { p_owner: ownerId, p_project: claim!.project_id, p_session: null, p_actor: "owner", p_event: "proof_opened", p_meta: {} }).then(() => undefined, () => undefined);
        return json({ url: data.signedUrl, expires_in_seconds: LINK_SECONDS });
      }

      case "set_payment_destination": {
        // The image (if any) is judged first, before anything is stored or changed.
        let newQris: { path: string; bytes: Uint8Array; mime: string } | null = null;
        if (r.qris) {
          const checked = checkBase64Image(r.qris.data, r.qris.mime, MAX_QRIS_BYTES);
          if (!checked.ok) return json({ error: checked.error, code: checked.code === "too_large" ? "file_too_large" : "file_refused" }, checked.code === "too_large" ? 413 : 400);
          newQris = { path: qrisPath(ownerId, checked.file.ext), bytes: checked.file.bytes, mime: checked.file.mime };
        }
        let qrisStoragePath: string | null = null;
        if (newQris) {
          const { error: uploadError } = await admin.storage.from(QRIS_BUCKET).upload(newQris.path, newQris.bytes, { contentType: newQris.mime, upsert: false, cacheControl: "0" });
          if (uploadError) { console.error("[booking-studio] qris upload failed"); return json({ error: "We couldn't save the image. Please try again.", code: "server_error" }, 500); }
          qrisStoragePath = newQris.path;
        } else if (r.keepQris) {
          const { data: current } = await admin.from("booking_payment_destinations").select("qris_storage_path").eq("owner_id", ownerId).is("superseded_at", null).maybeSingle();
          qrisStoragePath = (current?.qris_storage_path as string | null) ?? null;
          if (!qrisStoragePath && !r.bankName) return json({ error: "There is no QRIS image to keep. Upload one or add your bank details.", code: "invalid_request" }, 400);
        }

        // Tell the owner first. A failure to send is logged, never silent, and does not block (the new version only affects NEW requests).
        let notified = false;
        try {
          const { data: account } = await admin.auth.admin.getUserById(ownerId);
          const email = account?.user?.email;
          if (email) {
            const res = await fetch(`${url}/functions/v1/send-transactional-email`, {
              method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}`, apikey: key },
              body: JSON.stringify({ templateName: "booking-destination-changed", recipientEmail: email, idempotencyKey: `booking-dest-${ownerId}-${Date.now()}`,
                templateData: { when: new Date().toLocaleString("en-GB", { timeZone: "Asia/Makassar", dateStyle: "medium", timeStyle: "short" }) + " (Bali time)", merchantName: r.merchantName, hasQris: Boolean(qrisStoragePath), hasBank: Boolean(r.bankName) } }),
            });
            notified = res.ok;
          }
        } catch { notified = false; }
        if (!notified) console.error("[booking-studio] destination-change notice was not sent");

        const { data: id, error } = await admin.rpc("booking_set_payment_destination", { p_owner: ownerId, p_merchant: r.merchantName, p_qris_path: qrisStoragePath, p_bank: r.bankName, p_account_name: r.accountName, p_account_number: r.accountNumber });
        if (error) {
          if (newQris) await admin.storage.from(QRIS_BUCKET).remove([newQris.path]).catch(() => undefined);   // a refused change leaves no file behind
          console.error("[booking-studio] destination refused:", String(error.message ?? "").slice(0, 120));
          return json({ error: "We couldn't save these payment details. Check them and try again.", code: "invalid_request" }, 400);
        }
        try { await admin.from("notifications").insert({ user_id: ownerId, type: "new_booking", title: "Payment details updated", message: "The payment details clients are shown for bookings were changed.", link: "/manage/bookings", action_url: "/manage/bookings", action_text: "Review", category: "general" }); } catch { /* optional */ }
        return json({ destination_id: id, notified });
      }
    }
  } catch (e) {
    if (e instanceof GuardError) return e.response(req);
    return safeError(e, req);
  }
});
