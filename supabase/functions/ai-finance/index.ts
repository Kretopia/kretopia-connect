import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
import { checkAiFeatureRateLimit } from "../_shared/aiRateLimit.ts";
import { GEMINI_3_FLASH } from "../_shared/aiModels.ts";


import { corsFor } from '../_shared/guard.ts';
import { EXTERNAL_READ_CONSENT } from "../_shared/externalReadConsent.ts";
import { currencyLines, totalsByCurrency } from "../_shared/moneyDraft.ts";
serve(async (req) => {
  const corsHeaders = corsFor(req);
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  try {
    const LOVABLE_API_KEY = Deno.env.get("LOVABLE_API_KEY");
    if (!LOVABLE_API_KEY) throw new Error("LOVABLE_API_KEY not configured");

    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const supabaseKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const supabase = createClient(supabaseUrl, supabaseKey, { auth: { persistSession: false } });

    // Authenticate user
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) throw new Error("No authorization header");
    const token = authHeader.replace("Bearer ", "");
    const { data: userData, error: userError } = await supabase.auth.getUser(token);
    if (userError || !userData.user) throw new Error("Authentication failed");
    const userId = userData.user.id;

    const rateLimit = await checkAiFeatureRateLimit(supabase, userId, "ai-finance");
    if (!rateLimit.allowed) return rateLimit.response;

    const { action, expenses, invoices, expense, consent } = await req.json();

    if (action === "categorize") {
      // Auto-categorize a single expense from title/vendor
      const response = await fetch("https://ai.gateway.lovable.dev/v1/chat/completions", {
        method: "POST",
        headers: { Authorization: `Bearer ${LOVABLE_API_KEY}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          model: GEMINI_3_FLASH,
          messages: [
            {
              role: "system",
              content: `You are an expense categorizer for creative professionals. Given an expense title and optional vendor, return the best category from this list: software, equipment, travel, workspace, marketing, education, subscriptions, food, insurance, taxes, contractors, entertainment, other. Also determine if it's likely tax deductible for a freelancer/solopreneur. Return JSON only: {"category": "string", "tax_deductible": boolean, "subcategory": "optional string"}`
            },
            {
              role: "user",
              content: `Title: "${expense.title}"${expense.vendor ? `, Vendor: "${expense.vendor}"` : ""}`
            }
          ],
          tools: [{
            type: "function",
            function: {
              name: "categorize_expense",
              description: "Categorize an expense",
              parameters: {
                type: "object",
                properties: {
                  category: { type: "string", enum: ["software", "equipment", "travel", "workspace", "marketing", "education", "subscriptions", "food", "insurance", "taxes", "contractors", "entertainment", "other"] },
                  tax_deductible: { type: "boolean" },
                  subcategory: { type: "string" }
                },
                required: ["category", "tax_deductible"],
                additionalProperties: false
              }
            }
          }],
          tool_choice: { type: "function", function: { name: "categorize_expense" } }
        }),
      });

      if (!response.ok) {
        const errText = await response.text();
        console.error("AI categorize error:", response.status, errText);
        throw new Error("AI categorization failed");
      }

      const aiData = await response.json();
      const toolCall = aiData.choices?.[0]?.message?.tool_calls?.[0];
      if (toolCall) {
        const result = JSON.parse(toolCall.function.arguments);
        return new Response(JSON.stringify(result), {
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
      throw new Error("No categorization result");
    }

    if (action === "insights") {
      // The person asked to have their totals explained and confirmed they go to an outside model provider (P13).
      if (consent !== EXTERNAL_READ_CONSENT) {
        return new Response(JSON.stringify({ error: "Nothing was sent. The app asks before your totals are explained, update the page and try again.", code: "CONSENT_REQUIRED" }), {
          status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
      // Per currency, never added across; a row with no readable currency or amount is counted, not summed.
      const expenseList: any[] = Array.isArray(expenses) ? expenses.slice(0, 2000) : [];
      const invoiceList: any[] = Array.isArray(invoices) ? invoices.slice(0, 2000) : [];
      const asRow = (e: any) => ({ amount: e?.amount, currency: e?.currency });
      const income = totalsByCurrency(invoiceList.filter((i) => i?.status === "paid").map((i) => ({ amount: i?.total_amount ?? i?.amount, currency: i?.currency })));
      const spending = totalsByCurrency(expenseList.map(asRow));
      const recurring = totalsByCurrency(expenseList.filter((e) => e?.is_recurring).map(asRow));
      const deductible = totalsByCurrency(expenseList.filter((e) => e?.tax_deductible).map(asRow));
      const categories: Record<string, Record<string, number>> = {};
      for (const e of expenseList) {
        const code = typeof e?.currency === "string" ? e.currency.trim().toUpperCase() : "";
        const n = Number(e?.amount);
        if (!/^[A-Z]{3}$/.test(code) || !Number.isFinite(n)) continue;
        const category = typeof e?.category === "string" ? e.category.slice(0, 40) : "other";
        categories[category] ??= {};
        categories[category][code] = Math.round(((categories[category][code] ?? 0) + n) * 100) / 100;
      }

      const summary = [
        ...currencyLines("Income (paid invoices)", income),
        ...currencyLines("Expenses", spending),
        ...currencyLines("Recurring", recurring),
        ...currencyLines("Tax deductible", deductible),
        `Category breakdown (per currency): ${JSON.stringify(categories)}`,
        `Number of invoices: ${invoiceList.length}`,
        `Number of expenses: ${expenseList.length}`,
      ].join("\n");

      const response = await fetch("https://ai.gateway.lovable.dev/v1/chat/completions", {
        method: "POST",
        headers: { Authorization: `Bearer ${LOVABLE_API_KEY}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          model: GEMINI_3_FLASH,
          messages: [
            {
              role: "system",
              content: `You are a financial advisor for creative freelancers and solopreneurs. Analyze their financial data and provide 4-6 actionable insights. Focus on:
1. Spending patterns and optimization opportunities
2. Tax deduction opportunities they might be missing
3. Cash flow health and recommendations
4. Recurring expense optimization
5. Income diversification suggestions
6. Budget recommendations based on the 50/30/20 rule adapted for creatives

Be specific, practical, and encouraging. Use emoji for visual appeal. Each insight should be 1-2 sentences max. Format as a JSON array of objects with "title" (short heading), "insight" (the advice), "type" (one of: saving, tax, cashflow, growth, warning, tip), and "priority" (high, medium, low).`
            },
            { role: "user", content: `Here's my financial summary for analysis. Amounts are per currency and are never added across currencies; do not convert between them:\n${summary}` }
          ],
          tools: [{
            type: "function",
            function: {
              name: "provide_insights",
              description: "Provide financial insights",
              parameters: {
                type: "object",
                properties: {
                  insights: {
                    type: "array",
                    items: {
                      type: "object",
                      properties: {
                        title: { type: "string" },
                        insight: { type: "string" },
                        type: { type: "string", enum: ["saving", "tax", "cashflow", "growth", "warning", "tip"] },
                        priority: { type: "string", enum: ["high", "medium", "low"] }
                      },
                      required: ["title", "insight", "type", "priority"],
                      additionalProperties: false
                    }
                  }
                },
                required: ["insights"],
                additionalProperties: false
              }
            }
          }],
          tool_choice: { type: "function", function: { name: "provide_insights" } }
        }),
      });

      if (!response.ok) {
        if (response.status === 429) {
          return new Response(JSON.stringify({ error: "Rate limit exceeded. Please try again in a moment." }), {
            status: 429, headers: { ...corsHeaders, "Content-Type": "application/json" },
          });
        }
        if (response.status === 402) {
          return new Response(JSON.stringify({ error: "AI credits exhausted. Please add credits." }), {
            status: 402, headers: { ...corsHeaders, "Content-Type": "application/json" },
          });
        }
        const errText = await response.text();
        console.error("AI insights error:", response.status, errText);
        throw new Error("AI insights generation failed");
      }

      const aiData = await response.json();
      const toolCall = aiData.choices?.[0]?.message?.tool_calls?.[0];
      if (toolCall) {
        const result = JSON.parse(toolCall.function.arguments);
        return new Response(JSON.stringify(result), {
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
      throw new Error("No insights generated");
    }

    return new Response(JSON.stringify({ error: "Unknown action" }), {
      status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (e) {
    console.error("ai-finance error:", e);
    return new Response(JSON.stringify({ error: e instanceof Error ? e.message : "Unknown error" }), {
      status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
