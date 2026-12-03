// Shadow recording of creator cash-outs (Stripe payouts from a creator's own connected account to their bank) into the KrePay ledger.
// Same contract as recordPayment.ts: observe only, never throw, never change money or the response, nothing unless KREPAY_LEDGER_MODE=shadow.
//
// What the code does (read, not assumed):
//   * wallet-payout creates a Stripe payout ON THE CREATOR'S CONNECTED ACCOUNT (stripeAccount: creator_wallets.stripe_account_id). It is the
//     creator's own Stripe balance leaving for their bank; the platform does not move it. The row it writes (creator_payouts) starts as
//     pending/in_transit, and stripe-wallet-webhook updates its status from payout.* events.
//   * a payout is final only at payout.paid. payout.failed can follow a payout that already went out (a bank return): the money is back on the
//     connected account.
//
// Recorded, from the signature-verified event, at the point the money is final:
//   payout.paid:    Dr payee_settlement (creator) / Cr provider_clearing   key stripe:payout:<payout id>:paid
//   payout.failed:  only when a paid entry exists for that payout: its exact mirror (a reversal)   key stripe:payout:<payout id>:failed
// The creator is found from the connected account on the event (creator_wallets.stripe_account_id), never from the payload's own claims.
//
// NOT recorded, and why it matters:
//   * pending / in_transit (not final), a payout of the platform's own balance (no connected account on the event), a payout from an account
//     with no creator_wallets row.
//   * HOW the connected balance was funded. Only destination charges (invoice, payment link) credit payee_settlement; manager commissions,
//     ThriveFund tranches, direct charges and anything before the ledger existed also fill that balance but are invisible here. A payout can
//     therefore take payee_settlement below zero. That is not refused (the kind is not a non-negative one on purpose, the money really left):
//     it is the visible measure of what the ledger cannot see. Reconcile with krepay_payout_reconciliation().

import { checkEntry, reversalOf } from "./ledger.ts";
import { isSupportedCurrency } from "./money.ts";
import { ensureAccount, postEntry, toEntry, type Db, type PostLine } from "./ledgerDb.ts";
import { ledgerMode, type ShadowResult } from "./recordPayment.ts";

type StripeEventLike = { id: string; type: string; account?: string | null; data: { object: Record<string, unknown> } };

const fail = (e: unknown): ShadowResult => ({ status: "failed", message: e instanceof Error ? e.message : String(e) });

async function creatorOf(db: Db, connectedAccount: unknown): Promise<string | null> {
  if (typeof connectedAccount !== "string" || !connectedAccount) return null;
  const { data, error } = await db.from("creator_wallets").select("user_id").eq("stripe_account_id", connectedAccount).maybeSingle();
  if (error) throw new Error(`creator lookup: ${error.message}`);
  return typeof data?.user_id === "string" && data.user_id ? data.user_id : null;
}

export async function shadowRecordPayout(db: Db, event: StripeEventLike, rawMode: string | undefined | null): Promise<ShadowResult> {
  if (ledgerMode(rawMode) !== "shadow") return { status: "off" };
  try {
    if (event.type !== "payout.paid" && event.type !== "payout.failed") return { status: "ignored", reason: "event_type" };
    const p = event.data.object as { id?: unknown; amount?: unknown; currency?: unknown; status?: unknown };
    const payoutId = typeof p.id === "string" ? p.id : "";
    if (!payoutId) return { status: "skipped", reason: "bad_amount" };

    if (event.type === "payout.failed") return await reversePaidPayout(db, payoutId);

    if (p.status !== "paid") return { status: "ignored", reason: "not_paid" };
    const amount = p.amount;
    if (typeof amount !== "number" || !Number.isSafeInteger(amount) || amount <= 0) return { status: "skipped", reason: "bad_amount" };
    const currency = typeof p.currency === "string" ? p.currency.toUpperCase() : "";
    if (!isSupportedCurrency(currency)) return { status: "skipped", reason: "unsupported_currency" };
    const userId = await creatorOf(db, event.account);
    if (!userId) return { status: "skipped", reason: "no_payee" };

    const lines: PostLine[] = [
      { account_id: await ensureAccount(db, userId, "payee_settlement", currency), direction: "debit", amount_minor: amount },
      { account_id: await ensureAccount(db, null, "provider_clearing", currency), direction: "credit", amount_minor: amount },
    ];
    const entry = toEntry({ idempotencyKey: `stripe:payout:${payoutId}:paid`, kind: "payout", currency, providerRef: payoutId }, lines);
    const check = checkEntry(entry);
    if (!check.ok) return { status: "failed", message: `entry refused before posting: ${check.violations.join(",")}` };
    return { status: "recorded", entryId: await postEntry(db, entry, lines), amountMinor: amount };
  } catch (e) {
    return fail(e);
  }
}

/** A payout that failed AFTER it was recorded as paid (bank return): post the exact mirror of what was recorded. A payout that never paid has nothing to undo. */
async function reversePaidPayout(db: Db, payoutId: string): Promise<ShadowResult> {
  const { data: original, error } = await db.from("krepay_journal_entries").select("id, currency").eq("kind", "payout").eq("provider_ref", payoutId).maybeSingle();
  if (error) throw new Error(`original payout lookup: ${error.message}`);
  if (!original) return { status: "skipped", reason: "no_original_payment" };
  const { data: rows } = await db.from("krepay_journal_lines").select("account_id, direction, amount_minor").eq("entry_id", original.id);
  const lines = (rows ?? []) as PostLine[];
  if (lines.length !== 2) return { status: "failed", message: "original payout entry has an unexpected shape" };
  const mirrored = reversalOf({ ...toEntry({ idempotencyKey: `stripe:payout:${payoutId}:paid`, kind: "payout", currency: original.currency, providerRef: payoutId }, lines), id: original.id as string }, `stripe:payout:${payoutId}:failed`);
  const reversalLines: PostLine[] = mirrored.lines.map((l) => ({ account_id: l.accountId, direction: l.direction, amount_minor: l.amountMinor }));
  const check = checkEntry(mirrored);
  if (!check.ok) return { status: "failed", message: `entry refused before posting: ${check.violations.join(",")}` };
  const { data, error: postErr } = await db.rpc("krepay_post_entry", {
    p_idempotency_key: mirrored.idempotencyKey, p_kind: mirrored.kind, p_currency: mirrored.currency, p_lines: reversalLines, p_reverses: original.id, p_provider_ref: payoutId,
  });
  if (postErr || !data) throw new Error(`post reversal: ${postErr?.message ?? "no id"}`);
  return { status: "recorded", entryId: data as string, amountMinor: reversalLines[0].amount_minor };
}
