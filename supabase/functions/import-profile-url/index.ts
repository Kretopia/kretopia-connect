import { parsePublicPageUrl } from "../_shared/publicUrl.ts";
import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { GEMINI_FLASH } from "../_shared/aiModels.ts";
import { wrapUntrustedContent, PROMPT_INJECTION_DEFENSE_CLAUSE } from "../_shared/promptIsolation.ts";

import { corsFor, safeError } from '../_shared/guard.ts';
import { requireAiCaller } from '../_shared/aiPerimeter.ts';
import { safeFetch } from '../_shared/ssrf.ts';
import {
  assessPage, failureCodeFor, groundModelProfile, normalizeUserUrl, outcomeFor, outcomeForStatus,
  type CreditCandidate, type ImportOutcome, type ProfileFields,
} from "../_shared/pageImport.ts";

// Onboarding's "read my link" step. It answers with a typed outcome and, for every field, where it came from and how
// sure we are (docs/product/ONBOARDING_V2.md §5). It never returns a field the page does not support, and it never
// calls the model on a login wall or an empty page. Failures answer 200 with `success:false` + `code` (the client words
// them) and keep the legacy `error` key so an older client still skips the import instead of reading it as data.

const BROWSER_UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36";
const FETCH_TIMEOUT_MS = 10_000;
const MODEL_TIMEOUT_MS = 25_000;
const SOCIAL_NO_SCRAPER = /(^|\.)(linkedin|instagram|facebook|x|twitter|tiktok)\.com$/;

const json = (cors: Record<string, string>, body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

const MESSAGES: Partial<Record<ImportOutcome, string>> = {
  login_wall: "This page asks for a login before it shows a profile, so Kreto can't read it.",
  blocked: "This site doesn't allow automatic reading.",
  not_found: "That page doesn't exist (404).",
  timeout: "The site took too long to answer.",
  empty: "Kreto couldn't read anything about you on this page.",
  invalid_url: "That doesn't look like a public web page.",
};

const failure = (cors: Record<string, string>, outcome: ImportOutcome, extra: Record<string, unknown> = {}) =>
  json(cors, { success: false, outcome, code: failureCodeFor(outcome), error: MESSAGES[outcome] ?? "Import failed", ...extra });

const isTimeout = (e: unknown) => ["TimeoutError", "AbortError"].includes((e as { name?: string })?.name ?? "") || /abort/i.test((e as Error)?.message ?? "");

/** One fetch, one retry on a timeout, a network error or a 5xx. */
async function fetchPage(url: string): Promise<{ status: number; html: string; finalUrl: string; contentType: string } | { timeout: true } | { network: true }> {
  let last: "timeout" | "network" = "network";
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const { response, finalUrl } = await safeFetch(url, {
        headers: {
          "User-Agent": BROWSER_UA,
          "Accept": "text/html,application/xhtml+xml;q=0.9,*/*;q=0.5",
          "Accept-Language": "en-US,en;q=0.8",
        },
      }, { timeoutMs: FETCH_TIMEOUT_MS });
      if (response.status >= 500 && attempt === 0) { await response.body?.cancel().catch(() => {}); await new Promise((r) => setTimeout(r, 600)); continue; }
      const contentType = response.headers.get("content-type") ?? "";
      const html = /html|xml|text/i.test(contentType) || !contentType ? (await response.text()).slice(0, 1_500_000) : "";
      return { status: response.status, html, finalUrl: finalUrl.toString(), contentType };
    } catch (e) {
      // SSRF refusals (blocked host/address, too many redirects) are final; only timeouts and network errors retry.
      const msg = (e as Error)?.message ?? "";
      if (/Blocked|Only http/i.test(msg)) throw e;
      last = isTimeout(e) ? "timeout" : "network";
      if (attempt === 0) await new Promise((r) => setTimeout(r, 600));
    }
  }
  return last === "timeout" ? { timeout: true } : { network: true };
}

/** Firecrawl reads JS-rendered pages. Never for sign-in-gated social networks, and only when a key exists. */
async function firecrawlText(url: string): Promise<string> {
  const key = Deno.env.get("FIRECRAWL_API_KEY");
  if (!key) return "";
  try {
    const res = await fetch("https://api.firecrawl.dev/v1/scrape", {
      method: "POST",
      signal: AbortSignal.timeout(20_000),
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ url, formats: ["markdown"], onlyMainContent: true, waitFor: 3000 }),
    });
    if (!res.ok) return "";
    const data = await res.json();
    return String((data.data ?? data).markdown ?? "").slice(0, 6000);
  } catch {
    return "";
  }
}

async function normaliseWithModel(url: string, text: string, known: ProfileFields): Promise<unknown> {
  const key = Deno.env.get("LOVABLE_API_KEY");
  if (!key) return null;
  const knownLines = Object.entries(known).map(([k, v]) => `${k}: ${JSON.stringify((v as { value: unknown }).value)}`).join("\n");
  const system = `You are a strict extractive parser. You copy what a web page says about its subject; you never add, infer or recall anything.
Return ONLY JSON: {"full_name":string|null,"role":string|null,"bio":string|null,"location":string|null,"skills":string[],"credits":[{"project_name":string,"role":string,"project_type":"film|music|tv|commercial|theater|podcast|other","year":number|null}]}.
Rules: every value must appear in the page text, copied or lightly shortened. Use null / [] when the page does not say it. A bio is one or two sentences taken from the page, with no new facts. A credit is a named piece of work the page lists for this person; if the page lists none, return []. Do not use your own knowledge about the person. Keep at most 8 credits.
${PROMPT_INJECTION_DEFENSE_CLAUSE}`;
  const res = await fetch("https://ai.gateway.lovable.dev/v1/chat/completions", {
    method: "POST",
    signal: AbortSignal.timeout(MODEL_TIMEOUT_MS),
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      model: GEMINI_FLASH,
      temperature: 0,
      messages: [
        { role: "system", content: system },
        { role: "user", content: `Page URL: ${url}\nAlready known from the page's own metadata:\n${knownLines || "(nothing)"}\n\n${wrapUntrustedContent("web page text", text)}` },
      ],
    }),
  });
  if (!res.ok) return null;
  const data = await res.json();
  const raw = String(data.choices?.[0]?.message?.content ?? "").trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/i, "");
  try { return JSON.parse(raw); } catch { return null; }
}

serve(async (req) => {
  const cors = corsFor(req);
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });

  try {
    await requireAiCaller(req, "import-profile-url");
    const { url: rawUrl } = await req.json();
    const typed = normalizeUserUrl(rawUrl);
    // Any public web page may be read: parsePublicPageUrl and safeFetch refuse internal addresses at every hop.
    const url = typed ? parsePublicPageUrl(typed)?.toString() : null;
    if (!url) return failure(cors, "invalid_url", { error: "A public http(s) page URL is required" });

    let fetched: Awaited<ReturnType<typeof fetchPage>>;
    try {
      fetched = await fetchPage(url);
    } catch {
      // The SSRF guard refused this address: it is not a public page, whatever it looks like.
      return failure(cors, "invalid_url", { error: "That address can't be read." });
    }
    if ("timeout" in fetched) return failure(cors, "timeout");
    if ("network" in fetched) return failure(cors, "empty", { error: "Could not reach that site. Check the link is public." });

    const byStatus = outcomeForStatus(fetched.status);
    let host = "";
    try { host = new URL(fetched.finalUrl).hostname.toLowerCase(); } catch { /* ignore */ }

    let assessed = assessPage(fetched.html, fetched.finalUrl, url);
    let text = assessed.textUsable ? assessed.page.text : "";

    // A bot wall or a script-only shell on an ordinary site: one try through the page reader, if configured.
    const needsReader = (byStatus === "blocked" || (!assessed.wall && !text && Object.keys(assessed.fields).length === 0));
    if (needsReader && !SOCIAL_NO_SCRAPER.test(host)) {
      const readable = await firecrawlText(url);
      if (readable.length >= 200) { text = readable; assessed = { ...assessed, wall: false, textUsable: true }; }
    }

    if (byStatus && !text && Object.keys(assessed.fields).length === 0) return failure(cors, byStatus);
    if (assessed.wall && Object.keys(assessed.fields).length === 0) return failure(cors, "login_wall");

    // Structured fields stand on their own. Text goes to the model only to add what structure lacks.
    const fields: ProfileFields = { ...assessed.fields };
    let credits: CreditCandidate[] = [];
    if (text && !assessed.wall) {
      try {
        const grounded = groundModelProfile(await normaliseWithModel(url, text, fields), `${assessed.page.title}\n${text}`);
        for (const [k, v] of Object.entries(grounded.fields)) if (!(k in fields)) (fields as Record<string, unknown>)[k] = v;
        credits = grounded.credits;
      } catch (e) {
        // Model slow or unavailable: keep what the page's own data gave. Never fail the whole import for it.
        console.error("import-profile-url model step:", (e as Error)?.message);
      }
    }

    const outcome = outcomeFor(fields, credits, assessed.wall);
    if (outcome === "empty") return failure(cors, assessed.wall ? "login_wall" : "empty");

    const flat = (k: keyof ProfileFields) => (fields[k] as { value: unknown } | undefined)?.value ?? null;
    return json(cors, {
      success: true,
      outcome,
      login_wall: assessed.wall,
      source_url: fetched.finalUrl,
      retrieved_at: new Date().toISOString(),
      // Legacy shape, read by the current onboarding screen.
      full_name: flat("full_name"), role: flat("role"), bio: flat("bio"), location: flat("location"),
      skills: flat("skills") ?? [], credits,
      // New shape: where each value came from and how sure we are.
      fields,
    });
  } catch (e) {
    console.error("import-profile-url error:", e);
    return safeError(e, req);
  }
});
