// Input rules for the professional's own booking endpoint (booking-studio): payment destination, QRIS image, and signed links to private files.
// Pure, so it is tested without a server. The caller is authenticated before any of this runs; this only decides what a request may contain.

/** A QRIS image (1.5 MiB) as base64 is about 2 MB; nothing else here is larger than a few hundred bytes. */
export const MAX_STUDIO_BODY_BYTES = 2_200_000;

export type StudioRequest =
  | { action: "set_payment_destination"; merchantName: string; bankName: string | null; accountName: string | null; accountNumber: string | null; qris: { mime: string; data: string } | null; keepQris: boolean }
  | { action: "qris_preview" }
  | { action: "proof_link"; claimId: string };

export type StudioParsed = { ok: true; request: StudioRequest } | { ok: false; error: string };

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** Control characters and the two Unicode line separators (built from code points so no invisible character sits in the source). */
const CONTROL = new RegExp("[\\u0000-\\u001f\\u007f" + String.fromCharCode(0x2028, 0x2029) + "]", "g");
const fail = (error: string): StudioParsed => ({ ok: false, error });

/** One line of plain text: control characters and line breaks become spaces, runs of spaces collapse. Null when empty or too long. */
export function cleanLine(raw: unknown, max: number): string | null {
  if (typeof raw !== "string") return null;
  const text = raw.replace(CONTROL, " ").replace(/\s+/g, " ").trim();
  return text.length > 0 && text.length <= max ? text : null;
}

/** A bank account number: digits and spaces only (the database enforces the same), 4 to 32 characters. */
export function cleanAccountNumber(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const text = raw.trim().replace(/\s+/g, " ");
  return /^[0-9 ]{4,32}$/.test(text) ? text : null;
}

export function parseStudioRequest(body: unknown): StudioParsed {
  if (!body || typeof body !== "object" || Array.isArray(body)) return fail("Invalid request");
  const b = body as Record<string, unknown>;
  switch (b.action) {
    case "qris_preview":
      return { ok: true, request: { action: "qris_preview" } };
    case "proof_link":
      return typeof b.claim_id === "string" && UUID_RE.test(b.claim_id) ? { ok: true, request: { action: "proof_link", claimId: b.claim_id.toLowerCase() } } : fail("Invalid request");
    case "set_payment_destination": {
      const merchantName = cleanLine(b.merchant_name, 120);
      if (!merchantName) return fail("Enter the name customers should see when they pay");
      const given = (v: unknown) => v !== undefined && v !== null && v !== "";
      const anyBank = given(b.bank_name) || given(b.account_name) || given(b.account_number);
      let bankName: string | null = null, accountName: string | null = null, accountNumber: string | null = null;
      if (anyBank) {
        bankName = cleanLine(b.bank_name, 80); accountName = cleanLine(b.account_name, 120); accountNumber = cleanAccountNumber(b.account_number);
        if (!bankName) return fail("Enter the bank name");
        if (!accountName) return fail("Enter the name on the account");
        if (!accountNumber) return fail("The account number should be 4 to 32 digits");
      }
      let qris: { mime: string; data: string } | null = null;
      if (b.qris !== undefined && b.qris !== null) {
        const q = b.qris as Record<string, unknown>;
        if (typeof q !== "object" || typeof q.mime !== "string" || q.mime.length > 30 || typeof q.data !== "string" || q.data.length < 8 || q.data.length > MAX_STUDIO_BODY_BYTES) return fail("Check the QRIS image");
        qris = { mime: q.mime, data: q.data };
      }
      const keepQris = b.keep_qris === true && !qris;
      if (!qris && !keepQris && !anyBank) return fail("Add a QRIS image or your bank details");
      return { ok: true, request: { action: "set_payment_destination", merchantName, bankName, accountName, accountNumber, qris, keepQris } };
    }
    default:
      return fail("Invalid request");
  }
}
