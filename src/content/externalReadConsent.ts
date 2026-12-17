/**
 * The one-line notice shown EACH time a receipt, a photo of a document or pasted invoice text is sent to be read by an outside AI
 * model provider (docs/ux/PROPOSALS.md P8, option A). DRAFT WORDING pending Legal: the claims below are only what the code does today.
 *
 *  - True today: the file is sent to an outside provider to read it; Kretopia stores the extracted details only if the person saves
 *    them, and neither scan-receipt nor kreto-invoice-prefill stores the image or the pasted text.
 *  - NOT claimed (unknown, depends on the provider's terms): how long the provider keeps it. Do not add that sentence without checking.
 */
export type ExternalReadKind = "receipt" | "document" | "text" | "totals";

const WHAT: Record<ExternalReadKind, string> = {
  receipt: "this receipt",
  document: "this document",
  text: "this text",
  totals: "your totals",
};

export const externalReadTitle = (kind: ExternalReadKind) => (kind === "totals" ? "Send your totals to be explained?" : `Send ${WHAT[kind]} to be read?`);

export const externalReadLine = (kind: ExternalReadKind) =>
  kind === "totals"
    ? "To explain your numbers, a summary of your totals, per currency, is sent to an outside AI model provider. Kretopia keeps only what you choose to save, not the totals."
    : `To read the details, ${WHAT[kind]} is sent to an outside AI model provider. Kretopia keeps only the details you choose to save, not ${kind === "text" ? "the text" : "the file"}.`;

export const EXTERNAL_READ_CONFIRM = "Send to be read";
export const EXTERNAL_READ_CANCEL = "Cancel";

/** Sent with every request that hands a document to be read; the server refuses a request without it. Mirrors supabase/functions/_shared/externalReadConsent.ts (a test keeps them equal). */
export const EXTERNAL_READ_CONSENT = "per_use";
