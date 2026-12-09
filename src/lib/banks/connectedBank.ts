import { bankById, resolveBank, type BankEntry } from "./bankRegistry";
import { ibanCountry, ibanLast4 } from "./iban";

/**
 * What the app keeps of a saved bank account. The full IBAN is read only to name the bank and is dropped
 * straight away: it is never held in state, in a cache or on the page.
 */
export interface ConnectedBank {
  beneficiaryName: string;
  bic: string | null;
  country: string | null;
  last4: string;
  bank: BankEntry | null;
}

/** The bank the person picked from the suggestions. Only a display hint, kept on this device: the IBAN is what is saved. */
const pickKey = (userId: string) => `kretopia-bank-pick:${userId}`;

export const rememberBankPick = (userId: string | undefined, bank: BankEntry | null) => {
  if (!userId) return;
  try {
    if (bank) localStorage.setItem(pickKey(userId), bank.id);
    else localStorage.removeItem(pickKey(userId));
  } catch {
    // Private mode or blocked storage: the bank just shows without its tile next time.
  }
};

export const recallBankPick = (userId: string | undefined): BankEntry | null => {
  if (!userId) return null;
  try {
    return bankById(localStorage.getItem(pickKey(userId)));
  } catch {
    return null;
  }
};

/** The IBAN and BIC name the bank when they can; otherwise the bank the person picked, if there is one. */
export const summarizeConnectedBank = (name: string, iban: string, bic: string | null, picked: BankEntry | null = null): ConnectedBank => ({
  beneficiaryName: name.trim(),
  bic: bic?.trim() || null,
  country: ibanCountry(iban),
  last4: ibanLast4(iban),
  bank: resolveBank({ iban, bic }) ?? picked,
});
