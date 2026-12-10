// Manager Mode v2: the pure rules shared by the manager workspace and the talent's acceptance page.
// The database is the authority (docs/security/MANAGER_V2_PASTE.sql); this file mirrors its arithmetic so that what a talent is SHOWN before
// accepting is what the ledger will later RECORD. Keep MV2_MAX_BPS in step with mv2_max_commission_bps() in that script.
//
// Money truthfulness: everything here is "computed" or "recorded", never "paid". Amounts are integer minor units, one currency per row,
// and are never added across currencies. Test-mode rows (livemode=false) never count as earnings.

export const MV2_MAX_BPS = 2000;

export type Bearer = "talent" | "client";
export type TermsBase = "talent_net" | "gross";
export type LedgerKind = "accrual" | "reversal" | "paid_external";

export interface Terms {
  commissionBps: number;
  base: TermsBase;
  bearer: Bearer;
}

/** Half-even rounding of base * bps / 10000 on integers (sign-safe). Mirrors mv2_round_bps in the database. */
export function roundBps(baseMinor: number, bps: number): number {
  const n = Math.abs(baseMinor) * bps;
  let q = Math.floor(n / 10000);
  const r = n - q * 10000;
  if (r * 2 > 10000 || (r * 2 === 10000 && q % 2 === 1)) q += 1;
  return baseMinor < 0 ? -q : q;
}

/** "10" or "12,5" or "12.5%" -> basis points, or null when it is not a rate this system accepts (0 to the cap, at most two decimals). */
export function parsePercentToBps(input: string): number | null {
  const cleaned = input.trim().replace(",", ".").replace(/%$/, "").trim();
  if (!/^\d{1,2}(\.\d{1,2})?$/.test(cleaned)) return null;
  const bps = Math.round(Number(cleaned) * 100);
  return Number.isFinite(bps) && bps >= 0 && bps <= MV2_MAX_BPS ? bps : null;
}

export function bpsToPercent(bps: number): string {
  const v = bps / 100;
  return `${Number.isInteger(v) ? v : v.toFixed(2).replace(/0$/, "")}%`;
}

export interface SplitExample {
  /** What the client's price changes by because of the commission (0 when the talent bears it). */
  clientExtraMinor: number;
  talentMinor: number;
  managerMinor: number;
}

/**
 * The example a talent sees before accepting: on a job paid at `amountMinor` (their own rate, their own currency).
 * bearer "talent": the commission is deducted from the talent's share, the client's price does not move (recommended default, decision D1).
 * bearer "client": the commission is added on top for the client, the talent keeps their whole rate.
 * The platform fee is billed to the client today and is not part of this split.
 */
export function splitExample(amountMinor: number, terms: Pick<Terms, "commissionBps" | "bearer">): SplitExample {
  const managerMinor = roundBps(amountMinor, terms.commissionBps);
  return terms.bearer === "talent"
    ? { clientExtraMinor: 0, talentMinor: amountMinor - managerMinor, managerMinor }
    : { clientExtraMinor: managerMinor, talentMinor: amountMinor, managerMinor };
}

/** Minor units -> a display string in the currency's own precision, or null when the currency is unknown (never guess a symbol). */
export function formatMinor(minor: number, currency: string | null | undefined): string | null {
  const code = currency?.trim().toUpperCase();
  if (!code || !/^[A-Z]{3}$/.test(code) || !Number.isFinite(minor)) return null;
  try {
    const fmt = new Intl.NumberFormat("en", { style: "currency", currency: code });
    const digits = fmt.resolvedOptions().maximumFractionDigits ?? 2;
    return fmt.format(minor / 10 ** digits);
  } catch {
    return null;
  }
}

/** The number of minor units in one major unit for a currency (100 for EUR, 1 for JPY), used to turn "1,000.00" into 100000. */
export function minorPerMajor(currency: string): number {
  try {
    return 10 ** (new Intl.NumberFormat("en", { style: "currency", currency }).resolvedOptions().maximumFractionDigits ?? 2);
  } catch {
    return 100;
  }
}

export interface LedgerRow {
  id: string;
  kind: LedgerKind;
  currency: string;
  base_minor: number;
  commission_minor: number;
  livemode: boolean;
  related_id: string | null;
  recorded_at: string;
}

export interface CurrencyTotals {
  currency: string;
  /** Accrued minus reversals: what the terms say is owed. */
  owedMinor: number;
  /** Recorded as settled outside Kretopia. */
  paidExternalMinor: number;
  /** owed - paid externally. Can be negative (a settled amount later reversed); shown as is. */
  openMinor: number;
}

/**
 * One block per currency, never added together. Test-mode rows are excluded unless asked for. paid_external rows carry the net commission of their accrual
 * at the time they were recorded.
 */
export function totalsByCurrency(rows: LedgerRow[], opts: { includeTest?: boolean } = {}): CurrencyTotals[] {
  const by = new Map<string, CurrencyTotals>();
  for (const r of rows) {
    if (!r.livemode && !opts.includeTest) continue;
    const t = by.get(r.currency) ?? { currency: r.currency, owedMinor: 0, paidExternalMinor: 0, openMinor: 0 };
    if (r.kind === "paid_external") t.paidExternalMinor += r.commission_minor;
    else t.owedMinor += r.commission_minor;
    by.set(r.currency, t);
  }
  return [...by.values()]
    .map((t) => ({ ...t, openMinor: t.owedMinor - t.paidExternalMinor }))
    .sort((a, b) => a.currency.localeCompare(b.currency));
}

export function hasTestRows(rows: LedgerRow[]): boolean {
  return rows.some((r) => !r.livemode);
}

const ERROR_TEXT: Record<string, string> = {
  not_authenticated: "Sign in to continue.",
  not_eligible: "Activate your manager profile first.",
  commission_out_of_range: `The commission must be between 0% and ${bpsToPercent(MV2_MAX_BPS)}.`,
  bad_expiry: "Choose an expiry between 1 and 60 days.",
  cannot_invite_self: "You can't invite yourself.",
  invitation_not_found: "This invitation isn't available to you. Check the link, or ask for a new one.",
  invitation_used: "This invitation was already used.",
  invitation_closed: "This invitation was withdrawn or declined.",
  invitation_expired: "This invitation has expired. Ask for a new one.",
  manager_inactive: "This manager profile is no longer active.",
  cannot_represent_self: "You can't be represented by your own manager profile.",
  already_represented: "You already have a manager. End that representation first, then accept a new one.",
  representation_not_found: "We couldn't find that representation.",
  representation_not_live: "That representation has ended.",
  terms_not_found: "We couldn't find those terms.",
  ledger_not_found: "We couldn't find that line.",
  reference_required: "Add a reference (a bank transfer id, for example).",
};

/** Maps a database message to words a person can act on. Unknown errors never leak their raw text. */
export function describeManagerError(error: unknown, fallback = "Something went wrong. Nothing was changed, try again."): string {
  const msg = typeof error === "object" && error && "message" in error ? String((error as { message: unknown }).message) : "";
  const hit = Object.keys(ERROR_TEXT).find((k) => msg.includes(k));
  if (hit) return ERROR_TEXT[hit];
  if (/representation_terms_one_pending|mv2_terms_one_pending/.test(msg)) return "A proposal is already waiting for the talent's answer.";
  if (/mv2_dispute_one_open/.test(msg)) return "This line already has an open question.";
  return fallback;
}
