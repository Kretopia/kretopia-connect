// The bulk-email gate for the functions that hand a message straight to the email provider (the admin broadcast and the admin campaigns) instead of
// going through send-transactional-email. Same switch (BULK_EMAIL_GATE), same database decision (bulk_email_gate), nothing re-implemented here.
//
// The caller runs this ONLY while the switch is on. Then, for every person: the gate is asked, a working unsubscribe link must exist, and the message is
// written to email_send_log before it leaves, because that log is what the frequency cap reads. Whatever cannot be checked or written is not sent.
//
// These kinds have no file in transactional-email-templates, so their names live here; a test keeps them in step with the list in the SQL.
import { BULK_GATE_LOG_PREFIX, checkBulkGate, type GateRpc } from "./bulkEmailPolicy.ts";
import { getUnsubscribeToken, SITE_URL } from "./weeklyEmail.ts";

export const DIRECT_BULK_TEMPLATES = ["broadcast", "drip-campaign"] as const;
export type DirectBulkTemplate = (typeof DIRECT_BULK_TEMPLATES)[number];

/** What an admin reads when the switch is on but the database is not ready for this kind of email. */
export const DIRECT_BULK_NOT_READY = "The bulk email check is not available. Nothing was sent.";

// deno-lint-ignore no-explicit-any -- the supabase client, as in weeklyEmail.ts
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = GateRpc & { from: (table: string) => any };

export type DirectBulkResult =
  | { outcome: "sent" }
  /** This person must not get it: they opted out, or were emailed too recently. */
  | { outcome: "skipped"; reason: string }
  | { outcome: "failed"; reason: string }
  /** The check or the log is down: stop the whole run, nobody else is emailed. */
  | { outcome: "stopped"; reason: string };

/**
 * Asked once, before the first message. The gate allows any name it does not know (that is how ordinary emails pass), so a database that has not been
 * told about this kind would let everything through. Not listed, or not readable: not ready, nothing is sent.
 */
export async function directBulkReady(db: GateRpc, template: DirectBulkTemplate): Promise<boolean> {
  try {
    const { data, error } = await db.rpc("bulk_email_policy", {});
    const listed = (data as { bulk_templates?: unknown } | null)?.bulk_templates;
    return !error && Array.isArray(listed) && listed.includes(template);
  } catch {
    return false;
  }
}

/** One person. `send` gets their own unsubscribe link and returns the provider's error, if any. */
export async function sendDirectBulk(
  db: Db,
  input: { template: DirectBulkTemplate; email: string },
  send: (unsubscribeUrl: string) => Promise<{ message?: string } | null | undefined>,
): Promise<DirectBulkResult> {
  const messageId = crypto.randomUUID();
  const row = { message_id: messageId, template_name: input.template, recipient_email: input.email };
  const skip = async (reason: string): Promise<DirectBulkResult> => {
    await db.from("email_send_log").insert({ ...row, status: "suppressed", error_message: `${BULK_GATE_LOG_PREFIX}${reason}` });
    return { outcome: "skipped", reason };
  };

  const gate = await checkBulkGate(db, { enabled: true, bulk: true, email: input.email, template: input.template, messageId });
  if (!gate.allow) return gate.retryable ? { outcome: "stopped", reason: gate.reason } : await skip(gate.reason);

  const token = await getUnsubscribeToken(db, input.email);
  if (!token) return await skip("no_unsubscribe_link");

  const { error: logError } = await db.from("email_send_log").insert({ ...row, status: "pending" });
  if (logError) return { outcome: "stopped", reason: "log_unavailable" };

  let refused: { message?: string } | null | undefined;
  try {
    refused = await send(`${SITE_URL}/unsubscribe?token=${token}`);
  } catch (error) {
    // It may have left. The line stays "pending", which the cap counts, so a second run does not email this person twice.
    return { outcome: "failed", reason: error instanceof Error ? error.message : "unknown" };
  }
  const reason = refused ? (refused.message ?? "unknown") : null;
  await db.from("email_send_log")
    .update(reason === null ? { status: "sent" } : { status: "failed", error_message: reason.slice(0, 1000) })
    .eq("message_id", messageId);
  return reason === null ? { outcome: "sent" } : { outcome: "failed", reason };
}
