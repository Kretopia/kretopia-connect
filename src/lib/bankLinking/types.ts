/**
 * Live bank linking (reading a connected account with the person's consent) as Kretopia would use it, whichever provider
 * is chosen. Saving payout details (the IBAN a client pays into) is a different thing and already exists; nothing here
 * touches it. No provider is selected, and no credentials or network calls exist behind this interface.
 */

/** What a linked account is allowed to show: never a full number, never a credential. */
export interface LinkedAccount {
  id: string;
  providerId: string;
  institutionName: string;
  /** Last four characters only. */
  last4: string;
  currency: string | null;
  linkedAt: string;
  /** When consent lapses and the person must agree again. */
  consentExpiresAt: string | null;
}

export type LinkScope = "account_details" | "balances" | "transactions";

export interface LinkRequest {
  /** What the person is asked to share: the least that the feature needs. */
  scopes: LinkScope[];
  /** ISO 3166-1 alpha-2, to pick institutions. */
  country: string;
}

export interface LinkSession {
  /** Where the person is sent (or shown) to pick their bank and give consent. */
  url: string;
  expiresAt: string;
}

export type BankLinkAvailability =
  | { live: true }
  | { live: false; reason: "coming_soon" };

export interface BankLinkProvider {
  /** Stable name of the adapter, stored with each link so a provider can be replaced later. */
  readonly id: string;
  readonly availability: BankLinkAvailability;
  /** Starts a consent flow. The person, not Kretopia, chooses the bank and approves the scopes. */
  createLinkSession(request: LinkRequest): Promise<LinkSession>;
  /** Completes a flow the provider has redirected back from. */
  completeLink(callbackParams: Record<string, string>): Promise<LinkedAccount>;
  listLinkedAccounts(): Promise<LinkedAccount[]>;
  /** Ends consent and deletes what the provider holds. One call, no confirmation from the bank. */
  revokeLink(linkId: string): Promise<void>;
}

export class BankLinkUnavailableError extends Error {
  readonly code = "bank_link_unavailable";
  constructor() {
    super("Connecting a bank in real time is not available yet.");
    this.name = "BankLinkUnavailableError";
  }
}
