// Shadow recording of milestone payments and manager-commission transfers (see recordPayment.ts for the shadow contract: observe only,
// never throw, never change money, only when KREPAY_LEDGER_MODE=shadow).
//
// How a milestone payment reaches the platform (read from the code, not assumed):
//   * the brand pays ONE checkout: talent rate + platform fee + (when the payee has an active manager) manager commission, on the platform's
//     own Stripe balance; there is no destination charge;
//   * non-escrow: money is final at checkout.session.completed;  escrow: the checkout only AUTHORISES a hold (no money moved, nothing recorded),
//     and money is final when the hold is captured (payment_intent.succeeded on the escrow PaymentIntent, whose metadata carries the breakdown);
//   * the manager commission is transferred out to the manager's connected account (transfer.created, metadata carries milestone and manager);
//   * NO code path was found that transfers the TALENT share to the payee. The ledger therefore records it as what it is: money the platform
//     holds and owes the payee (user_pending), not as settled. Settlement of that share is not observed and not recorded.
//
// One payment, one entry: Dr provider_clearing (total) / Cr user_pending (talent) / Cr platform_revenue (fee) / Cr recruiter_payable (manager).
// The entry key is the PaymentIntent id, so the checkout path and the capture path can never both post it.

import { checkEntry } from "./ledger.ts";
import { MoneyError, fromDecimalString, isSupportedCurrency } from "./money.ts";
import { ensureAccount, idOf, postEntry, toEntry, type Db, type PostLine } from "./ledgerDb.ts";
import type { ShadowResult } from "./recordPayment.ts";

type Ev = { id: string; type: string; data: { object: Record<string, unknown> } };
type Meta = Record<string, string> | null | undefined;

const minor = (text: string | undefined, currency: string): number | null => {
  if (text === undefined || text === "") return 0;
  try { return fromDecimalString(text, currency).amountMinor; } catch (e) { if (e instanceof MoneyError) return null; throw e; }
};

async function managerUserOf(db: Db, managerTableId: string): Promise<string | null> {
  const { data } = await db.from("talent_managers").select("manager_user_id").eq("id", managerTableId).maybeSingle();
  return (data?.manager_user_id as string | undefined) ?? null;
}

export async function shadowRecordMilestonePayment(db: Db, event: Ev): Promise<ShadowResult> {
  try {
    let pi: string | null; let total: unknown; let currencyRaw: unknown; let meta: Meta;
    const o = event.data.object as Record<string, unknown>;
    if (event.type === "checkout.session.completed") {
      meta = o.metadata as Meta;
      if (meta?.kind !== "milestone") return { status: "ignored", reason: "kind_not_wired" };
      if (meta.useEscrow === "true") return { status: "ignored", reason: "escrow_authorization" }; // a hold, not money
      if (o.payment_status !== "paid") return { status: "ignored", reason: "not_paid" };
      pi = idOf(o.payment_intent); total = o.amount_total; currencyRaw = o.currency;
    } else if (event.type === "payment_intent.succeeded") {
      meta = o.metadata as Meta;
      if (!meta?.milestoneId) return { status: "ignored", reason: "no_milestone" }; // not a milestone PaymentIntent
      pi = idOf(o.id); total = o.amount_received; currencyRaw = o.currency;
    } else return { status: "ignored", reason: "event_type" };

    const currency = typeof currencyRaw === "string" ? currencyRaw.toUpperCase() : "";
    if (!isSupportedCurrency(currency)) return { status: "skipped", reason: "unsupported_currency" };
    if (!pi || typeof total !== "number" || !Number.isSafeInteger(total) || total <= 0) return { status: "skipped", reason: "bad_amount" };
    const payee = meta?.payeeUserId;
    if (!payee) return { status: "skipped", reason: "no_payee" };

    const talent = minor(meta?.talentRate, currency);
    const fee = minor(meta?.platformFee, currency);
    const commission = minor(meta?.managerCommission, currency);
    if (talent === null || fee === null || commission === null || talent <= 0 || fee < 0 || commission < 0) return { status: "skipped", reason: "no_breakdown" };
    if (talent + fee + commission !== total) return { status: "skipped", reason: "amount_mismatch" }; // never post a split that is not the provider's total

    let managerUser: string | null = null;
    if (commission > 0) {
      if (!meta?.managerTableId) return { status: "skipped", reason: "no_manager" };
      managerUser = await managerUserOf(db, meta.managerTableId);
      if (!managerUser) return { status: "skipped", reason: "manager_unresolved" };
    }

    const clearing = await ensureAccount(db, null, "provider_clearing", currency);
    const lines: PostLine[] = [
      { account_id: clearing, direction: "debit", amount_minor: total },
      { account_id: await ensureAccount(db, payee, "user_pending", currency), direction: "credit", amount_minor: talent },
    ];
    if (fee > 0) lines.push({ account_id: await ensureAccount(db, null, "platform_revenue", currency), direction: "credit", amount_minor: fee });
    if (commission > 0 && managerUser) lines.push({ account_id: await ensureAccount(db, managerUser, "recruiter_payable", currency), direction: "credit", amount_minor: commission });

    const entry = toEntry({ idempotencyKey: `stripe:milestone:${pi}:payment`, kind: "payment", currency, providerRef: pi }, lines);
    const check = checkEntry(entry);
    if (!check.ok) return { status: "failed", message: `entry refused before posting: ${check.violations.join(",")}` };
    return { status: "recorded", entryId: await postEntry(db, entry, lines), amountMinor: total };
  } catch (e) {
    return { status: "failed", message: e instanceof Error ? e.message : String(e) };
  }
}

/** transfer.created for a manager commission: the platform paid the manager, so what it owed the manager is settled. */
export async function shadowRecordManagerTransfer(db: Db, event: Ev): Promise<ShadowResult> {
  try {
    const t = event.data.object as { id?: string; amount?: unknown; currency?: unknown; metadata?: Meta };
    if (event.type !== "transfer.created") return { status: "ignored", reason: "event_type" };
    const managerTableId = t.metadata?.manager_table_id;
    if (!t.id || !t.metadata?.milestone_id || !managerTableId) return { status: "ignored", reason: "no_milestone" };
    const currency = typeof t.currency === "string" ? t.currency.toUpperCase() : "";
    if (!isSupportedCurrency(currency)) return { status: "skipped", reason: "unsupported_currency" };
    if (typeof t.amount !== "number" || !Number.isSafeInteger(t.amount) || t.amount <= 0) return { status: "skipped", reason: "bad_amount" };
    const managerUser = await managerUserOf(db, managerTableId);
    if (!managerUser) return { status: "skipped", reason: "manager_unresolved" };

    const lines: PostLine[] = [
      { account_id: await ensureAccount(db, managerUser, "recruiter_payable", currency), direction: "debit", amount_minor: t.amount },
      { account_id: await ensureAccount(db, null, "provider_clearing", currency), direction: "credit", amount_minor: t.amount },
    ];
    const entry = toEntry({ idempotencyKey: `stripe:transfer:${t.id}:created`, kind: "transfer", currency, providerRef: t.id }, lines);
    const check = checkEntry(entry);
    if (!check.ok) return { status: "failed", message: `entry refused before posting: ${check.violations.join(",")}` };
    // The database refuses this if the commission was never recorded as owed (it would overdraw recruiter_payable): reported as failed, not forced.
    return { status: "recorded", entryId: await postEntry(db, entry, lines), amountMinor: t.amount };
  } catch (e) {
    return { status: "failed", message: e instanceof Error ? e.message : String(e) };
  }
}
