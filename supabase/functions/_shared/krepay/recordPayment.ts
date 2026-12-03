// Shadow recording of provider payments into the KrePay ledger.
//
// "Shadow" means: the existing payment flow is untouched and always decides the response. This module only OBSERVES a payment the provider
// already confirmed (a signature-verified Stripe event) and writes the matching journal entry. It never throws, never blocks, never changes
// money, and does nothing unless KREPAY_LEDGER_MODE=shadow. If the ledger tables are not there (migration not applied) it reports "failed"
// and the payment goes on.
//
// What it records, and what it deliberately does not:
//   * checkout.session.completed, paid, kind invoice | payment_link:  Dr provider_clearing, Cr payee_settlement   (gross, the provider's amount)
//   * charge.refunded for a payment recorded above:                   Dr payee_settlement,  Cr provider_clearing  (the new part of the refund)
//   NOT recorded: provider processing fees (not in the event), escrow and milestone payments, wallet top-ups/transfers/payouts, disputes,
//   subscriptions. A payment without a named payee, or a refund without its original payment, is skipped and reported, never guessed.
//   Because coverage is partial, ledger balances are NOT authoritative for any person yet.

import { checkEntry, type JournalEntry } from "./ledger.ts";
import { isSupportedCurrency } from "./money.ts";

// deno-lint-ignore no-explicit-any
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = { from: (table: string) => any; rpc: (fn: string, args: Record<string, unknown>) => any };

export type ShadowResult =
  | { status: "off" }
  | { status: "ignored"; reason: "event_type" | "not_paid" | "kind_not_wired" }
  | { status: "skipped"; reason: "no_payee" | "bad_amount" | "unsupported_currency" | "no_original_payment" | "nothing_new" | "refund_exceeds_payment" | "currency_mismatch" }
  | { status: "recorded"; entryId: string; amountMinor: number }
  | { status: "failed"; message: string };

export const ledgerMode = (raw: string | undefined | null): "off" | "shadow" => (raw === "shadow" ? "shadow" : "off");

export interface PaymentFacts {
  eventId: string;
  paymentIntentId: string | null;
  sessionId: string;
  kind: "invoice" | "payment_link";
  payeeUserId: string;
  currency: string; // upper case ISO
  amountMinor: number;
}

/** Pure: the journal entry for a confirmed payment. Account ids are filled by the caller. */
export function paymentEntrySpec(f: PaymentFacts): { idempotencyKey: string; kind: string; currency: string; providerRef: string; debit: "provider_clearing"; credit: "payee_settlement"; amountMinor: number } {
  return {
    idempotencyKey: `stripe:${f.eventId}:payment`,
    kind: "payment",
    currency: f.currency,
    providerRef: f.paymentIntentId ?? f.sessionId,
    debit: "provider_clearing",
    credit: "payee_settlement",
    amountMinor: f.amountMinor,
  };
}

const idOf = (x: unknown): string | null => (typeof x === "string" && x ? x : x && typeof x === "object" && typeof (x as { id?: unknown }).id === "string" ? (x as { id: string }).id : null);

export function paymentFactsFromEvent(event: { id: string; type: string; data: { object: Record<string, unknown> } }): PaymentFacts | ShadowResult {
  if (event.type !== "checkout.session.completed") return { status: "ignored", reason: "event_type" };
  const s = event.data.object as { id?: string; payment_status?: string; payment_intent?: unknown; amount_total?: unknown; currency?: unknown; metadata?: Record<string, string> | null };
  const kind = s.metadata?.kind;
  if (kind !== "invoice" && kind !== "payment_link") return { status: "ignored", reason: "kind_not_wired" };
  if (s.payment_status !== "paid") return { status: "ignored", reason: "not_paid" };
  const payee = s.metadata?.recipient_user_id;
  if (!payee) return { status: "skipped", reason: "no_payee" };
  const amount = s.amount_total;
  if (typeof amount !== "number" || !Number.isSafeInteger(amount) || amount <= 0) return { status: "skipped", reason: "bad_amount" };
  const currency = typeof s.currency === "string" ? s.currency.toUpperCase() : "";
  if (!isSupportedCurrency(currency)) return { status: "skipped", reason: "unsupported_currency" };
  return { eventId: event.id, paymentIntentId: idOf(s.payment_intent), sessionId: String(s.id ?? ""), kind, payeeUserId: payee, currency, amountMinor: amount };
}

const isFacts = (x: PaymentFacts | ShadowResult): x is PaymentFacts => !("status" in x);

async function ensure(db: Db, owner: string | null, kind: string, currency: string): Promise<string> {
  const { data, error } = await db.rpc("krepay_ensure_account", { p_owner: owner, p_kind: kind, p_currency: currency });
  if (error || !data) throw new Error(`ensure account ${kind}: ${error?.message ?? "no id"}`);
  return data as string;
}

async function post(db: Db, entry: JournalEntry, lines: { account_id: string; direction: "debit" | "credit"; amount_minor: number }[]): Promise<string> {
  const { data, error } = await db.rpc("krepay_post_entry", {
    p_idempotency_key: entry.idempotencyKey, p_kind: entry.kind, p_currency: entry.currency, p_lines: lines, p_reverses: null, p_provider_ref: entry.providerRef ?? null,
  });
  if (error || !data) throw new Error(`post entry: ${error?.message ?? "no id"}`);
  return data as string;
}

export async function shadowRecordPayment(db: Db, event: Parameters<typeof paymentFactsFromEvent>[0], mode: "off" | "shadow"): Promise<ShadowResult> {
  if (mode !== "shadow") return { status: "off" };
  try {
    const facts = paymentFactsFromEvent(event);
    if (!isFacts(facts)) return facts;
    const spec = paymentEntrySpec(facts);
    const clearing = await ensure(db, null, spec.debit, spec.currency);
    const payee = await ensure(db, facts.payeeUserId, spec.credit, spec.currency);
    const lines = [{ account_id: clearing, direction: "debit" as const, amount_minor: spec.amountMinor }, { account_id: payee, direction: "credit" as const, amount_minor: spec.amountMinor }];
    const entry: JournalEntry = { idempotencyKey: spec.idempotencyKey, kind: spec.kind, currency: spec.currency, providerRef: spec.providerRef, lines: lines.map((l) => ({ accountId: l.account_id, direction: l.direction, amountMinor: l.amount_minor })) };
    const check = checkEntry(entry);
    if (!check.ok) return { status: "failed", message: `entry refused before posting: ${check.violations.join(",")}` };
    const entryId = await post(db, entry, lines);
    return { status: "recorded", entryId, amountMinor: spec.amountMinor };
  } catch (e) {
    return { status: "failed", message: e instanceof Error ? e.message : String(e) };
  }
}

/** charge.refunded: the provider reports the CUMULATIVE refunded amount; record only what the ledger has not seen yet. */
export async function shadowRecordRefund(db: Db, event: { id: string; type: string; data: { object: Record<string, unknown> } }, mode: "off" | "shadow"): Promise<ShadowResult> {
  if (mode !== "shadow") return { status: "off" };
  if (event.type !== "charge.refunded") return { status: "ignored", reason: "event_type" };
  try {
    const c = event.data.object as { id?: string; payment_intent?: unknown; amount_refunded?: unknown; currency?: unknown };
    const pi = idOf(c.payment_intent);
    const cumulative = c.amount_refunded;
    if (!pi || typeof cumulative !== "number" || !Number.isSafeInteger(cumulative) || cumulative <= 0) return { status: "skipped", reason: "bad_amount" };

    const { data: original } = await db.from("krepay_journal_entries").select("id, currency").eq("kind", "payment").eq("provider_ref", pi).maybeSingle();
    if (!original) return { status: "skipped", reason: "no_original_payment" };
    const currency = typeof c.currency === "string" ? c.currency.toUpperCase() : "";
    if (currency !== original.currency) return { status: "skipped", reason: "currency_mismatch" };

    const { data: lines } = await db.from("krepay_journal_lines").select("account_id, direction, amount_minor").eq("entry_id", original.id);
    const debit = (lines ?? []).find((l: { direction: string }) => l.direction === "debit");
    const credit = (lines ?? []).find((l: { direction: string }) => l.direction === "credit");
    if (!debit || !credit) return { status: "failed", message: "original payment entry has no debit/credit pair" };
    if (cumulative > debit.amount_minor) return { status: "skipped", reason: "refund_exceeds_payment" };

    const { data: already, error: sumErr } = await db.rpc("krepay_refunded_minor", { p_provider_ref: pi });
    if (sumErr) throw new Error(`refunded sum: ${sumErr.message}`);
    const delta = cumulative - Number(already ?? 0);
    if (delta <= 0) return { status: "skipped", reason: "nothing_new" };

    const lineSpecs = [
      { account_id: credit.account_id as string, direction: "debit" as const, amount_minor: delta },
      { account_id: debit.account_id as string, direction: "credit" as const, amount_minor: delta },
    ];
    const entry: JournalEntry = {
      idempotencyKey: `stripe:refund:${c.id ?? pi}:${cumulative}`, kind: "refund", currency, providerRef: pi,
      lines: lineSpecs.map((l) => ({ accountId: l.account_id, direction: l.direction, amountMinor: l.amount_minor })),
    };
    const check = checkEntry(entry);
    if (!check.ok) return { status: "failed", message: `entry refused before posting: ${check.violations.join(",")}` };
    const entryId = await post(db, entry, lineSpecs);
    return { status: "recorded", entryId, amountMinor: delta };
  } catch (e) {
    return { status: "failed", message: e instanceof Error ? e.message : String(e) };
  }
}

/** The one call the webhook makes. Never throws. */
export async function shadowRecordStripeEvent(db: Db, event: { id: string; type: string; data: { object: Record<string, unknown> } }, rawMode: string | undefined | null): Promise<ShadowResult> {
  const mode = ledgerMode(rawMode);
  if (mode === "off") return { status: "off" };
  if (event.type === "charge.refunded") return shadowRecordRefund(db, event, mode);
  return shadowRecordPayment(db, event, mode);
}
