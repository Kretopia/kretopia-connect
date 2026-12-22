// WHO a bulk email comes from, for the templates that opt in with `sender: 'founder'` (and only those). Pure module: vitest covers it.
//
// NOTHING HERE HAS A DEFAULT. The display name, the From address and the Reply-To are read from three secrets; if any is missing or fails a check, the
// message is NOT sent (fail closed) and the reason says which check. No real person's address or name appears in the code, so approving the identity
// means filling in three values, not changing code.
//
//   BULK_SENDER_NAME      the name shown in the inbox
//   BULK_SENDER_ADDRESS   the From address; must be on the sending domain this backend is set up for (FROM_DOMAIN in _shared/emailSender.ts)
//   BULK_REPLY_TO         where replies land; same domain rule
//
// Why the domain rule: the email API refuses a From whose domain is not the root of the verified sender domain (400 sender_domain_mismatch, the
// 2026-08-17 to 2026-10-07 outage). The code can only compare with the domain it is configured for; it cannot know whether that domain is VERIFIED.
// Templates that do not opt in keep exactly the sender line they always had, character for character.

export interface BulkSenderEnv { name?: string | null; address?: string | null; replyTo?: string | null }

export type SenderRefusal =
  | "bulk_sender_not_configured" | "bulk_sender_name_invalid" | "bulk_sender_address_invalid" | "bulk_sender_address_domain_mismatch"
  | "bulk_sender_address_free_mail" | "bulk_sender_address_no_reply" | "bulk_reply_to_invalid" | "bulk_reply_to_domain_mismatch"
  | "bulk_reply_to_free_mail" | "bulk_reply_to_no_reply";

export interface SenderFields { from: string; reply_to?: string }
export type SenderResult = { ok: true; fields: SenderFields } | { ok: false; reason: SenderRefusal };

/** Mailbox providers anyone can open an account on. A founder address on one of these cannot be authenticated for our domain and looks like phishing. */
export const FREE_MAIL_DOMAINS: readonly string[] = [
  "gmail.com", "googlemail.com", "yahoo.com", "yahoo.fr", "yahoo.co.uk", "ymail.com", "outlook.com", "outlook.fr", "hotmail.com", "hotmail.fr",
  "hotmail.co.uk", "live.com", "live.fr", "msn.com", "icloud.com", "me.com", "mac.com", "aol.com", "proton.me", "protonmail.com", "pm.me",
  "gmx.com", "gmx.net", "gmx.fr", "gmx.de", "mail.com", "yandex.com", "yandex.ru", "zoho.com", "tutanota.com", "tuta.io", "fastmail.com",
  "orange.fr", "free.fr", "wanadoo.fr", "laposte.net", "sfr.fr", "web.de", "qq.com", "163.com",
];

// Letters, digits, spaces and a few name punctuation marks: nothing that could close the display name, start an address or add a header.
const NAME_OK = /^[\p{L}\p{N}][\p{L}\p{N} .'’&-]{0,79}$/u;
const ADDRESS_OK = /^[a-z0-9](?:[a-z0-9._+-]{0,62}[a-z0-9])?@(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,24}$/;
const NO_REPLY_LOCAL = /^(no[-_.]?reply|do[-_.]?not[-_.]?reply|donotreply|mailer-daemon|postmaster|bounce[s]?)$/;

type AddressCheck = { ok: true; address: string } | { ok: false; why: "invalid" | "domain_mismatch" | "free_mail" | "no_reply" };

function checkAddress(raw: string, fromDomain: string): AddressCheck {
  const address = raw.trim().toLowerCase();
  if (!ADDRESS_OK.test(address)) return { ok: false, why: "invalid" };
  const [local, domain] = address.split("@");
  if (FREE_MAIL_DOMAINS.includes(domain)) return { ok: false, why: "free_mail" };
  if (domain !== fromDomain.trim().toLowerCase()) return { ok: false, why: "domain_mismatch" };
  if (NO_REPLY_LOCAL.test(local)) return { ok: false, why: "no_reply" };
  return { ok: true, address };
}

const blank = (v: string | null | undefined) => v === undefined || v === null || v.trim() === "";

/**
 * The sender fields for one message. `sender` is the template's declaration (`'founder'` or nothing). A template that does not declare it gets the
 * historical line, untouched, without reading any config. A founder template gets the configured identity or a refusal, never a fallback.
 */
export function senderFieldsFor(
  sender: "founder" | undefined,
  env: BulkSenderEnv,
  base: { siteName: string; fromDomain: string },
): SenderResult {
  if (sender !== "founder") return { ok: true, fields: { from: `${base.siteName} <noreply@${base.fromDomain}>` } };

  if (blank(env.name) || blank(env.address) || blank(env.replyTo)) return { ok: false, reason: "bulk_sender_not_configured" };
  const name = String(env.name).trim();
  if (!NAME_OK.test(name)) return { ok: false, reason: "bulk_sender_name_invalid" };

  const from = checkAddress(String(env.address), base.fromDomain);
  if (!from.ok) return { ok: false, reason: ({ invalid: "bulk_sender_address_invalid", domain_mismatch: "bulk_sender_address_domain_mismatch", free_mail: "bulk_sender_address_free_mail", no_reply: "bulk_sender_address_no_reply" } as const)[from.why] };
  const reply = checkAddress(String(env.replyTo), base.fromDomain);
  if (!reply.ok) return { ok: false, reason: ({ invalid: "bulk_reply_to_invalid", domain_mismatch: "bulk_reply_to_domain_mismatch", free_mail: "bulk_reply_to_free_mail", no_reply: "bulk_reply_to_no_reply" } as const)[reply.why] };

  return { ok: true, fields: { from: `${name} <${from.address}>`, reply_to: reply.address } };
}

/** Reads the three secrets. Takes the reader as a parameter so the module stays free of Deno. */
export const readBulkSenderEnv = (get: (key: string) => string | undefined): BulkSenderEnv => ({
  name: get("BULK_SENDER_NAME"), address: get("BULK_SENDER_ADDRESS"), replyTo: get("BULK_REPLY_TO"),
});
