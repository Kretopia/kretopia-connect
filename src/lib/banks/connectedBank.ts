import { resolveBank, type BankEntry } from "./bankRegistry";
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

export const summarizeConnectedBank = (name: string, iban: string, bic: string | null): ConnectedBank => ({
  beneficiaryName: name.trim(),
  bic: bic?.trim() || null,
  country: ibanCountry(iban),
  last4: ibanLast4(iban),
  bank: resolveBank({ iban, bic }),
});
