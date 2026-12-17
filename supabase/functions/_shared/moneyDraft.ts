// Money and the model (P13): what may reach a provider and how figures get back into a draft.
//
// Pure (no I/O) so a test can run every rule. Two rules, both from P8:
//  1. Anything that runs on its own, or drafts to another person, gives the model counts, states and days, never an amount, an
//     invoice number or a recipient. The model writes the words with placeholders ({{amount}}, {{invoice}}, {{client}}, {{due}});
//     the function fills them in afterwards, so the figures come from the person's own records, never from the model.
//  2. When the person asks to have their own totals explained, the totals are sent only after the per-use confirmation, and are
//     never added across currencies (an amount without a readable currency is counted, not summed).

export type ChasePlaceholder = "client" | "invoice" | "amount" | "due";
export type ChaseValues = Record<ChasePlaceholder, string | null>;

const PLACEHOLDER = /\{\{\s*([a-z_]+)\s*\}\}/gi;

/** A currency amount written out by the model itself: a symbol next to a number, or an ISO code next to a number. */
const WRITTEN_FIGURE = /[$€£¥]\s?\d|\d\s?[$€£¥]|\b(?:USD|EUR|GBP|CAD|AUD|CHF|JPY|CNY|INR|BRL|MXN)\s?\d|\d[\d.,]*\s?(?:USD|EUR|GBP|CAD|AUD|CHF|JPY|CNY|INR|BRL|MXN)\b/i;

export const hasWrittenFigure = (text: string) => WRITTEN_FIGURE.test(text);

/** "EUR 120.00"; without a currency just "120.00", never an assumed USD. */
export function formatAmount(currency: unknown, amount: unknown): string | null {
  const n = typeof amount === "number" ? amount : Number(amount);
  if (amount === null || amount === undefined || amount === "" || !Number.isFinite(n) || n <= 0) return null;
  const code = typeof currency === "string" && /^[A-Za-z]{3}$/.test(currency.trim()) ? currency.trim().toUpperCase() : null;
  return code ? `${code} ${n.toFixed(2)}` : n.toFixed(2);
}

/**
 * A draft is usable only if it names the placeholders it must carry, writes no figure of its own, and uses no placeholder
 * outside the four known ones. Anything else falls back to the fixed wording.
 */
export function isUsableChaseDraft(text: unknown, required: ChasePlaceholder[] = ["amount"]): text is string {
  if (typeof text !== "string" || text.trim().length < 20) return false;
  if (hasWrittenFigure(text)) return false;
  const used = new Set<string>();
  for (const m of text.matchAll(PLACEHOLDER)) used.add(m[1].toLowerCase());
  for (const name of used) if (!["client", "invoice", "amount", "due"].includes(name)) return false;
  return required.every((name) => used.has(name));
}

/** Fills the placeholders from the person's own records. Null when a placeholder has no value (the caller uses the fixed wording). */
export function fillChaseDraft(text: string, values: ChaseValues): string | null {
  let missing = false;
  const filled = text.replace(PLACEHOLDER, (_all, name: string) => {
    const value = values[name.toLowerCase() as ChasePlaceholder];
    if (value === null || value === undefined) {
      missing = true;
      return "";
    }
    return value;
  });
  return missing ? null : filled;
}

/** The fixed wording used when the model is unavailable or its text is not usable. Says only what is known. */
export function chaseFallback(values: ChaseValues): { subject: string; body: string } {
  const invoice = values.invoice ? `invoice ${values.invoice}` : "your invoice";
  const amount = values.amount ? ` for ${values.amount}` : "";
  const due = values.due ? `, which was due ${values.due}` : "";
  return {
    subject: values.invoice ? `Friendly nudge: invoice ${values.invoice}` : "Friendly nudge about your invoice",
    body: `Hi ${values.client || "there"},\n\nJust circling back on ${invoice}${amount}${due}. Could you confirm when payment will go out?\n\nThanks!`,
  };
}

/** What the model is told. It is given the count of days and the tone, never a figure, a number or a name to copy. */
export const CHASE_RULES = [
  "Write the message with these placeholders exactly as written, and nothing else in their place: {{client}} (the person's name), {{invoice}} (the invoice reference), {{amount}} (the amount owed, currency included), {{due}} (the due date).",
  "Always use {{amount}} where the amount belongs. Never write a number, a currency symbol or an amount yourself.",
  "Polite and direct, three or four short sentences, no emojis, no apology.",
].join("\n");

// ---------------------------------------------------------------- totals the person asked to have explained

export interface CurrencyTotals {
  total: number;
  count: number;
}

export interface MoneyByCurrency {
  byCurrency: Record<string, CurrencyTotals>;
  /** Rows whose amount or currency could not be read: counted, never added to anything. */
  unreadable: number;
}

const CURRENCY = /^[A-Z]{3}$/;

/** Sums per currency. A row with no readable currency or amount is counted as unreadable, not turned into 0 or into the first currency. */
export function totalsByCurrency(rows: Array<{ amount?: unknown; currency?: unknown }>): MoneyByCurrency {
  const byCurrency: Record<string, CurrencyTotals> = {};
  let unreadable = 0;
  for (const row of rows) {
    const code = typeof row.currency === "string" ? row.currency.trim().toUpperCase() : "";
    const amount = typeof row.amount === "number" ? row.amount : row.amount === null || row.amount === undefined || row.amount === "" ? Number.NaN : Number(row.amount);
    if (!CURRENCY.test(code) || !Number.isFinite(amount)) {
      unreadable += 1;
      continue;
    }
    const entry = (byCurrency[code] ??= { total: 0, count: 0 });
    entry.total = Math.round((entry.total + amount) * 100) / 100;
    entry.count += 1;
  }
  return { byCurrency, unreadable };
}

/** One line per currency for a prompt: "EUR: 3 items, 1200.00". Nothing is converted. */
export function currencyLines(label: string, totals: MoneyByCurrency): string[] {
  const lines = Object.entries(totals.byCurrency).map(([code, t]) => `- ${label} in ${code}: ${t.count} item${t.count === 1 ? "" : "s"}, ${t.total.toFixed(2)}`);
  if (totals.unreadable) lines.push(`- ${label} with no readable amount or currency: ${totals.unreadable} (not added to anything)`);
  return lines;
}

// ---------------------------------------------------------------- the weekly recap's invoice suggestion

export interface RecapLine {
  description: string;
  quantity: number;
}

/**
 * The recap suggests what to bill for, not how much. The model is given no price, so any price or total it returns would be
 * invented: they are dropped here, and the person sets the prices in KrePay. Currency is the project's, never the model's.
 */
export function normalizeRecapInvoice(raw: unknown, currency: string | null): { line_items: RecapLine[]; currency: string | null } {
  const items = Array.isArray((raw as { line_items?: unknown } | null)?.line_items) ? ((raw as { line_items: unknown[] }).line_items) : [];
  const line_items: RecapLine[] = [];
  for (const item of items.slice(0, 20)) {
    if (typeof item !== "object" || item === null) continue;
    const description = (item as { description?: unknown }).description;
    const quantity = Number((item as { quantity?: unknown }).quantity);
    if (typeof description !== "string" || !description.trim()) continue;
    line_items.push({ description: description.replace(/\s+/g, " ").trim().slice(0, 200), quantity: Number.isFinite(quantity) && quantity > 0 && quantity <= 1000 ? quantity : 1 });
  }
  return { line_items, currency };
}
