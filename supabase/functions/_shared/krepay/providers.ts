// Provider abstraction. Interfaces and a capability declaration only: NO provider is called from here, and NO capability is assumed.
//
// A provider's `capabilities` is what the code has IMPLEMENTED and tested, not what the provider's product could do. A capability that has no
// implementation is `false` and the UI must say "not available", never hide a gap behind a button.

export interface Capabilities {
  payments: boolean; // take a payment from a payer
  connectedAccounts: boolean; // onboard recipients so funds reach them without KrePay holding them
  payouts: boolean; // pay a recipient out
  subscriptions: boolean; // recurring membership billing
  refunds: boolean;
  disputes: boolean;
  webhooks: boolean; // signature-verified events
}

export interface PaymentProvider {
  readonly id: string;
  readonly capabilities: Capabilities;
  createPaymentIntent(input: { idempotencyKey: string; amountMinor: number; currency: string; metadata: Record<string, string> }): Promise<{ providerPaymentId: string; clientSecret: string | null }>;
  refund(input: { idempotencyKey: string; providerPaymentId: string; amountMinor?: number }): Promise<{ providerRefundId: string }>;
}

export interface ConnectedAccountProvider {
  readonly id: string;
  createAccount(input: { userId: string; entity: "individual" | "sole_trader" | "company"; country: string }): Promise<{ providerAccountId: string }>;
  onboardingLink(providerAccountId: string): Promise<{ url: string }>;
  /** Reads the provider's own flags; capability is never inferred locally. */
  fetchStatus(providerAccountId: string): Promise<{ detailsSubmitted: boolean; chargesEnabled: boolean; payoutsEnabled: boolean; requirementsDue: string[]; disabledReason: string | null }>;
}

export interface PayoutProvider {
  readonly id: string;
  createPayout(input: { idempotencyKey: string; providerAccountId: string; amountMinor: number; currency: string }): Promise<{ providerPayoutId: string }>;
}

export interface SubscriptionProvider {
  readonly id: string;
  createCheckout(input: { userId: string; tier: string; interval: "monthly" | "yearly" }): Promise<{ url: string }>;
  customerPortal(userId: string): Promise<{ url: string }>;
}

export interface VerifiedEvent { provider: string; eventId: string; type: string; occurredAt: string; payload: unknown }
export interface WebhookVerifier {
  readonly id: string;
  /** Throws on a bad signature or a timestamp outside tolerance; returns the parsed event only when authentic. */
  verify(rawBody: string, headers: Headers): Promise<VerifiedEvent>;
}

export interface ReconciliationFinding { kind: "missing_in_ledger" | "missing_at_provider" | "amount_mismatch"; providerRef: string; detail: string }
export interface PaymentReconciliationService {
  /** Compares provider records with ledger entries for a window; read-only, returns findings for an operator. */
  reconcile(window: { from: string; to: string }): Promise<ReconciliationFinding[]>;
}

/** What exists in the repository today, stated plainly. Update only when an implementation AND its tests land. */
export const PROVIDER_CAPABILITIES: Readonly<Record<string, Capabilities>> = {
  stripe_connect: { payments: true, connectedAccounts: true, payouts: true, subscriptions: true, refunds: false, disputes: false, webhooks: true },
  paddle: { payments: false, connectedAccounts: false, payouts: false, subscriptions: true, refunds: false, disputes: false, webhooks: true },
};
