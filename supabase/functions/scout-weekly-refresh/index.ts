// Scout's weekly refresh. One scheduled call a week; it walks the people who use Scout and, for each, asks scout-gigs for a
// "weekly" run: look for newly published opportunities, look again at the ones already on the list, take the closed and the
// outdated ones off, keep the saved ones.
//
// It holds no logic of its own: discovery, matching, de-duplication and revalidation are scout-gigs'. This function only decides
// who is next, so there is one scan implementation and one schedule, not two.
//
// Caller: the scheduler only (x-cron-secret), or an admin. It works through a bounded page of people per call and returns the
// cursor for the next page; the schedule calls it until `done` is true (see docs/security/SCOUT_WEEKLY_REFRESH_PASTE.sql).
import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";
import { z } from "npm:zod@4";
import { requireAdminOrCron } from "../_shared/admin-guard.ts";
import { corsFor } from "../_shared/guard.ts";

const Body = z.object({
  /** Continue after this user id (the previous call's `next`). */
  after: z.string().uuid().nullable().optional(),
  /** People per call. Each one is a full scan, so the page is small. */
  limit: z.number().int().min(1).max(25).optional(),
  /** How many pages this cycle has already walked. Set by the function when it continues itself. */
  hop: z.number().int().min(0).max(2000).optional(),
}).strict();

/** Stop starting new scans after this long: the runtime has a wall clock, and a scan can take a minute. */
const BUDGET_MS = 110_000;
const CONCURRENCY = 3;

serve(async (req) => {
  const cors = corsFor(req);
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

  const guard = await requireAdminOrCron(req);
  if (!guard.ok) return guard.response;

  const parsed = Body.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return json({ error: "Invalid request", fields: parsed.error.flatten().fieldErrors }, 400);
  const { after = null, limit = 10, hop = 0 } = parsed.data;

  const cronSecret = Deno.env.get("CRON_SECRET");
  if (!cronSecret) return json({ error: "Scheduler secret is not configured" }, 503);

  const url = Deno.env.get("SUPABASE_URL")!;
  const admin = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const startedAt = Date.now();

  // People who have opened Scout at least once: scout_preferences has one row per such person. Ordered by id, so a cursor
  // always moves forward and nobody is visited twice in one cycle.
  let query = admin.from("scout_preferences").select("user_id").order("user_id", { ascending: true }).limit(limit);
  if (after) query = query.gt("user_id", after);
  const { data: people, error } = await query;
  if (error) return json({ error: "Could not read who uses Scout" }, 500);

  const ids = ((people ?? []) as Array<{ user_id: string }>).map((p) => p.user_id);
  const results: Array<{ user_id: string; ok: boolean; inserted?: number; closed?: number }> = [];
  let last: string | null = after;

  const scan = async (userId: string) => {
    try {
      const res = await fetch(`${url}/functions/v1/scout-gigs`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-cron-secret": cronSecret },
        body: JSON.stringify({ user_id: userId, trigger: "weekly" }),
      });
      const body = await res.json().catch(() => ({}));
      results.push({ user_id: userId, ok: res.ok && !body?.error, inserted: body?.inserted, closed: body?.revalidated?.closed });
    } catch {
      results.push({ user_id: userId, ok: false });
    }
  };

  for (let i = 0; i < ids.length; i += CONCURRENCY) {
    if (Date.now() - startedAt > BUDGET_MS) break;
    const batch = ids.slice(i, i + CONCURRENCY);
    await Promise.allSettled(batch.map(scan));
    last = batch[batch.length - 1];
  }

  const visited = results.length;
  const done = ids.length < limit && visited === ids.length;
  // One scheduled call starts the cycle; each page hands the cursor to the next until everyone was visited. The cursor only moves
  // forward and the hop count is capped, so the chain always ends.
  if (!done && last && last !== after && hop < 2000) {
    const next = fetch(`${url}/functions/v1/scout-weekly-refresh`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-cron-secret": cronSecret },
      body: JSON.stringify({ after: last, limit, hop: hop + 1 }),
    }).then((r) => r.body?.cancel()).catch((e) => console.error("[scout-weekly] could not continue the cycle", e));
    const runtime = (globalThis as { EdgeRuntime?: { waitUntil?: (p: Promise<unknown>) => void } }).EdgeRuntime;
    if (runtime?.waitUntil) runtime.waitUntil(next);
  }
  return json({
    ok: true,
    visited,
    refreshed: results.filter((r) => r.ok).length,
    failed: results.filter((r) => !r.ok).length,
    added: results.reduce((n, r) => n + (r.inserted ?? 0), 0),
    closed: results.reduce((n, r) => n + (r.closed ?? 0), 0),
    next: last,
    // Done when the page came back short and all of it was visited.
    done,
  });
});
