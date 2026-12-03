import { describe, expect, it } from "vitest";
import { balanceOf, checkEntry, overdraws, reversalOf, type JournalEntry } from "../../../../supabase/functions/_shared/krepay/ledger";

const entry = (over: Partial<JournalEntry> = {}): JournalEntry => ({
  idempotencyKey: "k1", kind: "payment", currency: "EUR",
  lines: [{ accountId: "clearing", direction: "debit", amountMinor: 1000 }, { accountId: "creator", direction: "credit", amountMinor: 900 }, { accountId: "platform", direction: "credit", amountMinor: 100 }],
  ...over,
});

describe("KrePay ledger rules", () => {
  it("accepts a balanced, keyed, single-currency entry", () => {
    const c = checkEntry(entry());
    expect(c).toMatchObject({ ok: true, debitMinor: 1000, creditMinor: 1000 });
  });
  it("refuses unbalanced, one-line, non-positive, fractional, unkeyed and unknown-currency entries", () => {
    expect(checkEntry(entry({ lines: [{ accountId: "a", direction: "debit", amountMinor: 10 }, { accountId: "b", direction: "credit", amountMinor: 9 }] })).violations).toContain("unbalanced");
    expect(checkEntry(entry({ lines: [{ accountId: "a", direction: "debit", amountMinor: 10 }] })).violations).toContain("too_few_lines");
    expect(checkEntry(entry({ lines: [{ accountId: "a", direction: "debit", amountMinor: 0 }, { accountId: "b", direction: "credit", amountMinor: 0 }] })).violations).toContain("non_positive_line");
    expect(checkEntry(entry({ lines: [{ accountId: "a", direction: "debit", amountMinor: 1.5 }, { accountId: "b", direction: "credit", amountMinor: 1.5 }] })).violations).toContain("non_integer_line");
    expect(checkEntry(entry({ idempotencyKey: " " })).violations).toContain("no_idempotency_key");
    expect(checkEntry(entry({ currency: "ZZZ" })).violations).toContain("unsupported_currency");
    expect(checkEntry(entry({ lines: [{ accountId: "a", direction: "debit", amountMinor: 5 }, { accountId: "a", direction: "credit", amountMinor: 5 }] })).violations).toContain("single_account");
  });
  it("a reversal swaps sides, links the original and nets every balance to zero", () => {
    const original = { ...entry(), id: "e1" };
    const rev = reversalOf(original, "k1:rev");
    expect(rev.reversesEntryId).toBe("e1");
    expect(checkEntry(rev).ok).toBe(true);
    for (const [id, kind] of [["clearing", "provider_clearing"], ["creator", "user_available"], ["platform", "platform_revenue"]] as const) {
      expect(balanceOf(id, kind, [original, rev])).toBe(0);
    }
  });
  it("computes balances from the normal side and flags an overdraw of a withdrawable account", () => {
    expect(balanceOf("creator", "user_available", [entry()])).toBe(900);
    const payout = entry({ idempotencyKey: "p", kind: "payout", lines: [{ accountId: "creator", direction: "debit", amountMinor: 1000 }, { accountId: "clearing", direction: "credit", amountMinor: 1000 }] });
    const kinds = { creator: "user_available", clearing: "provider_clearing" } as const;
    expect(overdraws(payout, kinds, { creator: 900 })).toEqual(["creator"]);
    expect(overdraws(payout, kinds, { creator: 1000 })).toEqual([]);
  });
});
