import { describe, expect, it } from "vitest";
import { maskProviderRef, newProofs, proofReference, proofText, toProof, toProofs, type ProofRow } from "@/lib/krePayProofs";

const row = (over: Partial<ProofRow> = {}): ProofRow => ({
  id: "abcd1234-ef", invoice_number: "INV-1", recipient_name: "Acme", total_amount: 250, amount: null, currency: "eur", status: "paid",
  paid_at: "2026-12-08T10:00:00Z", created_at: "2026-12-01T10:00:00Z", due_date: null, ...over,
});

describe("toProof", () => {
  it("is provider-confirmed only when a provider reference is recorded", () => {
    expect(toProof(row({ stripe_payment_intent_id: "pi_3Abcdef123456" }))?.providerConfirmed).toBe(true);
    const own = toProof(row());
    expect(own?.providerConfirmed).toBe(false);
    expect(own?.providerRef).toBeNull();
  });

  it("is nothing for an invoice that is not paid or has no payment date", () => {
    expect(toProof(row({ status: "sent" }))).toBeNull();
    expect(toProof(row({ paid_at: null }))).toBeNull();
  });

  it("normalises the currency and builds a short quotable reference", () => {
    const p = toProof(row());
    expect(p?.currency).toBe("EUR");
    expect(p?.reference).toBe("KP-ABCD1234");
    expect(proofReference("x-y")).toBe("KP-XY");
  });
});

describe("maskProviderRef", () => {
  it("never shows the whole reference", () => {
    expect(maskProviderRef("pi_3Abcdef123456")).toBe("pi_…123456");
    expect(maskProviderRef("pi_3Abcdef123456")).not.toContain("3Abcdef");
    expect(maskProviderRef(null)).toBeNull();
  });
});

describe("newProofs", () => {
  it("calls nothing new on the first read, then only what was not there before", () => {
    const a = toProofs([row({ id: "a1" })]);
    expect(newProofs(null, a)).toEqual([]);
    const both = toProofs([row({ id: "a1" }), row({ id: "b2", paid_at: "2026-12-09T10:00:00Z" })]);
    expect(newProofs(new Set(["a1"]), both).map((p) => p.id)).toEqual(["b2"]);
    expect(both[0].id).toBe("b2");
  });
});

describe("proofText", () => {
  it("says who vouches for the payment", () => {
    const confirmed = toProof(row({ stripe_payment_intent_id: "pi_3Abcdef123456" }))!;
    expect(proofText(confirmed, "€250.00")).toMatch(/Confirmed by Stripe \(pi_…123456\)/);
    expect(proofText(toProof(row())!, "€250.00")).toMatch(/no payment provider confirmed it/);
  });
});
