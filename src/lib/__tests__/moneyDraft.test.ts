import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  CHASE_RULES,
  chaseFallback,
  currencyLines,
  fillChaseDraft,
  formatAmount,
  hasWrittenFigure,
  isUsableChaseDraft,
  normalizeRecapInvoice,
  totalsByCurrency,
} from "../../../supabase/functions/_shared/moneyDraft";
import { EXTERNAL_READ_CONSENT } from "../../../supabase/functions/_shared/externalReadConsent";

const fn = (name: string) => readFileSync(path.resolve(__dirname, `../../../supabase/functions/${name}/index.ts`), "utf8");
// Fictional client and amounts throughout.
const values = { client: "Acme Studio", invoice: "INV-0042", amount: "EUR 1200.00", due: "2026-12-01" };

describe("a chase draft: the model writes the words, the records supply the figures", () => {
  const good = "Hi {{client}}, just circling back on {{invoice}}, {{amount}}, due {{due}}. Could you confirm the payment date?";

  it("fills every placeholder from the invoice", () => {
    expect(isUsableChaseDraft(good)).toBe(true);
    expect(fillChaseDraft(good, values)).toBe("Hi Acme Studio, just circling back on INV-0042, EUR 1200.00, due 2026-12-01. Could you confirm the payment date?");
  });

  it("refuses a draft that writes a figure itself, so a made-up amount never goes out", () => {
    for (const text of ["Hi {{client}}, you owe EUR 1,500 on {{invoice}}, {{amount}}. Please pay soon.", "Hi {{client}}, the $300 on {{invoice}} is late, {{amount}} please.", "Hi {{client}}, 1200 EUR is overdue, {{amount}} please confirm the date."]) {
      expect(hasWrittenFigure(text), text).toBe(true);
      expect(isUsableChaseDraft(text), text).toBe(false);
    }
  });

  it("refuses a draft that forgets the amount placeholder, uses an unknown one, or is empty", () => {
    expect(isUsableChaseDraft("Hi {{client}}, just checking whether the payment is on its way, thanks a lot.")).toBe(false);
    expect(isUsableChaseDraft("Hi {{client}}, {{amount}} is overdue, please reply to {{email}}.")).toBe(false);
    expect(isUsableChaseDraft("")).toBe(false);
    expect(isUsableChaseDraft(undefined)).toBe(false);
  });

  it("uses the fixed wording when a placeholder has no value, never a blank or an invented one", () => {
    expect(fillChaseDraft(good, { ...values, invoice: null })).toBeNull();
    const fallback = chaseFallback({ client: null, invoice: null, amount: null, due: null });
    expect(fallback.body).toContain("Hi there");
    expect(fallback.body).not.toMatch(/undefined|null|\d/);
    expect(chaseFallback(values).body).toContain("EUR 1200.00");
  });

  it("formats an amount with its own currency, and says nothing when it cannot", () => {
    expect(formatAmount("eur", 12)).toBe("EUR 12.00");
    expect(formatAmount(null, 12)).toBe("12.00");
    expect(formatAmount("EUR", null)).toBeNull();
    expect(formatAmount("EUR", 0)).toBeNull();
    expect(formatAmount("EUR", "abc")).toBeNull();
  });

  it("tells the model never to write a figure", () => {
    expect(CHASE_RULES).toMatch(/Never write a number, a currency symbol or an amount/);
  });
});

describe("totals the person asked to have explained are never added across currencies", () => {
  it("sums per currency and counts what it cannot read instead of turning it into 0 or the first currency", () => {
    const t = totalsByCurrency([
      { amount: 100, currency: "EUR" },
      { amount: 50.255, currency: "eur" },
      { amount: 70, currency: "USD" },
      { amount: 30, currency: null },
      { amount: null, currency: "EUR" },
      { amount: "abc", currency: "EUR" },
    ]);
    expect(t.byCurrency.EUR).toEqual({ total: 150.26, count: 2 });
    expect(t.byCurrency.USD).toEqual({ total: 70, count: 1 });
    expect(t.unreadable).toBe(3);
    expect(Object.keys(t.byCurrency).sort()).toEqual(["EUR", "USD"]);
  });

  it("lists one line per currency and says so when rows were left out", () => {
    const lines = currencyLines("Expenses", totalsByCurrency([{ amount: 10, currency: "EUR" }, { amount: 5, currency: "USD" }, { amount: 1, currency: "" }]));
    expect(lines).toEqual(["- Expenses in EUR: 1 item, 10.00", "- Expenses in USD: 1 item, 5.00", "- Expenses with no readable amount or currency: 1 (not added to anything)"]);
  });
});

describe("the weekly recap suggests what to bill for, not how much", () => {
  it("drops any price, total or currency the model returns", () => {
    const out = normalizeRecapInvoice({ line_items: [{ description: " Shoot  day ", quantity: 2, unit_price: 900 }, { description: "", quantity: 1 }, { description: "Edit", quantity: -1 }], total_suggestion: 1800, currency: "USD" }, "EUR");
    expect(out).toEqual({ line_items: [{ description: "Shoot day", quantity: 2 }, { description: "Edit", quantity: 1 }], currency: "EUR" });
    expect(JSON.stringify(out)).not.toMatch(/unit_price|total/);
    expect(normalizeRecapInvoice(null, null)).toEqual({ line_items: [], currency: null });
  });
});

describe("what each function gives the model (P13)", () => {
  it("money-agent-watch: the chase prompt carries days late only, and the record fills the figures", () => {
    const src = fn("money-agent-watch");
    const prompt = src.slice(src.indexOf("messages: ["), src.indexOf("response_format"));
    expect(prompt).not.toMatch(/inv\.(amount|invoice_number|brand_name|currency|due_date)/);
    expect(prompt).toContain("daysLate");
    expect(src).toContain("isUsableChaseDraft(");
    expect(src).toContain("fillChaseDraft(");
    expect(src.indexOf("chaseFallback(")).toBeLessThan(src.indexOf("fetch(\"https://ai.gateway"));
  });

  it("thrive-creative-tools: the invoice chase prompt has no amount, name or date, and uses the same placeholders", () => {
    const src = fn("thrive-creative-tools");
    const branch = src.slice(src.indexOf("for (const inv of invoices)"), src.indexOf("return new Response", src.indexOf("for (const inv of invoices)")));
    const prompt = branch.slice(branch.indexOf("llm("), branch.indexOf("const filled"));
    expect(prompt).not.toMatch(/inv\.(client_name|total_amount|currency|due_date)/);
    expect(prompt).toContain("CHASE_RULES");
    expect(branch).toContain("fillChaseDraft(");
    expect(branch).not.toContain('|| "USD"');
  });

  it("weekly-recap: unpaid invoices are a count, and the invoice suggestion is price-free", () => {
    const src = fn("weekly-recap");
    expect(src).toContain("Outstanding invoices: ${a.invoices_unpaid.length}");
    expect(src).not.toMatch(/total_amount|\$\{i\.(currency|amount)\}/);
    expect(src).toContain("normalizeRecapInvoice(");
    expect(src).not.toContain('|| "USD"');
  });

  it("ep-daily-briefing: an invoice is 'an invoice' to the model, its number stays in the app", () => {
    const src = fn("ep-daily-briefing");
    expect(src).toContain('i.href === "/krepay" ? "An invoice"');
  });

  for (const [name, check] of [["krepay-ai-insights", "body?.consent"], ["ai-finance", "consent !== EXTERNAL_READ_CONSENT"]] as const) {
    it(`${name}: totals are explained only after the person confirmed, then per currency`, () => {
      const src = fn(name);
      expect(src).toContain(check);
      expect(src).toContain("EXTERNAL_READ_CONSENT");
      expect(src).toContain("totalsByCurrency(");
      expect(src.indexOf("EXTERNAL_READ_CONSENT)")).toBeLessThan(src.lastIndexOf("ai.gateway.lovable.dev"));
      expect(src).not.toMatch(/\$\$\{|toFixed\(2\)\}`\s*$/m);
      expect(src).not.toContain('|| "USD"');
    });
  }

  it("the marker is the one the screens send", () => {
    expect(EXTERNAL_READ_CONSENT).toBe("per_use");
  });
});
