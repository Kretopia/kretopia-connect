// Founding Circle pilot: the ONE command that can send the two emails to existing accounts. Read docs/product/FOUNDING_CIRCLE_EMAILS.md.
//
// Server to server only: the caller must hold the project's service-role key. Nothing in the app, no cron job and no other function calls this.
// Default mode is a dry run (masked preview, nothing written). A real send needs, together: the FC_EMAIL_SEND_ENABLED secret set to "true", an open
// database window (fc_email_switch), the exact confirmation phrase, and the exact number of people the database would send. See _shared/fcEmailCampaign.ts.
import { createClient } from "npm:@supabase/supabase-js@2";
import { identifyCaller } from "../_shared/identifyCaller.ts";
import { parseCampaignRequest, runCampaign, type SendOneInput, type SendOneResult } from "../_shared/fcEmailCampaign.ts";

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });

Deno.serve(async (req) => {
  if (req.method !== "POST") return json(405, { error: "POST only" });
  const url = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !serviceKey) return json(500, { error: "Server configuration error" });

  const admin = createClient(url, serviceKey);
  const caller = await identifyCaller(req, { serviceRoleKey: serviceKey, admin });
  if (caller.kind !== "service") return json(403, { error: "service role only" });

  const body = await req.json().catch(() => null);
  const parsed = parseCampaignRequest(body);
  if (parsed.ok === false) return json(400, { error: "bad_request", detail: parsed.error });

  const sendOne = async (i: SendOneInput): Promise<SendOneResult> => {
    try {
      const res = await fetch(`${url}/functions/v1/send-transactional-email`, {
        method: "POST",
        headers: { Authorization: `Bearer ${serviceKey}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          templateName: i.template, recipientEmail: i.email, recipientUserId: i.userId,
          idempotencyKey: i.idempotencyKey, templateData: { name: i.firstName },
        }),
      });
      const out = await res.json().catch(() => ({}));
      if (res.ok && out?.success === true && out?.queued === true) return { queued: true };
      if (res.ok && out?.reason === "email_suppressed") return { queued: false, suppressed: true };
      return { queued: false, error: `send-transactional-email answered ${res.status}${out?.error ? `: ${String(out.error).slice(0, 120)}` : ""}` };
    } catch (e) {
      return { queued: false, error: e instanceof Error ? e.message.slice(0, 120) : "network error" };
    }
  };

  const result = await runCampaign(
    {
      sendEnabled: Deno.env.get("FC_EMAIL_SEND_ENABLED") === "true",
      rpc: async (fn, args) => {
        const { data, error } = await admin.rpc(fn, args);
        return { data, error: error ? { message: error.message } : null };
      },
      sendOne,
    },
    parsed.req,
  );
  // Never log addresses or names: counts only.
  console.log("[fc-email-campaign]", parsed.req.mode, parsed.req.template, result.status);
  return json(result.status, result.body);
});
