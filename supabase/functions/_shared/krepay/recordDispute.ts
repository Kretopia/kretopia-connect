// Shadow recording of card disputes (chargebacks) into the KrePay ledger. Same contract as recordPayment.ts: observe only, never throw, never
// change money or the response, nothing unless KREPAY_LEDGER_MODE=shadow (the dispatcher passes the mode).
//
// What the code does today (read, not assumed): stripe-marketplace-webhook receives charge.dispute.created and ONLY raises a high-priority
// notification ("Payment disputed — needs review"). It changes no milestone, no invoice, no balance, and does not reverse any transfer to a payee.
// So a dispute is, in the application, an alert; in Stripe it is money leaving the platform's balance.
//
// What Stripe does (from its dispute lifecycle, not verifiable from this repository): when a card dispute opens, the disputed amount (and a
// dispute fee) is withdrawn from the platform's balance. A win returns the amount (funds_reinstated, closed/won); a loss keeps it withdrawn
// (closed/lost). An inquiry (status warning_*) moves no money.
//
// Recorded (platform level only: no payee balance is touched, because the application does not touch it either):
//   money withdrawn   (charge.dispute.created WITH a negative balance transaction in the payload, or charge.dispute.funds_withdrawn)
//                     Dr dispute_holds / Cr provider_clearing      key stripe:dispute:<id>:withdrawn   kind dispute_withdrawal
//   won / reinstated  (charge.dispute.closed status won, or funds_reinstated): the exact mirror of the withdrawal   key stripe:dispute:<id>:reinstated
//   lost              (charge.dispute.closed status lost): Dr dispute_losses / Cr dispute_holds      key stripe:dispute:<id>:lost   kind dispute_loss
// provider_ref of every entry is the payment intent, so a dispute is traceable to the payment it came from. Only a dispute on a payment the
// ledger recorded (kind payment) is posted; anything else is skipped and reported, never guessed.
//
// NOT recorded: the dispute FEE (provider fees are not recorded anywhere yet), disputes of wallet top-ups (their entry is a wallet_topup, the
// application does not reduce the wallet either), who bears a lost dispute (the platform, or the payee if a transfer is reversed: an operator
// decision the application has never made, so dispute_losses stays unallocated), evidence submission.

import { checkEntry, reversalOf } from "./ledger.ts";
import { isSupportedCurrency } from "./money.ts";
import { ensureAccount, idOf, postEntry, toEntry, type Db, type PostLine } from "./ledgerDb.ts";
import type { ShadowResult } from "./recordPayment.ts";

type StripeEventLike = { id: string; type: string; data: { object: Record<string, unknown> } };
const fail = (e: unknown): ShadowResult => ({ status: "failed", message: e instanceof Error ? e.message : String(e) });
const keyOf = (disputeId: string, step: "withdrawn" | "reinstated" | "lost") => `stripe:dispute:${disputeId}:${step}`;

/** Has the payload evidence that money actually left? A negative balance transaction is the withdrawal. */
const hasWithdrawal = (d: { balance_transactions?: unknown }): boolean =>
  Array.isArray(d.balance_transactions) && d.balance_transactions.some((b) => typeof (b as { amount?: unknown })?.amount === "number" && (b as { amount: number }).amount < 0);

export async function shadowRecordDispute(db: Db, event: StripeEventLike, mode: "off" | "shadow"): Promise<ShadowResult> {
  if (mode !== "shadow") return { status: "off" };
  try {
    const d = event.data.object as { id?: unknown; amount?: unknown; currency?: unknown; status?: unknown; payment_intent?: unknown; balance_transactions?: unknown };
    const disputeId = typeof d.id === "string" ? d.id : "";
    if (!disputeId) return { status: "skipped", reason: "bad_amount" };
    const status = typeof d.status === "string" ? d.status : "";

    switch (event.type) {
      case "charge.dispute.created":
      case "charge.dispute.funds_withdrawn": {
        if (status.startsWith("warning_")) return { status: "ignored", reason: "dispute_status" }; // an inquiry moves no money
        if (event.type === "charge.dispute.created" && !hasWithdrawal(d)) return { status: "ignored", reason: "dispute_status" }; // wait for funds_withdrawn
        return await withdraw(db, disputeId, d);
      }
      case "charge.dispute.funds_reinstated":
        return await reinstate(db, disputeId);
      case "charge.dispute.closed":
        if (status === "won") return await reinstate(db, disputeId);
        if (status === "lost") return await lose(db, disputeId);
        return { status: "ignored", reason: "dispute_status" };
      default:
        return { status: "ignored", reason: "event_type" };
    }
  } catch (e) {
    return fail(e);
  }
}

async function withdraw(db: Db, disputeId: string, d: { amount?: unknown; currency?: unknown; payment_intent?: unknown }): Promise<ShadowResult> {
  const amount = d.amount;
  if (typeof amount !== "number" || !Number.isSafeInteger(amount) || amount <= 0) return { status: "skipped", reason: "bad_amount" };
  const currency = typeof d.currency === "string" ? d.currency.toUpperCase() : "";
  if (!isSupportedCurrency(currency)) return { status: "skipped", reason: "unsupported_currency" };
  const pi = idOf(d.payment_intent);
  if (!pi) return { status: "skipped", reason: "no_original_payment" };

  const { data: original, error } = await db.from("krepay_journal_entries").select("id, currency").eq("kind", "payment").eq("provider_ref", pi).maybeSingle();
  if (error) throw new Error(`original payment lookup: ${error.message}`);
  if (!original) return { status: "skipped", reason: "no_original_payment" };
  if (original.currency !== currency) return { status: "skipped", reason: "currency_mismatch" };
  const { data: lines } = await db.from("krepay_journal_lines").select("account_id, direction, amount_minor").eq("entry_id", original.id);
  const paid = (lines ?? []).filter((l: { direction: string }) => l.direction === "debit").reduce((t: number, l: { amount_minor: number }) => t + l.amount_minor, 0);
  if (amount > paid) return { status: "skipped", reason: "refund_exceeds_payment" };

  const specs: PostLine[] = [
    { account_id: await ensureAccount(db, null, "dispute_holds", currency), direction: "debit", amount_minor: amount },
    { account_id: await ensureAccount(db, null, "provider_clearing", currency), direction: "credit", amount_minor: amount },
  ];
  const entry = toEntry({ idempotencyKey: keyOf(disputeId, "withdrawn"), kind: "dispute_withdrawal", currency, providerRef: pi }, specs);
  const check = checkEntry(entry);
  if (!check.ok) return { status: "failed", message: `entry refused before posting: ${check.violations.join(",")}` };
  return { status: "recorded", entryId: await postEntry(db, entry, specs), amountMinor: amount };
}

async function withdrawalOf(db: Db, disputeId: string): Promise<{ id: string; currency: string; provider_ref: string | null; lines: PostLine[] } | null> {
  const { data: w, error } = await db.from("krepay_journal_entries").select("id, currency, provider_ref").eq("idempotency_key", keyOf(disputeId, "withdrawn")).maybeSingle();
  if (error) throw new Error(`withdrawal lookup: ${error.message}`);
  if (!w) return null;
  const { data: lines } = await db.from("krepay_journal_lines").select("account_id, direction, amount_minor").eq("entry_id", w.id);
  return { id: w.id as string, currency: w.currency as string, provider_ref: (w.provider_ref as string | null) ?? null, lines: (lines ?? []) as PostLine[] };
}

async function exists(db: Db, idempotencyKey: string): Promise<boolean> {
  const { data, error } = await db.from("krepay_journal_entries").select("id").eq("idempotency_key", idempotencyKey).maybeSingle();
  if (error) throw new Error(`lookup: ${error.message}`);
  return !!data;
}

/** Won or funds reinstated: undo exactly what the withdrawal recorded. Needs the withdrawal; a settled loss cannot be reinstated. */
async function reinstate(db: Db, disputeId: string): Promise<ShadowResult> {
  const w = await withdrawalOf(db, disputeId);
  if (!w) return { status: "skipped", reason: "no_original_payment" };
  if (w.lines.length !== 2) return { status: "failed", message: "withdrawal entry has an unexpected shape" };
  if (await exists(db, keyOf(disputeId, "lost"))) return { status: "skipped", reason: "nothing_new" };
  const mirrored = reversalOf({ ...toEntry({ idempotencyKey: keyOf(disputeId, "withdrawn"), kind: "dispute_withdrawal", currency: w.currency, providerRef: w.provider_ref }, w.lines), id: w.id }, keyOf(disputeId, "reinstated"));
  const specs: PostLine[] = mirrored.lines.map((l) => ({ account_id: l.accountId, direction: l.direction, amount_minor: l.amountMinor }));
  const check = checkEntry(mirrored);
  if (!check.ok) return { status: "failed", message: `entry refused before posting: ${check.violations.join(",")}` };
  const { data, error } = await db.rpc("krepay_post_entry", {
    p_idempotency_key: mirrored.idempotencyKey, p_kind: mirrored.kind, p_currency: mirrored.currency, p_lines: specs, p_reverses: w.id, p_provider_ref: w.provider_ref,
  });
  if (error || !data) throw new Error(`post reinstatement: ${error?.message ?? "no id"}`);
  return { status: "recorded", entryId: data as string, amountMinor: specs[0].amount_minor };
}

/** Lost: the amount held becomes a realised, unallocated loss. Needs the withdrawal and no reinstatement. */
async function lose(db: Db, disputeId: string): Promise<ShadowResult> {
  const w = await withdrawalOf(db, disputeId);
  if (!w) return { status: "skipped", reason: "no_original_payment" };
  if (await exists(db, keyOf(disputeId, "reinstated"))) return { status: "skipped", reason: "nothing_new" };
  const amount = w.lines.filter((l) => l.direction === "debit").reduce((t, l) => t + l.amount_minor, 0);
  if (!Number.isSafeInteger(amount) || amount <= 0) return { status: "failed", message: "withdrawal entry has an unexpected shape" };
  const specs: PostLine[] = [
    { account_id: await ensureAccount(db, null, "dispute_losses", w.currency), direction: "debit", amount_minor: amount },
    { account_id: await ensureAccount(db, null, "dispute_holds", w.currency), direction: "credit", amount_minor: amount },
  ];
  const entry = toEntry({ idempotencyKey: keyOf(disputeId, "lost"), kind: "dispute_loss", currency: w.currency, providerRef: w.provider_ref }, specs);
  const check = checkEntry(entry);
  if (!check.ok) return { status: "failed", message: `entry refused before posting: ${check.violations.join(",")}` };
  return { status: "recorded", entryId: await postEntry(db, entry, specs), amountMinor: amount };
}
