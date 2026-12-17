// krepay-ai-insights
// Summarizes the caller's own KrePay activity in plain language and
// suggests one next action. Read-only: aggregates the user's own
// invoices/expenses/wallet server-side (scoped to auth.uid(), same rows
// MoneyBrief/WeeklyMoneyInsights already compute client-side), sends only
// that aggregate — never raw line items, card data, or other users' data —
// to the LLM. Never initiates, approves, or alters any financial record;
// purely explanatory/suggestive text for the client to render.
//
// Body: { consent: "per_use" } — the person asked, in the app, to have their own totals explained and confirmed that they go to an
// outside model provider (P13). Without that marker nothing is read and nothing is sent. Totals are per currency, never added across.

import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.4";
import { GEMINI_FLASH } from "../_shared/aiModels.ts";
import { checkAiFeatureRateLimit } from "../_shared/aiRateLimit.ts";

import { corsFor } from '../_shared/guard.ts';
import { EXTERNAL_READ_CONSENT } from "../_shared/externalReadConsent.ts";
import { currencyLines, totalsByCurrency } from "../_shared/moneyDraft.ts";
const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const SUPABASE_ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY")!;
const LOVABLE_API_KEY = Deno.env.get("LOVABLE_API_KEY");

serve(async (req) => {
  const corsHeaders = corsFor(req);
  // Declared inside the handler on purpose: corsHeaders belongs to this request, a module-level helper cannot see it.
  function json(d: unknown, s = 200) {
    return new Response(JSON.stringify(d), { status: s, headers: { ...corsHeaders, "Content-Type": "application/json" } });
  }
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  try {
    if (!LOVABLE_API_KEY) return json({ error: "AI not configured" }, 500);
    const auth = req.headers.get("authorization");
    if (!auth?.startsWith("Bearer ")) return json({ error: "unauthorized" }, 401);

    const userClient = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      global: { headers: { Authorization: auth } },
    });
    const token = auth.replace("Bearer ", "");
    const { data: claimsData, error: cErr } = await (userClient.auth as any).getClaims(token);
    if (cErr || !claimsData?.claims) return json({ error: "unauthorized" }, 401);
    const userId = claimsData.claims.sub as string;

    const admin = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);

    const body = await req.json().catch(() => ({}));
    if (body?.consent !== EXTERNAL_READ_CONSENT) {
      return json({ error: "Nothing was sent. The app asks before your totals are explained, update the page and try again.", code: "CONSENT_REQUIRED" }, 400);
    }

    const rateLimit = await checkAiFeatureRateLimit(admin, userId, "krepay-ai-insights");
    if (!rateLimit.allowed) return rateLimit.response;

    const now = new Date();
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1).toISOString();

    const [sentRes, recvRes, expRes] = await Promise.all([
      admin.from("invoices")
        .select("id,invoice_number,brand_name,total_amount,amount,currency,status,paid_at,due_date,created_at")
        .eq("issued_by", userId),
      admin.from("invoices")
        .select("total_amount,amount,currency,status,due_date")
        .eq("issued_to", userId),
      admin.from("expenses")
        .select("amount,currency,category,date")
        .eq("user_id", userId)
        .gte("date", monthStart),
    ]);

    // A failed read is a failure, never "no activity" (unknown is not zero).
    if (sentRes.error || recvRes.error || expRes.error) {
      console.error("krepay-ai-insights read failed");
      return json({ error: "Couldn't read your totals right now. Nothing was sent." }, 500);
    }
    const sent = sentRes.data || [];
    const recv = recvRes.data || [];
    const expenses = expRes.data || [];

    // Per currency, never added across: a row with no readable currency or amount is counted, not summed (P13).
    type Row = Record<string, unknown>;
    const amountOf = (i: Row) => i.total_amount ?? i.amount;
    const asMoney = (i: Row) => ({ amount: amountOf(i), currency: i.currency });
    const monthStartDate = new Date(monthStart);
    const open = (i: Row) => i.status !== "paid" && i.status !== "cancelled";
    const earned = totalsByCurrency(
      (sent as Row[]).filter((i) => i.status === "paid" && i.paid_at && new Date(String(i.paid_at)) >= monthStartDate).map(asMoney),
    );
    const overdueSent = (sent as Row[]).filter((i) => open(i) && i.due_date && new Date(String(i.due_date)) < now);
    const overdue = totalsByCurrency(overdueSent.map(asMoney));
    const owed = totalsByCurrency((recv as Row[]).filter(open).map(asMoney));
    const spent = totalsByCurrency((expenses as Row[]).map((e) => ({ amount: e.amount, currency: e.currency })));

    // Nothing to say yet — a brand-new account with no activity at all.
    if (sent.length === 0 && recv.length === 0 && expenses.length === 0) {
      return json({
        summary: "No payment activity yet — once you send an invoice or get paid, this'll summarize how things are going.",
        anomaly: null,
        nextAction: null,
        generatedAt: now.toISOString(),
      });
    }

    const facts = { earnedThisMonth: earned, spentThisMonth: spent, overdue, owedByYou: owed, overdueInvoiceCount: overdueSent.length };

    const tools = [{
      type: "function",
      function: {
        name: "emit_insight",
        description: "Emit a short financial activity summary for the user's own dashboard",
        parameters: {
          type: "object",
          properties: {
            summary: { type: "string", description: "1-2 plain sentences summarizing the period. No emojis, no hype, just the numbers in context." },
            anomaly: { type: "string", description: "One sentence flagging something that needs attention (e.g. overdue invoices), or empty string if nothing stands out." },
            nextAction: { type: "string", description: "One concrete, specific suggested next step the user could take, or empty string if none." },
          },
          required: ["summary", "anomaly", "nextAction"],
        },
      },
    }];

    const lines = [
      ...currencyLines("Earned this month (paid invoices)", earned),
      ...currencyLines("Spent this month (expenses)", spent),
      `- Overdue invoices: ${overdueSent.length}`,
      ...currencyLines("Overdue", overdue),
      ...currencyLines("Owed by you (unpaid invoices you received)", owed),
    ];
    const userPrompt = `Here is this user's current KrePay activity. Amounts are listed per currency and are never added across currencies:
${lines.join("\n")}

Write the summary now. Be specific with the numbers given, always with their currency. Never invent a number not listed above, and never convert between currencies.`;

    const aiRes = await fetch("https://ai.gateway.lovable.dev/v1/chat/completions", {
      method: "POST",
      headers: { Authorization: `Bearer ${LOVABLE_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: GEMINI_FLASH,
        messages: [
          { role: "system", content: "You summarize a creator's own payment activity for their own dashboard. Plain, factual, no emojis, no hype. Never suggest or imply any action will be taken automatically." },
          { role: "user", content: userPrompt },
        ],
        tools,
        tool_choice: { type: "function", function: { name: "emit_insight" } },
      }),
    });

    if (!aiRes.ok) {
      if (aiRes.status === 429) return json({ error: "Rate limited, try again shortly" }, 429);
      if (aiRes.status === 402) return json({ error: "AI credits exhausted" }, 402);
      return json({ error: "AI gateway error" }, 500);
    }

    const aiData = await aiRes.json();
    const tc = aiData?.choices?.[0]?.message?.tool_calls?.[0];
    if (!tc) return json({ error: "No insight generated" }, 500);
    const parsed = JSON.parse(tc.function.arguments || "{}");

    return json({
      summary: parsed.summary || null,
      anomaly: parsed.anomaly || null,
      nextAction: parsed.nextAction || null,
      facts,
      overdueInvoices: overdueSent.slice(0, 5).map((i: any) => ({
        id: i.id,
        invoiceNumber: i.invoice_number,
        brandName: i.brand_name,
        amount: i.total_amount ?? i.amount,
        currency: i.currency,
        dueDate: i.due_date,
      })),
      generatedAt: now.toISOString(),
    });
  } catch (e) {
    console.error("krepay-ai-insights error", e);
    return json({ error: e instanceof Error ? e.message : String(e) }, 500);
  }
});

