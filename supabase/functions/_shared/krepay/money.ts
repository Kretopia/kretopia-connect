// KrePay money: an amount is an integer count of the currency's smallest unit, always with its currency. No floats, no implicit FX.
// Pure and dependency-free: imported by edge functions (Deno) and by tests (Vite).

/** Decimal places of the currencies KrePay may meet. A currency missing here is refused, never guessed. */
const EXPONENT: Readonly<Record<string, 0 | 2 | 3>> = {
  // zero-decimal (ISO 4217 / provider conventions)
  JPY: 0, KRW: 0, VND: 0, CLP: 0, ISK: 0, UGX: 0, XAF: 0, XOF: 0, XPF: 0, RWF: 0, PYG: 0, DJF: 0, GNF: 0, KMF: 0, VUV: 0,
  // three-decimal
  BHD: 3, KWD: 3, OMR: 3, JOD: 3, TND: 3,
  // two-decimal
  USD: 2, EUR: 2, GBP: 2, CAD: 2, AUD: 2, NZD: 2, CHF: 2, SEK: 2, NOK: 2, DKK: 2, PLN: 2, CZK: 2, HUF: 2, RON: 2, BGN: 2,
  TTD: 2, JMD: 2, BBD: 2, BSD: 2, XCD: 2, IDR: 2, MYR: 2, SGD: 2, THB: 2, PHP: 2, INR: 2, HKD: 2, TWD: 2, CNY: 2, AED: 2, SAR: 2,
  ZAR: 2, NGN: 2, KES: 2, GHS: 2, EGP: 2, MAD: 2, BRL: 2, MXN: 2, ARS: 2, COP: 2, PEN: 2, UYU: 2, TRY: 2, ILS: 2, QAR: 2,
};

export class MoneyError extends Error {
  constructor(public code: "currency_mismatch" | "unsupported_currency" | "invalid_amount" | "invalid_input" | "overflow", message: string) {
    super(message);
    this.name = "MoneyError";
  }
}

export interface Money {
  /** Integer, in the currency's smallest unit (cents, yen...). May be negative only where a function says so. */
  readonly amountMinor: number;
  /** Upper-case ISO 4217 code. */
  readonly currency: string;
}

/** Largest amount KrePay will represent: keeps every sum an exact JavaScript integer (2^53 - 1) with a wide margin. */
export const MAX_MINOR = 9_000_000_000_000_000; // 9e15 < Number.MAX_SAFE_INTEGER

export function exponentOf(currency: string): 0 | 2 | 3 {
  const e = EXPONENT[currency];
  if (e === undefined) throw new MoneyError("unsupported_currency", `Currency not supported: ${currency}`);
  return e;
}

export const isSupportedCurrency = (currency: unknown): currency is string => typeof currency === "string" && currency in EXPONENT;

export function money(amountMinor: number, currency: string): Money {
  const code = typeof currency === "string" ? currency.trim().toUpperCase() : "";
  exponentOf(code);
  if (!Number.isSafeInteger(amountMinor)) throw new MoneyError("invalid_amount", "An amount is a whole number of minor units");
  if (Math.abs(amountMinor) > MAX_MINOR) throw new MoneyError("overflow", "Amount too large");
  return Object.freeze({ amountMinor, currency: code });
}

/** "12.50" with currency USD -> 1250. Accepts only plain decimal text (no exponent, no thousands separators), never more digits than the currency has. */
export function fromDecimalString(text: string, currency: string): Money {
  const code = currency.trim().toUpperCase();
  const exp = exponentOf(code);
  const m = /^(-?)(\d{1,15})(?:\.(\d+))?$/.exec(String(text).trim());
  if (!m) throw new MoneyError("invalid_input", `Not a decimal amount: ${text}`);
  const frac = m[3] ?? "";
  if (frac.length > exp) throw new MoneyError("invalid_amount", `${code} has ${exp} decimal places, got ${frac.length}`);
  const minor = Number(m[2]) * 10 ** exp + (frac ? Number(frac.padEnd(exp, "0")) : 0);
  return money(m[1] === "-" ? -minor : minor, code);
}

export function toDecimalString(value: Money): string {
  const exp = exponentOf(value.currency);
  const neg = value.amountMinor < 0;
  const abs = Math.abs(value.amountMinor);
  if (exp === 0) return `${neg ? "-" : ""}${abs}`;
  const whole = Math.floor(abs / 10 ** exp);
  const frac = String(abs % 10 ** exp).padStart(exp, "0");
  return `${neg ? "-" : ""}${whole}.${frac}`;
}

function same(a: Money, b: Money): void {
  if (a.currency !== b.currency) throw new MoneyError("currency_mismatch", `Cannot combine ${a.currency} and ${b.currency} without an explicit conversion`);
}

export const add = (a: Money, b: Money): Money => (same(a, b), money(a.amountMinor + b.amountMinor, a.currency));
export const sub = (a: Money, b: Money): Money => (same(a, b), money(a.amountMinor - b.amountMinor, a.currency));
export const isZero = (a: Money): boolean => a.amountMinor === 0;
export const isNegative = (a: Money): boolean => a.amountMinor < 0;
export const equals = (a: Money, b: Money): boolean => a.currency === b.currency && a.amountMinor === b.amountMinor;
export function compare(a: Money, b: Money): -1 | 0 | 1 {
  same(a, b);
  return a.amountMinor < b.amountMinor ? -1 : a.amountMinor > b.amountMinor ? 1 : 0;
}
export function sum(values: readonly Money[], currency: string): Money {
  return values.reduce((acc, v) => add(acc, v), money(0, currency));
}

export type Rounding = "half_up" | "half_even" | "down" | "up";

/** amount x numerator/denominator, rounded explicitly. The only way KrePay takes a percentage: e.g. 15% = (15, 100), 2.9% = (29, 1000). */
export function mulRatio(a: Money, numerator: number, denominator: number, rounding: Rounding): Money {
  if (!Number.isSafeInteger(numerator) || !Number.isSafeInteger(denominator) || denominator <= 0 || numerator < 0) {
    throw new MoneyError("invalid_input", "A ratio is a non-negative integer over a positive integer");
  }
  const sign = a.amountMinor < 0 ? -1 : 1;
  const abs = BigInt(Math.abs(a.amountMinor)) * BigInt(numerator);
  const den = BigInt(denominator);
  let q = abs / den;
  const r = abs % den;
  if (r !== 0n) {
    const twice = r * 2n;
    if (rounding === "up") q += 1n;
    else if (rounding === "half_up") { if (twice >= den) q += 1n; }
    else if (rounding === "half_even") { if (twice > den || (twice === den && q % 2n === 1n)) q += 1n; }
  }
  return money(sign * Number(q), a.currency);
}

/**
 * Split an amount among recipients by integer weights, so that the parts add up to the whole EXACTLY (largest remainder; ties go to the
 * earlier recipient). Nothing is created or lost by rounding. Weights must be positive integers.
 */
export function allocate(total: Money, weights: readonly number[]): Money[] {
  if (weights.length === 0) throw new MoneyError("invalid_input", "At least one recipient");
  if (total.amountMinor < 0) throw new MoneyError("invalid_amount", "Only a non-negative amount can be allocated");
  if (weights.some((w) => !Number.isSafeInteger(w) || w <= 0)) throw new MoneyError("invalid_input", "Weights are positive integers");
  const W = weights.reduce((a, b) => BigInt(a) + BigInt(b), 0n);
  const T = BigInt(total.amountMinor);
  const base = weights.map((w) => (T * BigInt(w)) / W);
  const rem = weights.map((w, i) => ({ i, r: (T * BigInt(w)) % W }));
  const left = Number(T - base.reduce((a, b) => a + b, 0n));
  rem.sort((x, y) => (x.r === y.r ? x.i - y.i : x.r > y.r ? -1 : 1));
  const out = base.map((b) => Number(b));
  for (let k = 0; k < left; k++) out[rem[k].i] += 1;
  return out.map((m) => money(m, total.currency));
}
