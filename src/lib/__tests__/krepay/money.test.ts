import { describe, expect, it } from "vitest";
import { MoneyError, add, allocate, compare, fromDecimalString, money, mulRatio, sub, sum, toDecimalString } from "../../../../supabase/functions/_shared/krepay/money";

describe("KrePay money", () => {
  it("keeps integer minor units per currency exponent", () => {
    expect(fromDecimalString("12.34", "EUR").amountMinor).toBe(1234);
    expect(fromDecimalString("1234", "JPY").amountMinor).toBe(1234);
    expect(fromDecimalString("1.234", "KWD").amountMinor).toBe(1234);
    expect(toDecimalString(money(5, "EUR"))).toBe("0.05");
  });
  it("refuses fractional minor units, unsupported currencies and mixed-currency arithmetic", () => {
    expect(() => money(1.5, "EUR")).toThrow(MoneyError);
    expect(() => money(100, "XXX")).toThrow(MoneyError);
    expect(() => add(money(1, "EUR"), money(1, "USD"))).toThrow(MoneyError);
    expect(() => sub(money(1, "EUR"), money(1, "USD"))).toThrow(MoneyError);
    expect(() => compare(money(1, "EUR"), money(1, "USD"))).toThrow(MoneyError);
    expect(() => fromDecimalString("1.234", "EUR")).toThrow(MoneyError);
  });
  it("does not lose precision on percentages (0.1 + 0.2 class of errors)", () => {
    expect(add(money(10, "EUR"), money(20, "EUR")).amountMinor).toBe(30);
    expect(mulRatio(money(1999, "EUR"), 29, 1000, "half_up").amountMinor).toBe(58); // 57.971
    expect(mulRatio(money(5, "EUR"), 1, 2, "half_up").amountMinor).toBe(3);
    expect(mulRatio(money(5, "EUR"), 1, 2, "half_even").amountMinor).toBe(2);
    expect(mulRatio(money(5, "EUR"), 1, 2, "down").amountMinor).toBe(2);
    expect(mulRatio(money(5, "EUR"), 1, 2, "up").amountMinor).toBe(3);
  });
  it("allocates exactly: parts always add up to the whole", () => {
    for (const total of [1, 2, 3, 99, 100, 101, 1_000_001]) {
      for (const w of [[1, 1, 1], [1, 2, 3], [5, 5], [7], [1, 1, 1, 1, 1, 1, 1]]) {
        const parts = allocate(money(total, "EUR"), w);
        expect(sum(parts, "EUR").amountMinor).toBe(total);
        expect(parts.every((p) => p.amountMinor >= 0)).toBe(true);
      }
    }
    expect(allocate(money(100, "EUR"), [1, 1, 1]).map((p) => p.amountMinor)).toEqual([34, 33, 33]);
  });
  it("refuses an amount beyond the safe range", () => {
    expect(() => money(Number.MAX_SAFE_INTEGER, "EUR")).toThrow(MoneyError);
  });
});

describe("KrePay money errors carry a code", () => {
  it("mixed currencies are a currency_mismatch", async () => {
    const { add: a, money: m } = await import("../../../../supabase/functions/_shared/krepay/money");
    try { a(m(1, "EUR"), m(1, "USD")); throw new Error("no throw"); } catch (e) { expect((e as { code?: string }).code).toBe("currency_mismatch"); }
  });
});
