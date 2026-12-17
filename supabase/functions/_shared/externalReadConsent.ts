/**
 * Sent with every request that hands a document to a model provider to be read (scan-receipt, kreto-invoice-prefill).
 * The person's per-use confirmation lives in the app (the "Send to be read?" dialog); this marker proves the request came
 * from a client that asked. It is not proof against the account owner (who could set it by hand, and is the consenting
 * party anyway): it stops an old client, a script or a Kreto tool from reading a document with no question asked.
 * The client mirrors the value (src/content/externalReadConsent.ts), kept in step by a test.
 */
export const EXTERNAL_READ_CONSENT = "per_use";
