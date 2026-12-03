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
// Tax is neither an asset nor revenue of Kretopia (Paddle remits it), so it never appears. The entry is posted only if the provider's own
// figures add up (earnings + fee + tax = total); otherwise it is skipped and reported, never guessed. Currency is the transaction's.
//
// NOT recorded, and why it matters:
//   * Paddle adjustments (refunds, credits, chargebacks): the live notification destination is not subscribed to adjustment.* (see
//     docs/billing/PADDLE_GO_LIVE_RUNBOOK.md), so a refunded plan payment stays as revenue in the ledger. Reconciliation will not show it either.
//   * payout of Paddle's balance to Kretopia's bank (no event is consumed), conversion to the payout currency (details.payout_totals), invoicing.
//   * Stripe plan subscriptions and paid-circle subscriptions: see docs/KREPAY_2_0_TECHNICAL_AUDIT.md section 12.
//   provider_clearing is shared by every provider in a currency: the entries of this slice are told apart by kind and key prefix (paddle:).

import { checkEntry } from "./ledger.ts";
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
