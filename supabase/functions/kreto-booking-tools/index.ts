// Kreto's two booking tools, run as the signed-in professional (their own session, never the service role): a summary of what needs attention and a
// DRAFT reply to one client. Both only read the person's own workspace through the same owner functions the Studio uses, so ownership is decided by
// the database. Nothing is sent, confirmed or changed here. The tools that confirm a payment or change where clients pay are LOCKED in
// _shared/kretoToolPolicy.ts and this function refuses them by name (they are not served at all).
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.57.2";
import { corsFor } from "../_shared/guard.ts";
import { SERVED_TOOLS, draftClientReply, isUuid, summariseAttention } from "../_shared/kretoBookingTools.ts";

Deno.serve(async (req) => {
  const cors = corsFor(req);
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);
  try {
    const authHeader = req.headers.get("Authorization") ?? "";
    if (!authHeader.startsWith("Bearer ")) return json({ error: "Unauthorized" }, 401);
    const url = Deno.env.get("SUPABASE_URL"), anon = Deno.env.get("SUPABASE_ANON_KEY");
    if (!url || !anon) throw new Error("Configuration unavailable");
    const user = createClient(url, anon, { global: { headers: { Authorization: authHeader } }, auth: { persistSession: false, autoRefreshToken: false } });
    const { data: { user: me } } = await user.auth.getUser();
    if (!me) return json({ error: "Invalid session" }, 401);

    const body = await req.json().catch(() => ({})) as Record<string, unknown>;
    const tool = String(body._tool ?? body.tool ?? "");
    // A tool this endpoint does not serve (a locked one included) is refused by name before anything is read.
    if (!SERVED_TOOLS.has(tool)) return json({ ok: false, error: "This tool is not available here", code: "locked" }, 403);

    if (tool === "booking_attention_summary") {
      const { data, error } = await user.rpc("booking_owner_inbox", { p_owner: me.id });
      if (error) return json({ ok: false, error: "We couldn't read your bookings just now.", code: "unavailable" }, 200);
      return json({ ok: true, ...summariseAttention(data) });
    }

    // booking_draft_client_reply
    if (!isUuid(body.project_id)) return json({ ok: false, error: "Tell me which booking the reply is for.", code: "invalid_request" }, 400);
    const { data, error } = await user.rpc("booking_owner_project", { p_owner: me.id, p_project: body.project_id });
    if (error) return json({ ok: false, error: "I couldn't find that booking in your workspace.", code: "not_found" }, 200);
    const draft = draftClientReply(data, body.intent);
    if (!draft.ok) return json({ ok: false, code: draft.reason, error: REFUSALS[draft.reason] }, 200);
    return json(draft);
  } catch (_e) {
    console.error("[kreto-booking-tools] failed");   // never the message: it may hold a name
    return json({ ok: false, error: "Something went wrong. Please try again." }, 500);
  }
});

const REFUSALS: Record<string, string> = {
  no_open_quote: "That booking has no open quote to follow up on.",
  no_open_payment: "That booking has no payment waiting to be paid.",
  no_session: "That booking has no upcoming session to move.",
  bad_intent: "Choose quote follow-up, payment reminder or reschedule.",
  not_found: "I couldn't find that booking in your workspace.",
};
