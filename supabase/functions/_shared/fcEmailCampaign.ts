// The Founding Circle pilot's two emails to existing accounts: the decision logic of the one server-side command that can send them.
// Pure and dependency-free (the database and the sender are injected), so it is unit-tested with vitest and imported by the Deno function
// fc-email-campaign. Read docs/product/FOUNDING_CIRCLE_EMAILS.md first.
//
// Two modes, and the safe one is the default:
//   dry_run (default)  -> the masked preview from the database; writes nothing, sends nothing, claims nobody.
//   send               -> only when ALL of these hold, each checked on its own and each failing closed:
//                         1. the deployment switch FC_EMAIL_SEND_ENABLED is exactly "true" (a function secret you set by hand and unset afterwards);
//                         2. the database sending window is open (fc_email_switch, closes by itself);
//                         3. `confirm` equals the exact phrase for this template and this number of people;
//                         4. that number is the one the database would send right now (fc_email_claim_batch refuses any other);
//                         5. the number is at most MAX_PER_RUN, the code's own ceiling, whatever the database policy says.
//
// A person is claimed for a template once and the claim is never undone for anyone whose send was attempted. If anything fails, the run stops:
// it never retries, never continues past a failure and never releases a claim it attempted.

export const FC_TEMPLATES = ["fc-update-passport", "fc-request-cosign"] as const;
export type FcTemplate = (typeof FC_TEMPLATES)[number];

/** The segment emails (docs/product/SEGMENT_EMAILS.md): same audience query, same guards, same command. */
export const SEGMENT_TEMPLATES = ["segment-dormant-thrivein", "segment-dormant-kretopia", "segment-low-activity", "segment-active"] as const;
export const CAMPAIGN_TEMPLATES = [...FC_TEMPLATES, ...SEGMENT_TEMPLATES] as const;
export type CampaignTemplate = (typeof CAMPAIGN_TEMPLATES)[number];
/** Copy nobody has approved: a dry run works, a send is refused before anything is claimed. Kept in step with `draft: true` on the templates by a test. */
export const DRAFT_TEMPLATES: readonly string[] = [...SEGMENT_TEMPLATES];

/** Code-side ceiling on one run, independent of fc__email_policy().daily_cap. */
export const MAX_PER_RUN = 30;

export type CampaignRequest =
  | { mode: "dry_run"; template: CampaignTemplate; limit: number }
  | { mode: "send"; template: CampaignTemplate; expected: number; confirm: string };

export function confirmPhrase(template: string, count: number): string {
  return `SEND ${template} TO ${count} PEOPLE`;
}

/** One key per person and template: the sender's own queue deduplicates on it too. */
export function idempotencyKeyFor(template: string, userId: string): string {
  return `fc:${template}:${userId}`;
}

export function parseCampaignRequest(body: unknown): { ok: true; req: CampaignRequest } | { ok: false; error: string } {
  const b = (body && typeof body === "object" ? body : {}) as Record<string, unknown>;
  const template = b.template;
  if (typeof template !== "string" || !(CAMPAIGN_TEMPLATES as readonly string[]).includes(template)) {
    return { ok: false, error: `template must be one of: ${CAMPAIGN_TEMPLATES.join(", ")}` };
  }
  const mode = b.mode === undefined ? "dry_run" : b.mode;
  if (mode === "dry_run") {
    const raw = typeof b.limit === "number" && Number.isFinite(b.limit) ? Math.floor(b.limit) : 2000;
    return { ok: true, req: { mode, template: template as CampaignTemplate, limit: Math.min(Math.max(raw, 1), 2000) } };
  }
  if (mode === "send") {
    const expected = b.expected;
    if (typeof expected !== "number" || !Number.isInteger(expected) || expected < 1) {
      return { ok: false, error: "expected must be the whole number of people you approved (at least 1)" };
    }
    if (expected > MAX_PER_RUN) return { ok: false, error: `a run sends at most ${MAX_PER_RUN} people` };
    return { ok: true, req: { mode, template: template as CampaignTemplate, expected, confirm: typeof b.confirm === "string" ? b.confirm : "" } };
  }
  return { ok: false, error: "mode must be dry_run or send" };
}

interface RpcResult { data: unknown; error: { message: string } | null }
export interface SendOneInput { template: CampaignTemplate; email: string; userId: string; firstName: string | null; idempotencyKey: string }
export interface SendOneResult { queued: boolean; suppressed?: boolean; error?: string }

export interface CampaignDeps {
  /** FC_EMAIL_SEND_ENABLED === "true". */
  sendEnabled: boolean;
  rpc: (fn: string, args: Record<string, unknown>) => Promise<RpcResult>;
  /** One call to send-transactional-email. Must never throw; report a failure as { queued: false, error }. */
  sendOne: (input: SendOneInput) => Promise<SendOneResult>;
}

export interface CampaignResponse { status: number; body: Record<string, unknown> }

interface ClaimedRow { user_id: string; email: string; first_name: string | null }

function dbError(message: string): CampaignResponse {
  if (message.includes("segment_not_configured")) return { status: 409, body: { error: "segment_not_configured", detail: message.replace(/^.*segment_not_configured:\s*/, "") } };
  if (message.includes("fc_sending_disabled")) return { status: 409, body: { error: "sending_window_closed", detail: "The database sending window is closed. Open it by hand, for a short time, when you are ready." } };
  if (message.includes("fc_count_mismatch")) return { status: 409, body: { error: "count_mismatch", detail: message.replace(/^.*fc_count_mismatch:\s*/, "") } };
  if (message.includes("fc_unknown_template") || message.includes("fc_bad_expected")) return { status: 400, body: { error: "bad_request", detail: message } };
  return { status: 500, body: { error: "database_error", detail: "The claim failed; nobody was emailed." } };
}

export async function runCampaign(deps: CampaignDeps, req: CampaignRequest): Promise<CampaignResponse> {
  if (req.mode === "dry_run") {
    const { data, error } = await deps.rpc("fc_email_plan", { p_template: req.template, p_limit: req.limit });
    if (error?.message.includes("segment_not_configured")) return dbError(error.message);
    if (error) return { status: 500, body: { error: "database_error", detail: "The preview failed; nothing was sent." } };
    return { status: 200, body: { mode: "dry_run", sends_nothing: true, ...(data as Record<string, unknown>) } };
  }

  // 0. Unapproved copy is never sent, whatever the switches say. Nothing is claimed.
  if (DRAFT_TEMPLATES.includes(req.template)) {
    return { status: 403, body: { error: "template_is_draft", detail: "This text has not been approved. Nothing was claimed or sent." } };
  }
  // 1. The deployment switch. Checked before any database call, so a closed deployment touches nothing.
  if (!deps.sendEnabled) {
    return { status: 403, body: { error: "sending_disabled_by_deployment", detail: "FC_EMAIL_SEND_ENABLED is not \"true\" on this function. Nothing was claimed or sent." } };
  }
  // 3. The exact phrase for this template and this number.
  if (req.confirm !== confirmPhrase(req.template, req.expected)) {
    return { status: 400, body: { error: "confirmation_mismatch", detail: `confirm must be exactly: ${confirmPhrase(req.template, req.expected)}` } };
  }

  // 2 and 4. The database window and the exact count, claimed atomically. Anything wrong here claims nobody.
  const claim = await deps.rpc("fc_email_claim_batch", { p_template: req.template, p_expected: req.expected });
  if (claim.error) return dbError(claim.error.message);
  const rows = ((claim.data as { rows?: ClaimedRow[] } | null)?.rows ?? []) as ClaimedRow[];
  if (rows.length !== req.expected) {
    // Cannot happen (the database refuses a different count). If it does, do not send: the claims stay, the people are not emailed.
    return { status: 500, body: { error: "claim_size_unexpected", detail: "The database returned a different number of people than approved. Nothing was sent." } };
  }

  const done = { queued: 0, skipped: 0, failed: 0, released: 0 };
  const failures: Array<{ user_id: string; error: string }> = [];
  let attempted = 0;
  for (const row of rows) {
    attempted += 1;
    const res = await deps.sendOne({
      template: req.template, email: row.email, userId: row.user_id, firstName: row.first_name,
      idempotencyKey: idempotencyKeyFor(req.template, row.user_id),
    });
    const status = res.queued ? "enqueued" : res.suppressed ? "skipped" : "failed";
    const mark = await deps.rpc("fc_email_mark", { p_user_id: row.user_id, p_template: req.template, p_status: status, p_error: res.error ?? null });
    if (status === "enqueued") done.queued += 1; else if (status === "skipped") done.skipped += 1; else done.failed += 1;
    if (status === "failed") failures.push({ user_id: row.user_id, error: (res.error ?? "unknown").slice(0, 200) });
    // Stop at the first failure, or when the record of what happened cannot be written. Never continue blind.
    if (status === "failed" || mark.error) break;
  }

  // Give back only the people this run never tried. An attempted claim (even a failed one) stays: it may have reached the person.
  const untried = rows.slice(attempted).map((r) => r.user_id);
  if (untried.length) {
    const rel = await deps.rpc("fc_email_release", { p_template: req.template, p_user_ids: untried });
    done.released = rel.error ? 0 : Number(rel.data ?? 0);
  }
  const stoppedEarly = attempted < rows.length;
  return {
    status: stoppedEarly || done.failed ? 502 : 200,
    body: { mode: "send", template: req.template, approved: req.expected, ...done, not_attempted: untried.length, stopped_early: stoppedEarly, failures },
  };
}
