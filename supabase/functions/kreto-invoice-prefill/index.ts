// Kreto fills an invoice from a scan, a photo or pasted text.
//
// Read-only: it returns proposed fields with a confidence for each and writes nothing to the person's invoices, never marks
// anything paid, never touches payout or bank details and never sends. The document is untrusted data (see
// _shared/invoicePrefill.ts); every field the model returns is validated here before it leaves, and amounts are recomputed.
// Project and milestone prefills never come here: they are built in the person's own session from their own records.
import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
import { GEMINI_FLASH } from "../_shared/aiModels.ts";
import { corsFor, safeError, readJson } from "../_shared/guard.ts";
import { requireAiCaller } from "../_shared/aiPerimeter.ts";
import { commitAiCredit, gateAiCall, releaseAiCredit } from "../_shared/aiRateLimit.ts";
import { measuredModelFetch } from "../_shared/measuredModelFetch.ts";
import {
  PREFILL_TOOL,
  buildPrefillMessages,
  parsePrefillRequest,
  toolArguments,
  validatePrefill,
  type PrefillRequest,
} from "../_shared/invoicePrefill.ts";

// Sized for the input (every line of an invoice), so it is its own budget rather than a fixed small tier.
const MAX_OUTPUT_TOKENS = 1500;
const GATEWAY = "https://ai.gateway.lovable.dev/v1/chat/completions";

serve(async (req) => {
  const corsHeaders = corsFor(req);
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  const reply = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

  let reserved: { admin: ReturnType<typeof createClient>; userId: string } | null = null;
  try {
    // 1. Who is asking: validated against the account backend, metered on this deployment.
    const user = await requireAiCaller(req, "kreto-invoice-prefill");

    // 2. What they sent: exactly one source, nothing else. (The guard's size cap keeps a huge body from being read.)
    const body = await readJson<unknown>(req, { safeParse: (v: unknown) => ({ success: true as const, data: v }) }, 8_500_000);
    const checked = parsePrefillRequest(body);
    if (checked.ok === false) return reply({ error: checked.error }, 400);
    const request: PrefillRequest = checked.request;

    const apiKey = Deno.env.get("LOVABLE_API_KEY");
    const url = Deno.env.get("SUPABASE_URL");
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!apiKey || !url || !serviceKey) throw new Error("Invoice prefill is not configured");
    const admin = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });

    // 3. Quota and cost cap: reserved before any model spend, released if the call fails.
    const gate = await gateAiCall(admin, user.id, "invoice_prefill", 1);
    if (!gate.allowed) return gate.response;
    reserved = { admin, userId: user.id };

    // 4. The model call: a forced tool call, so free text in the reply is ignored. The provider receipt is recorded by measuredModelFetch.
    const upstream = await measuredModelFetch(admin, user.id, "invoice_prefill", GATEWAY, {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: GEMINI_FLASH,
        messages: buildPrefillMessages(request),
        tools: [PREFILL_TOOL],
        tool_choice: { type: "function", function: { name: PREFILL_TOOL.function.name } },
        max_tokens: MAX_OUTPUT_TOKENS,
        temperature: 0,
      }),
    });
    if (!upstream.ok) {
      await releaseAiCredit(admin, user.id, "invoice_prefill", 1);
      reserved = null;
      if (upstream.status === 429) return reply({ error: "Busy right now, try again shortly." }, 429);
      return reply({ error: "I couldn't read that document. Nothing was changed." }, 502);
    }

    // 5. Every field validated; a reply that tries to act (a status, a payment, a payout detail) is refused whole.
    const validated = validatePrefill(toolArguments(await upstream.json()), { source: request.source });
    if (validated.ok === false) {
      await commitAiCredit(admin, user.id, "invoice_prefill", 1);
      reserved = null;
      console.warn("kreto-invoice-prefill refused a reply:", validated.errors.slice(0, 5).join(","));
      return reply({ error: "I couldn't find invoice details I could trust in that. Nothing was changed.", reasons: validated.errors.slice(0, 5) }, 422);
    }

    await commitAiCredit(admin, user.id, "invoice_prefill", 1);
    reserved = null;
    return reply({ prefill: validated.prefill });
  } catch (error) {
    if (reserved) await releaseAiCredit(reserved.admin, reserved.userId, "invoice_prefill", 1);
    console.error("kreto-invoice-prefill error:", error instanceof Error ? error.message : "unknown");
    return safeError(error, req);
  }
});
