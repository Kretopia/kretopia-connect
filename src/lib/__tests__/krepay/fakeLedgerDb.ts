// In-memory stand-in for the ledger RPCs and reads the shadow recorders use; same idempotency and non-negative semantics as the SQL.
export type Line = { account_id: string; direction: "debit" | "credit"; amount_minor: number };
export type Entry = { id: string; key: string; kind: string; currency: string; provider_ref: string | null; lines: Line[]; reverses?: string | null };

// In-memory stand-in for the two RPCs and the two reads the recorder uses; same idempotency semantics as krepay_post_entry.
export function fakeDb(opts: { failPost?: boolean; managers?: Record<string, string>; creators?: Record<string, string> } = {}) {
  const accounts = new Map<string, string>();
  const entries: Entry[] = [];
  const db = {
    rpc: async (fn: string, a: Record<string, unknown>) => {
      if (fn === "krepay_ensure_account") {
        const k = `${a.p_owner ?? "null"}|${a.p_kind}|${a.p_currency}`;
        if (!accounts.has(k)) accounts.set(k, `acc-${accounts.size + 1}`);
        return { data: accounts.get(k), error: null };
      }
      if (fn === "krepay_post_entry") {
        if (opts.failPost) return { data: null, error: { message: 'relation "krepay_journal_entries" does not exist' } };
        const lines = a.p_lines as Line[];
        const d = lines.filter((l) => l.direction === "debit").reduce((s, l) => s + l.amount_minor, 0);
        const c = lines.filter((l) => l.direction === "credit").reduce((s, l) => s + l.amount_minor, 0);
        if (d !== c) return { data: null, error: { message: "unbalanced" } };
        const existing = entries.find((e) => e.key === a.p_idempotency_key);
        if (existing) return { data: existing.id, error: null };
        if (a.p_reverses) {
          const orig = entries.find((e) => e.id === a.p_reverses);
          if (!orig) return { data: null, error: { message: "krepay: reversal of an unknown entry" } };
          if (entries.some((e) => e.reverses === a.p_reverses)) return { data: null, error: { message: "krepay: entry already reversed" } };
          const mirror = orig.lines.every((ol) => lines.some((l) => l.account_id === ol.account_id && l.amount_minor === ol.amount_minor && l.direction !== ol.direction)) && lines.length === orig.lines.length;
          if (!mirror) return { data: null, error: { message: "krepay: reversal does not mirror its original" } };
        }
        const kindOf = (id: string) => [...accounts].find(([, v]) => v === id)![0].split("|")[1];
        const bal = (id: string) => entries.reduce((s, e) => s + e.lines.filter((l) => l.account_id === id).reduce((x, l) => x + (l.direction === "credit" ? l.amount_minor : -l.amount_minor), 0), 0);
        for (const l of lines) {
          if (l.direction === "debit" && ["user_pending", "recruiter_payable", "user_available", "project_commitment"].includes(kindOf(l.account_id))) {
            const d = lines.filter((x) => x.account_id === l.account_id).reduce((s, x) => s + (x.direction === "debit" ? x.amount_minor : -x.amount_minor), 0);
            if (bal(l.account_id) - d < 0) return { data: null, error: { message: 'violates check constraint "krepay_account_non_negative"' } };
          }
        }
        const e = { id: `e-${entries.length + 1}`, key: a.p_idempotency_key as string, kind: a.p_kind as string, currency: a.p_currency as string, provider_ref: (a.p_provider_ref as string) ?? null, lines, reverses: (a.p_reverses as string) ?? null };
        entries.push(e);
        return { data: e.id, error: null };
      }
      if (fn === "krepay_refunded_minor") {
        const sum = entries.filter((e) => e.kind === "refund" && e.provider_ref === a.p_provider_ref).reduce((s, e) => s + e.lines.filter((l) => l.direction === "debit").reduce((x, l) => x + l.amount_minor, 0), 0);
        return { data: sum, error: null };
      }
      if (fn === "krepay_subscription_refunded_revenue") {
        const revenueIds = new Set([...accounts].filter(([k]) => k.split("|")[1] === "platform_revenue").map(([, v]) => v));
        const sum = entries.filter((e) => (e.kind === "subscription_refund" || e.kind === "subscription_chargeback") && e.provider_ref === a.p_transaction_id && !entries.some((r) => r.reverses === e.id))
          .reduce((n, e) => n + e.lines.filter((l) => l.direction === "debit" && revenueIds.has(l.account_id)).reduce((x, l) => x + l.amount_minor, 0), 0);
        return { data: sum, error: null };
      }
      if (fn === "krepay_open_subscription_chargebacks") {
        const revenueIds = new Set([...accounts].filter(([k]) => k.split("|")[1] === "platform_revenue").map(([, v]) => v));
        const rows = entries.filter((e) => e.kind === "subscription_chargeback" && e.provider_ref === a.p_transaction_id && !entries.some((r) => r.reverses === e.id))
          .map((e) => ({ entry_id: e.id, idempotency_key: e.key, currency: e.currency, revenue_minor: e.lines.filter((l) => l.direction === "debit" && revenueIds.has(l.account_id)).reduce((x, l) => x + l.amount_minor, 0) }));
        return { data: rows, error: null };
      }
      if (fn === "krepay_refunded_by_account") {
        const m = new Map<string, number>();
        for (const e of entries.filter((x) => x.kind === "refund" && x.provider_ref === a.p_provider_ref)) for (const l of e.lines.filter((x) => x.direction === "debit")) m.set(l.account_id, (m.get(l.account_id) ?? 0) + l.amount_minor);
        return { data: [...m].map(([account_id, amount_minor]) => ({ account_id, amount_minor })), error: null };
      }
      return { data: null, error: { message: "unknown rpc" } };
    },
    from: (table: string) => {
      const f: Record<string, unknown> = {};
      const q = {
        select: () => q,
        eq: (col: string, val: unknown) => { f[col] = val; return q; },
        maybeSingle: async () => {
          if (table === "creator_wallets") { const u = opts.creators?.[f.stripe_account_id as string]; return { data: u ? { user_id: u } : null }; }
          if (table === "talent_managers") { const u = opts.managers?.[f.id as string]; return { data: u ? { manager_user_id: u } : null }; }
          if (table === "krepay_journal_entries") { const e = entries.find((x) => (f.kind === undefined || x.kind === f.kind) && (f.provider_ref === undefined || x.provider_ref === f.provider_ref) && (f.idempotency_key === undefined || x.key === f.idempotency_key)); return { data: e ? { id: e.id, currency: e.currency, provider_ref: e.provider_ref, kind: e.kind } : null }; }
          return { data: null };
        },
        then: (res: (v: unknown) => void) => {
          if (table === "krepay_journal_lines") { const e = entries.find((x) => x.id === f.entry_id); res({ data: e?.lines ?? [] }); } else res({ data: [] });
        },
      };
      return q;
    },
  };
  return { db, entries, accounts };
}

