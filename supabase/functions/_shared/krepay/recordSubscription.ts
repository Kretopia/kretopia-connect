// Shadow recording of Kretopia plan payments collected by PADDLE into the KrePay ledger. Same contract as recordPayment.ts: observe only,
// never throw, never change money or the response, nothing unless KREPAY_LEDGER_MODE=shadow.
//
// What the code does (read, not assumed):
//   * paddle-webhook (signature-verified, event id claimed in paddle_webhook_events) treats `transaction.completed` as a RECEIPT: it changes no
//     entitlement (that is the subscription.* events' job) and kept no amount anywhere except the raw payload in the event ledger.
//   * Paddle is the merchant of record: it collects the buyer's payment, accounts for the tax, takes its fee and pays Kretopia the remainder.
//     The transaction payload carries the breakdown in `details.totals` (minor-unit strings): subtotal, discount, tax, total, fee, earnings.
//
// Recorded when a transaction completes (kind subscription_payment, key paddle:txn:<id>:completed, provider_ref the transaction id):
//   Dr provider_clearing  earnings   what Paddle owes Kretopia
//   Dr provider_fees      fee        Paddle's fee (the first provider fee any slice records)
//   Cr platform_revenue   earnings + fee   revenue net of tax and discount
//
// REFUNDS (adjustment.created / adjustment.updated, action refund). The live notification destination must be subscribed to adjustment.* (see
// docs/billing/PADDLE_GO_LIVE_RUNBOOK.md): until then no refund reaches this code and a refunded plan payment stays as revenue in the ledger.
// Recorded when the adjustment is APPROVED (one entry per adjustment, key paddle:adj:<id>:approved, kind subscription_refund, provider_ref the
// original transaction id): the mirror of the payment's arithmetic, in the adjustment's own figures:
//   Dr platform_revenue earnings + fee   /   Cr provider_clearing earnings   +   Cr provider_fees fee
// Only if the original payment is in the ledger, the currency is the same, the figures add up (earnings + fee + tax = total), Paddle retains no fee
// on the refund (retained_fee absent or 0: the fee semantics would be a guess) and the refunds so far do not exceed the payment's revenue.
// status reversed (a refund that did not go through): the exact mirror of the approved entry. Pending or rejected adjustments post nothing.
//
// Tax is neither an asset nor revenue of Kretopia (Paddle remits it), so it never appears. The entry is posted only if the provider's own
// figures add up (earnings + fee + tax = total); otherwise it is skipped and reported, never guessed. Currency is the transaction's.
//
// CHARGEBACKS (adjustment action chargeback / chargeback_reverse). Paddle, as merchant of record, creates a chargeback adjustment by itself
// "when a customer successfully disputes a charge" and describes it as the disputed amount being refunded; its totals carry the same fields as a
// refund's (earnings, fee, tax, total), so it is recorded with the SAME arithmetic, under its own kind subscription_chargeback:
//   Dr platform_revenue earnings + fee   /   Cr provider_clearing earnings   +   Cr provider_fees fee      (key paddle:adj:<id>:approved)
// and it counts toward the same ceiling as refunds (revenue given back never exceeds the payment). Same fail-closed checks as refunds, and only for
// status approved: the documentation does not name the initial status of a chargeback, so any other status posts nothing.
// Reversal: Paddle documents status reversed on the chargeback when a chargeback_reverse is created, and chargeback_reverse as the return of "the
// amount held" when Paddle contests successfully. Either signal mirrors the recorded chargeback exactly once (same key paddle:adj:<id>:reversed). A
// chargeback_reverse names no chargeback, so it is matched by transaction, currency and revenue against the recorded chargebacks still open: exactly
// one match mirrors it, none or several post nothing (no_open_chargeback / ambiguous_chargeback).
// CHARGEBACK FEE (payout_totals.chargeback_fee, read ONLY for action chargeback with status approved). The documentation describes payout_totals as
// "how this adjustment affects your payout balance" and the field as "chargeback fees incurred for this adjustment": `amount` is the fee in the PAYOUT
// currency (payout_totals.currency_code), `original` the fee before conversion (null when it is already in the payout currency). Recorded as its own
// entry, independent of the revenue entry above (kind subscription_chargeback_fee, key paddle:adj:<id>:chargeback_fee, provider_ref the transaction):
//   Dr provider_fees  amount   /   Cr provider_clearing  amount        (in the payout currency: what Paddle deducts)
// Assumed, not documented: that it is separate from totals.fee / retained_fee (the adjustment reports list it as its own column, and
// payout_totals.fee and chargeback_fee are sibling fields), and that Paddle deducts it from what it owes Kretopia. NOT reversed when the chargeback is
// reversed: the documentation does not say the fee is returned, and the cost was incurred; the reconciliation reports kept_after_reversal.
// The documentation also shows a non-zero chargeback_fee on a REFUND example, against its own description: the field is therefore never read for
// any action but chargeback.
// NOT posted: chargeback_warning and chargeback_warning_reverse (the documentation calls them early warnings and does not say whether money moves).
//
// NOT recorded, and why it matters:
//   * Paddle CREDITS (adjustment action credit / credit_reverse): deliberately posted as nothing. Paddle's documentation says a credit reduces the
//     amount due "without returning funds" and exists only for manually-collected transactions (invoices), needs no approval, and never says
//     whether the merchant's balance falls when it is created or when it is applied, nor what credit_reverse or totals.fee / earnings mean for it.
//     createTransaction (paddleApi.ts) only creates collection_mode "automatic" transactions, so the documented flow cannot produce one on a
//     plan payment. Any posting rule would be a guess about money: it waits for a real captured event and a decision (audit section 14).
//     Reported as ignored / credit_not_recorded; krepay_subscription_credit_watch() lists what the event ledger holds.
//   * payout of Paddle's balance to Kretopia's bank (no event is consumed), conversion to the payout currency (details.payout_totals), invoicing.
//   * Stripe plan subscriptions and paid-circle subscriptions: see docs/KREPAY_2_0_TECHNICAL_AUDIT.md section 12.
//   provider_clearing is shared by every provider in a currency: the entries of this slice are told apart by kind and key prefix (paddle:).

import { checkEntry, reversalOf } from "./ledger.ts";
import { isSupportedCurrency } from "./money.ts";
import { ensureAccount, postEntry, toEntry, type Db, type PostLine } from "./ledgerDb.ts";
import { ledgerMode, type ShadowResult } from "./recordPayment.ts";

type PaddleEventLike = { event_id: string; event_type: string; data: Record<string, unknown> };

/** A Paddle amount: a non-negative integer in minor units, sent as a string. Anything else is not trusted. */
function minor(x: unknown): number | null {
  if (typeof x === "number") return Number.isSafeInteger(x) && x >= 0 ? x : null;
  if (typeof x === "string" && /^\d{1,15}$/.test(x)) { const n = Number(x); return Number.isSafeInteger(n) ? n : null; }
  return null;
}

export async function shadowRecordPaddleTransaction(db: Db, event: PaddleEventLike, rawMode: string | undefined | null): Promise<ShadowResult> {
  if (ledgerMode(rawMode) !== "shadow") return { status: "off" };
  try {
    if (event.event_type !== "transaction.completed") return { status: "ignored", reason: "event_type" };
    const d = event.data as { id?: unknown; status?: unknown; currency_code?: unknown; details?: { totals?: Record<string, unknown> } };
    const txnId = typeof d.id === "string" && d.id ? d.id : "";
    if (!txnId) return { status: "skipped", reason: "bad_amount" };
    if (d.status !== undefined && d.status !== "completed") return { status: "ignored", reason: "not_paid" };

    const t = d.details?.totals;
    if (!t) return { status: "skipped", reason: "no_breakdown" };
    const currency = typeof t.currency_code === "string" ? t.currency_code.toUpperCase() : typeof d.currency_code === "string" ? d.currency_code.toUpperCase() : "";
    if (typeof d.currency_code === "string" && typeof t.currency_code === "string" && d.currency_code.toUpperCase() !== t.currency_code.toUpperCase()) return { status: "skipped", reason: "currency_mismatch" };
    if (!isSupportedCurrency(currency)) return { status: "skipped", reason: "unsupported_currency" };

    const earnings = minor(t.earnings), fee = minor(t.fee), tax = minor(t.tax), total = minor(t.total);
    if (earnings === null || fee === null || tax === null || total === null) return { status: "skipped", reason: "no_breakdown" };
    if (earnings + fee + tax !== total) return { status: "skipped", reason: "amount_mismatch" }; // never post figures that are not the provider's own total
    if (earnings === 0 && fee === 0) return { status: "skipped", reason: "bad_amount" }; // a fully discounted or free transaction

    const lines: PostLine[] = [
      ...(earnings > 0 ? [{ account_id: await ensureAccount(db, null, "provider_clearing", currency), direction: "debit" as const, amount_minor: earnings }] : []),
      ...(fee > 0 ? [{ account_id: await ensureAccount(db, null, "provider_fees", currency), direction: "debit" as const, amount_minor: fee }] : []),
      { account_id: await ensureAccount(db, null, "platform_revenue", currency), direction: "credit", amount_minor: earnings + fee },
    ];
    const entry = toEntry({ idempotencyKey: `paddle:txn:${txnId}:completed`, kind: "subscription_payment", currency, providerRef: txnId }, lines);
    const check = checkEntry(entry);
    if (!check.ok) return { status: "failed", message: `entry refused before posting: ${check.violations.join(",")}` };
    return { status: "recorded", entryId: await postEntry(db, entry, lines), amountMinor: earnings + fee };
  } catch (e) {
    return { status: "failed", message: e instanceof Error ? e.message : String(e) };
  }
}

// ---- refunds and chargebacks -----------------------------------------------------------------------------------------------------------
const approvedKey = (adjustmentId: string) => `paddle:adj:${adjustmentId}:approved`;
const reversedKey = (adjustmentId: string) => `paddle:adj:${adjustmentId}:reversed`;
/** One ledger kind per adjustment action that gives revenue back. */
const ADJUSTMENT_KIND: Record<string, string> = { refund: "subscription_refund", chargeback: "subscription_chargeback" };

type AdjustmentLike = { id?: unknown; action?: unknown; status?: unknown; transaction_id?: unknown; currency_code?: unknown; totals?: Record<string, unknown> };
type Figures = { txnId: string; currency: string; earnings: number; fee: number; revenue: number };

/** The adjustment's own figures, or the reason they are not trusted. Shared by refunds and chargebacks. */
function adjustmentFigures(a: AdjustmentLike): Figures | ShadowResult {
  const txnId = typeof a.transaction_id === "string" && a.transaction_id ? a.transaction_id : "";
  if (!txnId) return { status: "skipped", reason: "no_original_payment" };
  const t = a.totals;
  if (!t) return { status: "skipped", reason: "no_breakdown" };
  const currency = typeof t.currency_code === "string" ? t.currency_code.toUpperCase() : typeof a.currency_code === "string" ? a.currency_code.toUpperCase() : "";
  if (typeof a.currency_code === "string" && typeof t.currency_code === "string" && a.currency_code.toUpperCase() !== t.currency_code.toUpperCase()) return { status: "skipped", reason: "currency_mismatch" };
  if (!isSupportedCurrency(currency)) return { status: "skipped", reason: "unsupported_currency" };
  const earnings = minor(t.earnings), fee = minor(t.fee), tax = minor(t.tax), total = minor(t.total);
  if (earnings === null || fee === null || tax === null || total === null) return { status: "skipped", reason: "no_breakdown" };
  if (earnings + fee + tax !== total) return { status: "skipped", reason: "amount_mismatch" };
  if (t.retained_fee !== undefined && t.retained_fee !== null && minor(t.retained_fee) !== 0) return { status: "skipped", reason: "no_breakdown" }; // fee kept by Paddle: not guessed
  if (earnings + fee === 0) return { status: "skipped", reason: "bad_amount" };
  return { txnId, currency, earnings, fee, revenue: earnings + fee };
}

export async function shadowRecordPaddleAdjustment(db: Db, event: PaddleEventLike, rawMode: string | undefined | null): Promise<ShadowResult> {
  if (ledgerMode(rawMode) !== "shadow") return { status: "off" };
  try {
    if (event.event_type !== "adjustment.created" && event.event_type !== "adjustment.updated") return { status: "ignored", reason: "event_type" };
    const a = event.data as AdjustmentLike;
    const adjustmentId = typeof a.id === "string" && a.id ? a.id : "";
    if (!adjustmentId) return { status: "skipped", reason: "bad_amount" };
    const action = typeof a.action === "string" ? a.action : "";
    // A credit posts nothing, on purpose (see the header): Paddle's documentation does not say whether it lowers what Paddle owes Kretopia,
    // and it only exists on manually-collected invoices while Kretopia creates automatic transactions. Reported distinctly so it is never silent.
    if (action === "credit" || action === "credit_reverse") return { status: "ignored", reason: "credit_not_recorded" };
    if (action === "chargeback_warning" || action === "chargeback_warning_reverse") return { status: "ignored", reason: "chargeback_warning_not_recorded" };
    if (action === "chargeback_reverse") {
      if (a.status !== "approved") return { status: "ignored", reason: "not_paid" };
      const f = adjustmentFigures(a);
      return "status" in f ? f : await reverseOpenChargeback(db, f);
    }
    const kind = ADJUSTMENT_KIND[action];
    if (!kind) return { status: "ignored", reason: "kind_not_wired" };
    if (a.status === "reversed") return await reverseRefund(db, adjustmentId);
    if (a.status !== "approved") return { status: "ignored", reason: "not_paid" };
    const f = adjustmentFigures(a);
    if ("status" in f) return f;
    const { txnId, currency, earnings, fee, revenue } = f;

    const { data: original, error } = await db.from("krepay_journal_entries").select("id, currency").eq("kind", "subscription_payment").eq("provider_ref", txnId).maybeSingle();
    if (error) throw new Error(`original payment lookup: ${error.message}`);
    if (!original) return { status: "skipped", reason: "no_original_payment" };
    if (original.currency !== currency) return { status: "skipped", reason: "currency_mismatch" };
    const { data: lines } = await db.from("krepay_journal_lines").select("account_id, direction, amount_minor").eq("entry_id", original.id);
    const paidRevenue = (lines ?? []).filter((l: { direction: string }) => l.direction === "credit").reduce((n: number, l: { amount_minor: number }) => n + l.amount_minor, 0);
    const { data: already, error: sumErr } = await db.rpc("krepay_subscription_refunded_revenue", { p_transaction_id: txnId });
    if (sumErr) throw new Error(`refunded revenue: ${sumErr.message}`);
    const knownBefore = await db.from("krepay_journal_entries").select("id").eq("idempotency_key", approvedKey(adjustmentId)).maybeSingle();
    if (!knownBefore.data && Number(already ?? 0) + revenue > paidRevenue) return { status: "skipped", reason: "refund_exceeds_payment" };

    const specs: PostLine[] = [
      { account_id: await ensureAccount(db, null, "platform_revenue", currency), direction: "debit", amount_minor: revenue },
      ...(earnings > 0 ? [{ account_id: await ensureAccount(db, null, "provider_clearing", currency), direction: "credit" as const, amount_minor: earnings }] : []),
      ...(fee > 0 ? [{ account_id: await ensureAccount(db, null, "provider_fees", currency), direction: "credit" as const, amount_minor: fee }] : []),
    ];
    const entry = toEntry({ idempotencyKey: approvedKey(adjustmentId), kind, currency, providerRef: txnId }, specs);
    const check = checkEntry(entry);
    if (!check.ok) return { status: "failed", message: `entry refused before posting: ${check.violations.join(",")}` };
    return { status: "recorded", entryId: await postEntry(db, entry, specs), amountMinor: revenue };
  } catch (e) {
    return { status: "failed", message: e instanceof Error ? e.message : String(e) };
  }
}

/** An adjustment Paddle later reports as reversed: post the exact mirror of what was recorded as approved. Nothing recorded, nothing to undo. */
async function reverseRefund(db: Db, adjustmentId: string): Promise<ShadowResult> {
  const { data: original, error } = await db.from("krepay_journal_entries").select("id, currency, provider_ref, kind").eq("idempotency_key", approvedKey(adjustmentId)).maybeSingle();
  if (error) throw new Error(`approved adjustment lookup: ${error.message}`);
  if (!original) return { status: "skipped", reason: "no_original_payment" };
  const { data: rows } = await db.from("krepay_journal_lines").select("account_id, direction, amount_minor").eq("entry_id", original.id);
  const lines = (rows ?? []) as PostLine[];
  if (lines.length < 2) return { status: "failed", message: "approved adjustment entry has an unexpected shape" };
  const mirrored = reversalOf({ ...toEntry({ idempotencyKey: approvedKey(adjustmentId), kind: original.kind as string, currency: original.currency as string, providerRef: (original.provider_ref as string | null) ?? null }, lines), id: original.id as string }, reversedKey(adjustmentId));
  const specs: PostLine[] = mirrored.lines.map((l) => ({ account_id: l.accountId, direction: l.direction, amount_minor: l.amountMinor }));
  const check = checkEntry(mirrored);
  if (!check.ok) return { status: "failed", message: `entry refused before posting: ${check.violations.join(",")}` };
  const { data, error: postErr } = await db.rpc("krepay_post_entry", {
    p_idempotency_key: mirrored.idempotencyKey, p_kind: mirrored.kind, p_currency: mirrored.currency, p_lines: specs, p_reverses: original.id, p_provider_ref: mirrored.providerRef ?? null,
  });
  if (postErr || !data) throw new Error(`post adjustment reversal: ${postErr?.message ?? "no id"}`);
  return { status: "recorded", entryId: data as string, amountMinor: specs.filter((l) => l.direction === "debit").reduce((n, l) => n + l.amount_minor, 0) };
}

/** A chargeback_reverse names no chargeback: it mirrors the ONE open recorded chargeback of that transaction, currency and revenue. Otherwise nothing. */
async function reverseOpenChargeback(db: Db, f: Figures): Promise<ShadowResult> {
  const { data, error } = await db.rpc("krepay_open_subscription_chargebacks", { p_transaction_id: f.txnId });
  if (error) throw new Error(`open chargebacks: ${error.message}`);
  const open = ((data ?? []) as { idempotency_key: string; currency: string; revenue_minor: number | string }[]).filter((r) => r.currency === f.currency && Number(r.revenue_minor) === f.revenue);
  if (open.length === 0) return { status: "skipped", reason: "no_open_chargeback" };
  if (open.length > 1) return { status: "skipped", reason: "ambiguous_chargeback" };
  const m = /^paddle:adj:(.+):approved$/.exec(open[0].idempotency_key);
  if (!m) return { status: "failed", message: "open chargeback entry has an unexpected key" };
  return reverseRefund(db, m[1]);
}

/**
 * The chargeback fee Paddle reports for an approved chargeback, as its own entry in the payout currency. Independent of the revenue entry: the fee
 * is a cost whether or not the revenue could be recorded. Never throws; one entry per adjustment (a replay returns the same entry).
 */
export async function shadowRecordPaddleChargebackFee(db: Db, event: PaddleEventLike, rawMode: string | undefined | null): Promise<ShadowResult> {
  if (ledgerMode(rawMode) !== "shadow") return { status: "off" };
  try {
    if (event.event_type !== "adjustment.created" && event.event_type !== "adjustment.updated") return { status: "ignored", reason: "event_type" };
    const a = event.data as AdjustmentLike & { payout_totals?: { currency_code?: unknown; chargeback_fee?: { amount?: unknown; original?: unknown } | null } | null };
    if (a.action !== "chargeback") return { status: "ignored", reason: "kind_not_wired" };
    if (a.status !== "approved") return { status: "ignored", reason: "not_paid" };
    const adjustmentId = typeof a.id === "string" && a.id ? a.id : "";
    const txnId = typeof a.transaction_id === "string" && a.transaction_id ? a.transaction_id : "";
    if (!adjustmentId || !txnId) return { status: "skipped", reason: "no_original_payment" };
    const cf = a.payout_totals?.chargeback_fee;
    if (!cf || typeof cf !== "object" || cf.amount === undefined || cf.amount === null) return { status: "ignored", reason: "no_chargeback_fee" };
    const amount = minor(cf.amount);
    if (amount === null) return { status: "skipped", reason: "bad_amount" };
    if (amount === 0) return { status: "ignored", reason: "no_chargeback_fee" };
    const currency = typeof a.payout_totals?.currency_code === "string" ? a.payout_totals.currency_code.toUpperCase() : "";
    if (!currency) return { status: "skipped", reason: "no_breakdown" };
    if (!isSupportedCurrency(currency)) return { status: "skipped", reason: "unsupported_currency" };
    // `original` is null or the fee before conversion; when present it must be well formed, otherwise the payload is not the documented shape
    if (cf.original !== null && cf.original !== undefined) {
      const o = cf.original as { amount?: unknown; currency_code?: unknown };
      if (typeof o !== "object" || minor(o.amount) === null || typeof o.currency_code !== "string") return { status: "skipped", reason: "no_breakdown" };
    }
    const specs: PostLine[] = [
      { account_id: await ensureAccount(db, null, "provider_fees", currency), direction: "debit", amount_minor: amount },
      { account_id: await ensureAccount(db, null, "provider_clearing", currency), direction: "credit", amount_minor: amount },
    ];
    const entry = toEntry({ idempotencyKey: `paddle:adj:${adjustmentId}:chargeback_fee`, kind: "subscription_chargeback_fee", currency, providerRef: txnId }, specs);
    const check = checkEntry(entry);
    if (!check.ok) return { status: "failed", message: `entry refused before posting: ${check.violations.join(",")}` };
    return { status: "recorded", entryId: await postEntry(db, entry, specs), amountMinor: amount };
  } catch (e) {
    return { status: "failed", message: e instanceof Error ? e.message : String(e) };
  }
}

/** Everything the Paddle webhook records for one event, in order. Never throws. Only an approved chargeback has a second result (its fee). */
export async function shadowRecordPaddleEvents(db: Db, event: PaddleEventLike, rawMode: string | undefined | null): Promise<ShadowResult[]> {
  if (ledgerMode(rawMode) !== "shadow") return [{ status: "off" }];
  if (!event.event_type.startsWith("adjustment.")) return [await shadowRecordPaddleTransaction(db, event, rawMode)];
  const main = await shadowRecordPaddleAdjustment(db, event, rawMode);
  const a = event.data as { action?: unknown; status?: unknown };
  return a.action === "chargeback" && a.status === "approved" ? [main, await shadowRecordPaddleChargebackFee(db, event, rawMode)] : [main];
}

/** The main result of an event (the transaction or the revenue entry); the webhook uses shadowRecordPaddleEvents to see the fee as well. */
export async function shadowRecordPaddleEvent(db: Db, event: PaddleEventLike, rawMode: string | undefined | null): Promise<ShadowResult> {
  return (await shadowRecordPaddleEvents(db, event, rawMode))[0];
}
