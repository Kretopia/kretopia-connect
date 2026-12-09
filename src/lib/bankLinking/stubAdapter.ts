import { BankLinkUnavailableError, type BankLinkProvider } from "./types";

/**
 * The only adapter today. It has no provider, no credentials and makes no network call: every action refuses, so nothing
 * can pretend to be linked. A real adapter replaces it behind the same interface.
 */
export const stubBankLinkProvider: BankLinkProvider = {
  id: "stub",
  availability: { live: false, reason: "coming_soon" },
  createLinkSession: () => Promise.reject(new BankLinkUnavailableError()),
  completeLink: () => Promise.reject(new BankLinkUnavailableError()),
  listLinkedAccounts: () => Promise.reject(new BankLinkUnavailableError()),
  revokeLink: () => Promise.reject(new BankLinkUnavailableError()),
};
