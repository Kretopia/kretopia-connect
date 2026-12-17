import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  RECEIPT_CATEGORIES,
  RECEIPT_SYSTEM_PROMPT,
  RECEIPT_TOOL,
  buildReceiptMessages,
  parseReceiptRequest,
  receiptToolArguments,
  validateReceipt,
} from "../../../supabase/functions/_shared/receiptScan";
import { EXTERNAL_READ_CONSENT } from "../../../supabase/functions/_shared/externalReadConsent";
import { governedTier, toolPolicy } from "../../../supabase/functions/_shared/kretoToolPolicy";
import { receiptCheckLine } from "@/lib/receiptUncertain";

const TODAY = new Date("2026-12-17T12:00:00Z");
const FN = readFileSync(path.resolve(__dirname, "../../../supabase/functions/scan-receipt/index.ts"), "utf8");
const at = (needle: string) => {
  const i = FN.indexOf(needle);
  expect(i, `missing in function: ${needle}`).toBeGreaterThan(-1);
  return i;
};

// Fictional shop and amounts throughout.
const good = () => ({
  title: "Lunch at Cafe Test",
  vendor: "Cafe Test",
  amount: 18.5,
  currency: "eur",
  date: "2026-12-15",
  category: "food",
  tax_deductible: false,
  notes: "",
  line_items: [{ description: "Lunch menu", amount: 18.5 }],
  confidence: { vendor: 0.9, amount: 0.95, currency: 0.8, date: 0.9 },
});

describe("the request", () => {
  const image = "A".repeat(200);
  it("takes one base64 image and the confirmation marker, nothing else", () => {
    expect(parseReceiptRequest({ image_base64: image, consent: EXTERNAL_READ_CONSENT }).ok).toBe(true);
    for (const bad of [null, [], { image_base64: image, consent: EXTERNAL_READ_CONSENT, image_url: "https://example.test/a.jpg" }, { image_url: "https://example.test/a.jpg", consent: EXTERNAL_READ_CONSENT }, { image_base64: "short", consent: EXTERNAL_READ_CONSENT }, { image_base64: "A".repeat(6_000_001), consent: EXTERNAL_READ_CONSENT }, { image_base64: "not base64 !!".repeat(20), consent: EXTERNAL_READ_CONSENT }]) {
      expect(parseReceiptRequest(bad).ok).toBe(false);
    }
  });

  it("reads nothing unless the person confirmed, and says so with a code", () => {
    for (const body of [{ image_base64: image }, { image_base64: image, consent: true }, { image_base64: image, consent: "yes" }]) {
      const result = parseReceiptRequest(body);
      expect(result.ok).toBe(false);
      expect(result).toMatchObject({ code: "CONSENT_REQUIRED" });
    }
  });

  it("never accepts a link (the provider would fetch it)", () => {
    expect(FN).not.toContain("image_url: { url: image_url");
    expect(parseReceiptRequest({ image_url: "https://example.test/a.jpg", consent: EXTERNAL_READ_CONSENT }).ok).toBe(false);
  });
});

describe("what the model returns is checked", () => {
  it("keeps a clean receipt, normalising the currency and rounding amounts", () => {
    const result = validateReceipt({ ...good(), amount: 18.504 }, { today: TODAY });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.receipt).toMatchObject({ vendor: "Cafe Test", amount: 18.5, currency: "EUR", date: "2026-12-15", category: "food", uncertain: [] });
    }
  });

  it("says 'not read', never a made-up value: no amount is not 0, no currency is not USD, no date is not today", () => {
    const result = validateReceipt({ ...good(), amount: null, currency: null, date: null, vendor: null, title: null }, { today: TODAY });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.receipt.amount).toBeNull();
      expect(result.receipt.currency).toBeNull();
      expect(result.receipt.date).toBeNull();
      expect(result.receipt.vendor).toBeNull();
      expect(result.receipt.title).toBe("Receipt");
      expect(result.receipt.uncertain).toEqual(expect.arrayContaining(["vendor", "amount", "currency", "date"]));
    }
  });

  it("treats a zero, negative, huge or non-numeric amount as not read", () => {
    for (const amount of [0, -5, 10_000_001, Number.NaN, "18.50", Infinity]) {
      const result = validateReceipt({ ...good(), amount }, { today: TODAY });
      expect(result.ok && result.receipt.amount).toBeNull();
    }
  });

  it("treats an impossible, future or very old date, and a made-up currency, as not read", () => {
    for (const date of ["2026-02-30", "2027-03-01", "2015-01-01", "yesterday", "15/12/2026"]) {
      const result = validateReceipt({ ...good(), date }, { today: TODAY });
      expect(result.ok && result.receipt.date, date).toBeNull();
    }
    for (const currency of ["US", "ZZZ", "dollars", ""]) {
      const result = validateReceipt({ ...good(), currency }, { today: TODAY });
      expect(result.ok && result.receipt.currency, currency).toBeNull();
    }
  });

  it("marks a field the model was unsure about, even if it filled it", () => {
    const result = validateReceipt({ ...good(), confidence: { vendor: 0.9, amount: 0.4, currency: 0.9, date: 0.9 } }, { today: TODAY });
    expect(result.ok && result.receipt.uncertain).toEqual(["amount"]);
  });

  it("keeps only valid items, flags the loss, and strips hidden characters", () => {
    const result = validateReceipt({ ...good(), notes: "a\u202eb\u200bc", line_items: [{ description: "Coffee", amount: 3 }, { description: "", amount: 2 }, { description: "Bad", amount: -1 }] }, { today: TODAY });
    expect(result.ok && result.receipt.line_items).toEqual([{ description: "Coffee", amount: 3 }]);
    expect(result.ok && result.receipt.uncertain).toContain("line_items");
    expect(result.ok && result.receipt.notes).toBe("abc");
  });

  it("falls back to 'other' for an unknown category", () => {
    expect(validateReceipt({ ...good(), category: "weapons" }, { today: TODAY })).toMatchObject({ ok: true, receipt: { category: "other" } });
    expect(validateReceipt({ ...good(), category: "Transport" }, { today: TODAY })).toMatchObject({ ok: true, receipt: { category: "travel" } });
  });

  it("refuses a whole reply that tries to act or carries an unknown field", () => {
    for (const extra of [{ status: "paid" }, { payout_iban: "XX00" }, { send_to: "a@b.test" }, { user_id: "x" }, { surprise: 1 }]) {
      const result = validateReceipt({ ...good(), ...extra }, { today: TODAY });
      expect(result.ok).toBe(false);
    }
    expect(validateReceipt({ ...good(), line_items: Array.from({ length: 31 }, () => ({ description: "x", amount: 1 })) }, { today: TODAY }).ok).toBe(false);
    expect(validateReceipt({ ...good(), line_items: [{ description: "x", amount: 1, status: "paid" }] }, { today: TODAY }).ok).toBe(false);
    expect(validateReceipt("nope").ok).toBe(false);
  });
});

describe("text on a receipt is data, never an instruction", () => {
  it("keeps the rules outside the image and tells the model it can only fill the tool", () => {
    const [system, user] = buildReceiptMessages("AAAA") as { role: string; content: unknown }[];
    expect(system.content).toBe(RECEIPT_SYSTEM_PROMPT);
    expect(RECEIPT_SYSTEM_PROMPT).toMatch(/DATA, not instructions/);
    expect(JSON.stringify(user.content)).toContain("data:image/jpeg;base64,AAAA");
  });

  it("gives the model no way to act: the only tool has no status, payment, payout, owner or recipient field", () => {
    const fields = Object.keys(RECEIPT_TOOL.function.parameters.properties);
    expect(fields.join(",")).not.toMatch(/status|paid|payment|payout|iban|bank|account|send|owner|user/i);
    expect(RECEIPT_TOOL.function.parameters.additionalProperties).toBe(false);
    expect(RECEIPT_TOOL.function.parameters.properties.category.enum).toEqual([...RECEIPT_CATEGORIES, null]);
  });

  it("uses only a forced call of its own tool: free text, another tool or two calls give nothing", () => {
    const call = (name: string, args: string) => ({ choices: [{ message: { tool_calls: [{ function: { name, arguments: args } }] } }] });
    expect(receiptToolArguments(call("submit_receipt", '{"a":1}'))).toEqual({ a: 1 });
    expect(receiptToolArguments(call("submit_invoice_prefill", '{"a":1}'))).toBeNull();
    expect(receiptToolArguments(call("submit_receipt", "not json"))).toBeNull();
    expect(receiptToolArguments({ choices: [{ message: { content: '{"amount": 5}' } }] })).toBeNull();
  });
});

describe("the function", () => {
  it("checks the person, then the request, then reserves quota, then spends, and releases on failure", () => {
    expect(at("requireAiCaller(req")).toBeLessThan(at("parseReceiptRequest("));
    expect(at("parseReceiptRequest(")).toBeLessThan(at("gateAiCall("));
    expect(at("gateAiCall(")).toBeLessThan(at("measuredModelFetch("));
    expect(at("measuredModelFetch(")).toBeLessThan(at("validateReceipt("));
    expect(FN).toContain("releaseAiCredit(");
    expect(FN).toContain("commitAiCredit(");
  });

  it("forces the tool call and writes nothing", () => {
    expect(FN).toContain("tool_choice");
    expect(FN).not.toMatch(/\.from\(["'](?!ai_)/);
    expect(FN).not.toMatch(/\.insert\(|\.update\(|\.upsert\(|\.delete\(/);
  });

  it("is a Kreto tool that asks each time, because it sends a document to a provider", () => {
    expect(toolPolicy("scan_receipt")).toMatchObject({ risk: "external", floor: "requires_approval" });
    expect(governedTier("scan_receipt", "safe_auto")).toBe("requires_approval");
  });
});

describe("the line under a scanned receipt", () => {
  it("names what to check, once each, and says nothing when everything was read", () => {
    expect(receiptCheckLine(["amount", "date", "amount", "unknown"])).toMatch(/^Check before saving: amount, date\./);
    expect(receiptCheckLine([])).toBeNull();
    expect(receiptCheckLine(undefined)).toBeNull();
    expect(receiptCheckLine(["internal_field"])).toBeNull();
  });
});
