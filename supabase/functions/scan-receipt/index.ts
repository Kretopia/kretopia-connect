// Kreto reads a receipt photo for the expense form.
//
// Read-only: it returns proposed fields with a confidence for each and writes nothing. The photo is untrusted data and
// goes to an outside model provider only after the person confirmed in the app (the request must say so, see
// _shared/receiptScan.ts); the function never fetches a link, never stores the image, and a field it cannot read comes back
// as null rather than a guessed amount or currency. Metered like every other model call: reserved before, a provider receipt after.
import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
import { GEMINI_FLASH } from "../_shared/aiModels.ts";
import { corsFor, safeError, readJson } from "../_shared/guard.ts";
import { requireAiCaller } from "../_shared/aiPerimeter.ts";
import { commitAiCredit, gateAiCall, releaseAiCredit } from "../_shared/aiRateLimit.ts";
import { measuredModelFetch } from "../_shared/measuredModelFetch.ts";
import { RECEIPT_TOOL, buildReceiptMessages, parseReceiptRequest, receiptToolArguments, validateReceipt } from "../_shared/receiptScan.ts";

const MAX_OUTPUT_TOKENS = 1200;
const GATEWAY = "https://ai.gateway.lovable.dev/v1/chat/completions";

serve(async (req) => {
  const corsHeaders = corsFor(req);
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  const reply = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

  let reserved: { admin: ReturnType<typeof createClient>; userId: string } | null = null;
  try {
    // 1. Who is asking: validated against the account backend, metered on this deployment.
    const user = await requireAiCaller(req, "scan-receipt");

    // 2. What they sent: one image and the confirmation marker, nothing else.
    const body = await readJson<unknown>(req, { safeParse: (v: unknown) => ({ success: true as const, data: v }) }, 8_500_000);
    const checked = parseReceiptRequest(body);
    if (checked.ok === false) return reply({ error: checked.error, ...(checked.code ? { code: checked.code } : {}) }, 400);

    const apiKey = Deno.env.get("LOVABLE_API_KEY");
    const url = Deno.env.get("SUPABASE_URL");
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!apiKey || !url || !serviceKey) throw new Error("Receipt scanning is not configured");
    const admin = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });

    // 3. Quota and cost cap: reserved before any model spend, released if the call fails.
    const gate = await gateAiCall(admin, user.id, "receipt_scan", 1);
    if (!gate.allowed) return gate.response;
    reserved = { admin, userId: user.id };

    // 4. The model call: a forced tool call, so free text in the reply is ignored. The provider receipt is recorded by measuredModelFetch.
    const upstream = await measuredModelFetch(admin, user.id, "receipt_scan", GATEWAY, {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: GEMINI_FLASH,
        messages: buildReceiptMessages(checked.image_base64),
        tools: [RECEIPT_TOOL],
        tool_choice: { type: "function", function: { name: RECEIPT_TOOL.function.name } },
        max_tokens: MAX_OUTPUT_TOKENS,
        temperature: 0,
      }),
    });
    if (!upstream.ok) {
      await releaseAiCredit(admin, user.id, "receipt_scan", 1);
      reserved = null;
      if (upstream.status === 429) return reply({ error: "Busy right now, try again shortly." }, 429);
      return reply({ error: "I couldn't read that receipt. Nothing was changed." }, 502);
    }

    // 5. Every field validated; a reply that tries to act is refused whole.
    const validated = validateReceipt(receiptToolArguments(await upstream.json()));
    await commitAiCredit(admin, user.id, "receipt_scan", 1);
    reserved = null;
    if (validated.ok === false) {
      console.warn("scan-receipt refused a reply:", validated.errors.slice(0, 5).join(","));
      return reply({ error: "I couldn't find receipt details I could trust in that. Nothing was changed.", reasons: validated.errors.slice(0, 5) }, 422);
    }
    return reply(validated.receipt);
  } catch (error) {
    if (reserved) await releaseAiCredit(reserved.admin, reserved.userId, "receipt_scan", 1);
    console.error("scan-receipt error:", error instanceof Error ? error.message : "unknown");
    return safeError(error, req);
  }
});
