// Thin, shared database helpers for the shadow recorders: find-or-create an account, post one entry. No policy here.

import type { JournalEntry } from "./ledger.ts";

// deno-lint-ignore no-explicit-any
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Db = { from: (table: string) => any; rpc: (fn: string, args: Record<string, unknown>) => any };

export interface PostLine { account_id: string; direction: "debit" | "credit"; amount_minor: number }

export const idOf = (x: unknown): string | null =>
  typeof x === "string" && x ? x : x && typeof x === "object" && typeof (x as { id?: unknown }).id === "string" ? (x as { id: string }).id : null;

export async function ensureAccount(db: Db, owner: string | null, kind: string, currency: string): Promise<string> {
  const { data, error } = await db.rpc("krepay_ensure_account", { p_owner: owner, p_kind: kind, p_currency: currency });
  if (error || !data) throw new Error(`ensure account ${kind}: ${error?.message ?? "no id"}`);
  return data as string;
}

export async function postEntry(db: Db, entry: JournalEntry, lines: readonly PostLine[]): Promise<string> {
  const { data, error } = await db.rpc("krepay_post_entry", {
    p_idempotency_key: entry.idempotencyKey, p_kind: entry.kind, p_currency: entry.currency, p_lines: lines, p_reverses: null, p_provider_ref: entry.providerRef ?? null,
  });
  if (error || !data) throw new Error(`post entry: ${error?.message ?? "no id"}`);
  return data as string;
}

export const toEntry = (base: Omit<JournalEntry, "lines">, lines: readonly PostLine[]): JournalEntry => ({
  ...base,
  lines: lines.map((l) => ({ accountId: l.account_id, direction: l.direction, amountMinor: l.amount_minor })),
});
