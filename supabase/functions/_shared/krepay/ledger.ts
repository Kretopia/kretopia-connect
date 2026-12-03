// KrePay ledger: the rules of a double-entry journal, as pure functions. The database enforces the same rules (migration
// 20261203130000_krepay_ledger_foundation.sql); this module lets the server check an entry BEFORE it asks the database to post it, and lets tests
// state the invariants once.
//
//   * an entry has at least two lines, every line a positive integer amount in the entry's one currency;
//   * debits equal credits, exactly;
//   * an entry is never edited: a correction is a new entry that reverses the old one, and a reversal reverses it once;
//   * every entry carries a stable idempotency key, so asking twice posts once.

import { MoneyError, isSupportedCurrency } from "./money.ts";

export type AccountKind =
  | "user_available" // money a person may withdraw (liability of the platform to that person)
  | "user_pending" // money earned but not yet withdrawable (settlement window, dispute hold)
  | "project_commitment" // money committed to a project and not yet released to recipients
  | "platform_revenue" // Kretopia's own revenue (platform fees, subscription revenue)
  | "recruiter_payable" // commissions owed to recruiters
  | "provider_clearing" // money the provider holds or owes, mirrored from provider records
  | "provider_fees" // processing fees charged by the provider
  | "refunds_payable"
  | "adjustments" // operator adjustments: each one references an audit record
  | "payee_settlement" // paid by a payer for a payee and settled to them by the provider; a record, NOT a balance KrePay lets them withdraw
  | "dispute_holds" // money a card network pulled back from the platform's provider balance while a dispute is open (platform level, nobody's balance)
  | "dispute_losses"; // a dispute that was lost: money that left for good, NOT allocated to anyone (who bears it is an operator decision)

/** Which side increases the account. Used to turn debits and credits into a signed balance. */
export const NORMAL_SIDE: Readonly<Record<AccountKind, "debit" | "credit">> = {
  user_available: "credit",
  user_pending: "credit",
  project_commitment: "credit",
  platform_revenue: "credit",
  recruiter_payable: "credit",
  provider_clearing: "debit",
  provider_fees: "debit",
  refunds_payable: "credit",
  adjustments: "debit",
  payee_settlement: "credit",
  dispute_holds: "debit",
  dispute_losses: "debit",
};

/** Accounts that may never go below zero (they are what people are owed and may withdraw). */
export const NON_NEGATIVE: ReadonlySet<AccountKind> = new Set<AccountKind>(["user_available", "user_pending", "project_commitment", "recruiter_payable"]);

export interface JournalLine {
  accountId: string;
  direction: "debit" | "credit";
  amountMinor: number;
}

export interface JournalEntry {
  idempotencyKey: string;
  kind: string;
  currency: string;
  lines: readonly JournalLine[];
  /** The entry this one reverses, for corrections. */
  reversesEntryId?: string | null;
  /** The provider record this entry mirrors (event id, payment id...), for reconciliation. */
  providerRef?: string | null;
}

export type LedgerViolation =
  | "no_idempotency_key"
  | "unsupported_currency"
  | "too_few_lines"
  | "non_positive_line"
  | "non_integer_line"
  | "unbalanced"
  | "single_account";

export interface LedgerCheck {
  ok: boolean;
  violations: LedgerViolation[];
  debitMinor: number;
  creditMinor: number;
}

export function checkEntry(entry: JournalEntry): LedgerCheck {
  const violations: LedgerViolation[] = [];
  if (!entry.idempotencyKey || !entry.idempotencyKey.trim()) violations.push("no_idempotency_key");
  if (!isSupportedCurrency(entry.currency)) violations.push("unsupported_currency");
  if (entry.lines.length < 2) violations.push("too_few_lines");
  let debit = 0;
  let credit = 0;
  for (const l of entry.lines) {
    if (!Number.isSafeInteger(l.amountMinor)) { violations.push("non_integer_line"); continue; }
    if (l.amountMinor <= 0) { violations.push("non_positive_line"); continue; }
    if (l.direction === "debit") debit += l.amountMinor; else credit += l.amountMinor;
  }
  if (debit !== credit) violations.push("unbalanced");
  // An entry that only moves money between two lines of the SAME account moves nothing: it is refused as a likely mistake.
  if (entry.lines.length >= 2 && new Set(entry.lines.map((l) => l.accountId)).size === 1) violations.push("single_account");
  return { ok: violations.length === 0, violations: [...new Set(violations)], debitMinor: debit, creditMinor: credit };
}

export function assertEntry(entry: JournalEntry): void {
  const c = checkEntry(entry);
  if (!c.ok) throw new MoneyError("invalid_input", `Journal entry refused: ${c.violations.join(", ")}`);
}

/** The correction of an entry: the same lines on the opposite sides, linked to the original, with its own idempotency key. */
export function reversalOf(original: JournalEntry & { id: string }, idempotencyKey: string): JournalEntry {
  return {
    idempotencyKey,
    kind: `reversal:${original.kind}`,
    currency: original.currency,
    reversesEntryId: original.id,
    providerRef: original.providerRef ?? null,
    lines: original.lines.map((l) => ({ accountId: l.accountId, amountMinor: l.amountMinor, direction: l.direction === "debit" ? "credit" : "debit" })),
  };
}

/** Signed balance of one account over posted entries, from its normal side: what the account holds. */
export function balanceOf(accountId: string, kind: AccountKind, entries: readonly JournalEntry[]): number {
  const normal = NORMAL_SIDE[kind];
  let bal = 0;
  for (const e of entries) {
    for (const l of e.lines) {
      if (l.accountId !== accountId) continue;
      bal += l.direction === normal ? l.amountMinor : -l.amountMinor;
    }
  }
  return bal;
}

/** Would posting this entry push a non-negative account below zero? Returns the offending account ids. */
export function overdraws(
  entry: JournalEntry,
  accounts: Readonly<Record<string, AccountKind>>,
  currentBalances: Readonly<Record<string, number>>,
): string[] {
  const delta = new Map<string, number>();
  for (const l of entry.lines) {
    const kind = accounts[l.accountId];
    if (!kind) continue;
    delta.set(l.accountId, (delta.get(l.accountId) ?? 0) + (l.direction === NORMAL_SIDE[kind] ? l.amountMinor : -l.amountMinor));
  }
  const out: string[] = [];
  for (const [id, d] of delta) {
    const kind = accounts[id];
    if (NON_NEGATIVE.has(kind) && (currentBalances[id] ?? 0) + d < 0) out.push(id);
  }
  return out;
}
