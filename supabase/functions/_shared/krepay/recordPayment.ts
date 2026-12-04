// Shadow recording of provider payments into the KrePay ledger.
//
// "Shadow" means: the existing payment flow is untouched and always decides the response. This module only OBSERVES a payment the provider
// already confirmed (a signature-verified Stripe event) and writes the matching journal entry. It never throws, never blocks, never changes
// money, and does nothing unless KREPAY_LEDGER_MODE=shadow. If the ledger tables are not there (migration not applied) it reports "failed"
// and the payment goes on.
//
// What it records, and what it deliberately does not:
//   * checkout.session.completed, paid, kind invoice | payment_link:  Dr provider_clearing, Cr payee_settlement   (gross, the provider's amount)
//   * milestone payments, manager-commission transfers:               see recordMilestone.ts
//   * charge.refunded for a payment recorded above:                   the refund is spread over the original credit lines in proportion to
//                                                                     what each still holds, Cr provider_clearing for the new part of the refund
//   * charge.dispute.*:                                               see recordDispute.ts
//   NOT recorded: provider processing fees and dispute fees (not in the event), subscriptions. A payment without a named payee, or a refund without its original payment, is skipped and reported, never guessed.
//   Because coverage is partial, ledger balances are NOT authoritative for any person yet.

import { checkEntry } from "./ledger.ts";
import { allocate, isSupportedCurrency, money } from "./money.ts";
import { ensureAccount, idOf, postEntry, toEntry, type Db, type PostLine } from "./ledgerDb.ts";
import { shadowRecordMilestonePayment, shadowRecordManagerTransfer } from "./recordMilestone.ts";
import { shadowRecordDispute } from "./recordDispute.ts";

export type ShadowResult =
  | { status: "off" }
  | { status: "ignored"; reason: "event_type" | "not_paid" | "kind_not_wired" | "escrow_authorization" | "no_milestone" | "dispute_status" | "credit_not_recorded" | "chargeback_warning_not_recorded" | "no_chargeback_fee" }
  | { status: "skipped"; reason: "no_payee" | "bad_amount" | "unsupported_currency" | "no_original_payment" | "nothing_new" | "refund_exceeds_payment" | "currency_mismatch" | "no_breakdown" | "amount_mismatch" | "manager_unresolved" | "no_manager" | "no_open_chargeback" | "ambiguous_chargeback" }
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

export async function shadowRecordPayment(db: Db, event: Parameters<typeof paymentFactsFromEvent>[0], mode: "off" | "shadow"): Promise<ShadowResult> {
  if (mode !== "shadow") return { status: "off" };
  try {
    const facts = paymentFactsFromEvent(event);
    if (!isFacts(facts)) return facts;
    const spec = paymentEntrySpec(facts);
    const clearing = await ensureAccount(db, null, spec.debit, spec.currency);
    const payee = await ensureAccount(db, facts.payeeUserId, spec.credit, spec.currency);
    const lines: PostLine[] = [{ account_id: clearing, direction: "debit", amount_minor: spec.amountMinor }, { account_id: payee, direction: "credit", amount_minor: spec.amountMinor }];
    const entry = toEntry({ idempotencyKey: spec.idempotencyKey, kind: spec.kind, currency: spec.currency, providerRef: spec.providerRef }, lines);
    const check = checkEntry(entry);
    if (!check.ok) return { status: "failed", message: `entry refused before posting: ${check.violations.join(",")}` };
    const entryId = await postEntry(db, entry, lines);
    return { status: "recorded", entryId, amountMinor: spec.amountMinor };
  } catch (e) {
    return { status: "failed", message: e instanceof Error ? e.message : String(e) };
  }
}

/**
 * charge.refunded: the provider reports the CUMULATIVE refunded amount. Record only what the ledger has not seen, spread over the original
 * credit lines in proportion to what each still holds (so no line is ever refunded beyond its original amount, and a full refund ends at zero).
 */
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
    const debits = (lines ?? []).filter((l: { direction: string }) => l.direction === "debit");
    const credits = (lines ?? []).filter((l: { direction: string }) => l.direction === "credit");
    if (debits.length !== 1 || credits.length < 1) return { status: "failed", message: "original payment entry has an unexpected shape" };
    const clearingId = debits[0].account_id as string;
    if (cumulative > debits[0].amount_minor) return { status: "skipped", reason: "refund_exceeds_payment" };

    const { data: already, error: sumErr } = await db.rpc("krepay_refunded_minor", { p_provider_ref: pi });
    if (sumErr) throw new Error(`refunded sum: ${sumErr.message}`);
    const delta = cumulative - Number(already ?? 0);
    if (delta <= 0) return { status: "skipped", reason: "nothing_new" };

    const { data: byAccount, error: byErr } = await db.rpc("krepay_refunded_by_account", { p_provider_ref: pi });
    if (byErr) throw new Error(`refunded by account: ${byErr.message}`);
    const refunded = new Map<string, number>((byAccount ?? []).map((r: { account_id: string; amount_minor: number | string }) => [r.account_id, Number(r.amount_minor)]));
    const remaining = credits.map((l: { account_id: string; amount_minor: number }) => ({ account_id: l.account_id as string, rem: l.amount_minor - (refunded.get(l.account_id) ?? 0) })).filter((r: { rem: number }) => r.rem > 0);
    const remTotal = remaining.reduce((t: number, r: { rem: number }) => t + r.rem, 0);
    if (delta > remTotal) return { status: "skipped", reason: "refund_exceeds_payment" };

    const parts = allocate(money(delta, currency), remaining.map((r: { rem: number }) => r.rem));
    const lineSpecs: PostLine[] = [
      ...remaining.map((r: { account_id: string }, i: number) => ({ account_id: r.account_id, direction: "debit" as const, amount_minor: parts[i].amountMinor })).filter((l: PostLine) => l.amount_minor > 0),
      { account_id: clearingId, direction: "credit", amount_minor: delta },
    ];
    const entry = toEntry({ idempotencyKey: `stripe:refund:${c.id ?? pi}:${cumulative}`, kind: "refund", currency, providerRef: pi }, lineSpecs);
    const check = checkEntry(entry);
    if (!check.ok) return { status: "failed", message: `entry refused before posting: ${check.violations.join(",")}` };
    const entryId = await postEntry(db, entry, lineSpecs);
    return { status: "recorded", entryId, amountMinor: delta };
  } catch (e) {
    return { status: "failed", message: e instanceof Error ? e.message : String(e) };
  }
}

/** The one call the webhook makes. Never throws. */
export async function shadowRecordStripeEvent(db: Db, event: { id: string; type: string; data: { object: Record<string, unknown> } }, rawMode: string | undefined | null): Promise<ShadowResult> {
  const mode = ledgerMode(rawMode);
  if (mode === "off") return { status: "off" };
  try {
    if (event.type === "charge.refunded") return await shadowRecordRefund(db, event, mode);
    if (event.type.startsWith("charge.dispute.")) return await shadowRecordDispute(db, event, mode);
    if (event.type === "transfer.created") return await shadowRecordManagerTransfer(db, event);
    if (event.type === "payment_intent.succeeded") return await shadowRecordMilestonePayment(db, event);
    if (event.type === "checkout.session.completed") {
      const kind = (event.data.object as { metadata?: Record<string, string> | null }).metadata?.kind;
      if (kind === "milestone") return await shadowRecordMilestonePayment(db, event);
    }
    return await shadowRecordPayment(db, event, mode);
  } catch (e) {
    return { status: "failed", message: e instanceof Error ? e.message : String(e) };
  }
}
