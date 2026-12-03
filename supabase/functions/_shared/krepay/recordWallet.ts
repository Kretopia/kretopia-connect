// Shadow recording of the internal wallet (`wallets.balance`, moved only by the wallet_credit / wallet_debit RPCs) into the KrePay ledger.
// Same contract as recordPayment.ts: observe only, never throw, never change money or the response, nothing unless KREPAY_LEDGER_MODE=shadow.
//
// What the code does (read, not assumed):
//   * a top-up is a Stripe Checkout the person pays; wallet-topup-confirm re-verifies the session with Stripe (paid, same user, same amount,
//     USD) and then calls wallet_credit. KrePay holds that money: the wallet balance is a liability to the person.
//   * wallet-transfer moves a balance between two users (wallet_debit, then wallet_credit, with a compensating credit if the second step fails).
//   * the wallet is ONE USD bucket (the "currency" label of a transfer only selects a limit bucket).
//   * NO withdrawal from this wallet exists in the code: wallet-payout pays out of the creator's own Stripe Connect balance, a different system.
//
// Recorded, only AFTER the application's own step succeeded:
//   top-up:    Dr provider_clearing / Cr user_available (person)          key wallet:topup:<topup id>
//   transfer:  Dr user_available (sender) / Cr user_available (recipient)  key wallet:transfer:<transfer id>
// NOT recorded: refunds of a top-up (the application does not reduce the wallet either, so the ledger and the wallet would diverge: reconciliation
// shows it), guest wallets (separate tables), the compensating credit of a failed transfer (the pair never completed, so nothing is posted).
// Balances already in the wallet before the ledger existed enter through the reviewed opening-balance function (migration 20261203150000).

import { checkEntry } from "./ledger.ts";
import { MoneyError, fromDecimalString, isSupportedCurrency } from "./money.ts";
import { ensureAccount, postEntry, toEntry, type Db, type PostLine } from "./ledgerDb.ts";
import { ledgerMode, type ShadowResult } from "./recordPayment.ts";

export const WALLET_CURRENCY = "USD";

export interface TopupFacts { topupId: string; userId: string; amountMinor: number; providerRef: string | null }
export interface TransferFacts { transferId: string; senderId: string; recipientId: string; amount: number }

const fail = (e: unknown): ShadowResult => ({ status: "failed", message: e instanceof Error ? e.message : String(e) });

export async function shadowRecordWalletTopup(db: Db, f: TopupFacts, rawMode: string | undefined | null): Promise<ShadowResult> {
  if (ledgerMode(rawMode) !== "shadow") return { status: "off" };
  try {
    if (!f.topupId || !f.userId) return { status: "skipped", reason: "no_payee" };
    if (!Number.isSafeInteger(f.amountMinor) || f.amountMinor <= 0) return { status: "skipped", reason: "bad_amount" };
    const lines: PostLine[] = [
      { account_id: await ensureAccount(db, null, "provider_clearing", WALLET_CURRENCY), direction: "debit", amount_minor: f.amountMinor },
      { account_id: await ensureAccount(db, f.userId, "user_available", WALLET_CURRENCY), direction: "credit", amount_minor: f.amountMinor },
    ];
    const entry = toEntry({ idempotencyKey: `wallet:topup:${f.topupId}`, kind: "wallet_topup", currency: WALLET_CURRENCY, providerRef: f.providerRef }, lines);
    const check = checkEntry(entry);
    if (!check.ok) return { status: "failed", message: `entry refused before posting: ${check.violations.join(",")}` };
    return { status: "recorded", entryId: await postEntry(db, entry, lines), amountMinor: f.amountMinor };
  } catch (e) {
    return fail(e);
  }
}

export async function shadowRecordWalletTransfer(db: Db, f: TransferFacts, rawMode: string | undefined | null): Promise<ShadowResult> {
  if (ledgerMode(rawMode) !== "shadow") return { status: "off" };
  try {
    if (!f.transferId || !f.senderId || !f.recipientId || f.senderId === f.recipientId) return { status: "skipped", reason: "no_payee" };
    if (!isSupportedCurrency(WALLET_CURRENCY)) return { status: "skipped", reason: "unsupported_currency" };
    let amountMinor: number;
    try {
      amountMinor = fromDecimalString(Number(f.amount).toFixed(2), WALLET_CURRENCY).amountMinor;
    } catch (e) {
      if (e instanceof MoneyError) return { status: "skipped", reason: "bad_amount" };
      throw e;
    }
    if (amountMinor <= 0) return { status: "skipped", reason: "bad_amount" };
    const lines: PostLine[] = [
      { account_id: await ensureAccount(db, f.senderId, "user_available", WALLET_CURRENCY), direction: "debit", amount_minor: amountMinor },
      { account_id: await ensureAccount(db, f.recipientId, "user_available", WALLET_CURRENCY), direction: "credit", amount_minor: amountMinor },
    ];
    const entry = toEntry({ idempotencyKey: `wallet:transfer:${f.transferId}`, kind: "wallet_transfer", currency: WALLET_CURRENCY, providerRef: null }, lines);
    const check = checkEntry(entry);
    if (!check.ok) return { status: "failed", message: `entry refused before posting: ${check.violations.join(",")}` };
    // The database refuses this if the sender's ledger balance is lower (for example a wallet funded before the ledger existed and not yet opened).
    return { status: "recorded", entryId: await postEntry(db, entry, lines), amountMinor };
  } catch (e) {
    return fail(e);
  }
}
