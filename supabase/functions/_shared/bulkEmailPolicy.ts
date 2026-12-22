// The one question every bulk sender asks, right before a message goes out: "may this address receive it?" The answer comes from the database function
// bulk_email_gate (supabase/migrations/20261222100000_bulk_email_safeguards.sql), so suppression, the used unsubscribe token, the person's own
// email preferences and the per-person frequency cap are decided in one place, not re-implemented per sender.
//
// OFF BY DEFAULT: nothing here runs unless the secret BULK_EMAIL_GATE is exactly "on". With it off, every existing email flow behaves as before.
// ON means fail-closed: if the gate cannot be asked (the SQL was not pasted yet, the database is down), the bulk message is NOT sent.
//
// Pure module: no Deno or Supabase imports, so vitest covers it. WHICH templates are bulk is declared on the template itself (`bulk: true` in its
// registry entry) and mirrored in bulk_email_policy() in the SQL; a test keeps the two in step. Declaring it on the template (not in a list here)
// keeps the sender code free of template names.

export const BULK_GATE_FLAG = "BULK_EMAIL_GATE";

/** What a refused message is logged as in email_send_log.error_message, so a refusal is always traceable to its reason. */
export const BULK_GATE_LOG_PREFIX = "bulk_gate:";

/** Only the exact value "on" turns the gate on: "true", "1", "ON " or a typo leave it off, because a half-understood switch must not change behaviour. */
export const bulkGateEnabled = (value: string | null | undefined): boolean => value === "on";

export type BulkGateResult = { allow: true } | { allow: false; reason: string; retryable: boolean };

export interface GateRpc { rpc: (fn: string, args: Record<string, unknown>) => PromiseLike<{ data: unknown; error: { message?: string } | null }> }

/**
 * Asks the database. Not a bulk template (`bulk` false), or the gate is off: allowed without asking. Otherwise a null answer allows the send and anything else
 * refuses it with that reason. An error or an answer that is neither null nor text refuses with "gate_unavailable" (retryable: the message can be tried
 * again later; it is never sent in the meantime).
 */
export async function checkBulkGate(
  db: GateRpc,
  input: { enabled: boolean; bulk: boolean; email: string; template: string; messageId?: string | null },
): Promise<BulkGateResult> {
  if (!input.enabled || !input.bulk) return { allow: true };
  let res: Awaited<ReturnType<GateRpc["rpc"]>>;
  try {
    res = await db.rpc("bulk_email_gate", { p_email: input.email, p_template: input.template, p_message_id: input.messageId ?? null });
  } catch {
    return { allow: false, reason: "gate_unavailable", retryable: true };
  }
  if (res.error) return { allow: false, reason: "gate_unavailable", retryable: true };
  if (res.data === null) return { allow: true };
  if (typeof res.data === "string" && res.data.trim() !== "") return { allow: false, reason: res.data.trim().slice(0, 60), retryable: false };
  return { allow: false, reason: "gate_unavailable", retryable: true };
}
