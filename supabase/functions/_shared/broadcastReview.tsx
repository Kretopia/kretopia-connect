/// <reference types="npm:@types/react@18.3.1" />
// The admin broadcast, in three steps an admin can check: count who would get it, send a test to themself, then send to the number they confirmed.
// Called by send-broadcast-email when the request carries an `action`; a request without one keeps the older behaviour of that function.
//
// Nothing here has a silent fallback. No sender identity, no postal address, no opt-out check: the answer says which one is missing and nothing is sent.
// Who may be emailed is decided by bulk_email_gate through bulkDirectSend.ts, for the count and again for each person right before their message.
import * as React from "npm:react@18.3.1";
import { renderAsync } from "npm:@react-email/components@0.0.22";
import { Cta, KretopiaEmail, P } from "./email-kit.tsx";
import { DIRECT_BULK_NOT_READY, directBulkReady, sendDirectBulk } from "./bulkDirectSend.ts";
import { BULK_GATE_FLAG, bulkGateEnabled, checkBulkGate } from "./bulkEmailPolicy.ts";
import { readBulkSenderEnv, senderFieldsFor } from "./bulkSenderIdentity.ts";
import { getUnsubscribeToken, SITE_URL } from "./weeklyEmail.ts";

const FROM_DOMAIN = "kretopia.com";
/** The company's postal address, shown at the bottom of every broadcast. No default: a real send is refused while it is empty. */
const POSTAL_ADDRESS_KEY = "BULK_POSTAL_ADDRESS";
const POSTAL_ADDRESS_PLACEHOLDER = "[COMPANY_POSTAL_ADDRESS]";

/** One request handles this many people, or this long, whichever comes first: a platform time limit would cut a longer run in the middle. */
export const BATCH_SIZE = 40;
const BATCH_MS = 60_000;

export const BROADCAST_SEGMENTS = ["all", "signed_in_within", "not_signed_in_for", "never_signed_in"] as const;
export type BroadcastSegment = (typeof BROADCAST_SEGMENTS)[number];
interface Audience { segment: BroadcastSegment; days: number | null }
interface Content { subject: string; body: string; ctaText: string; ctaUrl: string }
interface Member { userId: string; name: string | null; email: string }

export interface BroadcastMail { from: string; replyTo?: string; to: string[]; subject: string; html: string; text: string; headers: Record<string, string> }
interface Context {
  /** The signed-in admin. The test goes to their own address and nowhere else. */
  adminId: string | null;
  env: (key: string) => string | undefined;
  send: (mail: BroadcastMail) => Promise<{ error: { message?: string } | null }>;
  now?: () => number;
}
type Answer = { status: number; json: Record<string, unknown> };
// deno-lint-ignore no-explicit-any -- the supabase client, as in bulkDirectSend.ts
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = any;

const refuse = (status: number, error: string): Answer => ({ status, json: { error } });
const text = (v: unknown) => (typeof v === "string" ? v.trim() : "");

function readAudience(raw: Record<string, unknown>): Audience | string {
  const segment = BROADCAST_SEGMENTS.find((s) => s === raw.segment);
  if (!segment) return "Choose who gets this email.";
  if (segment === "all" || segment === "never_signed_in") return { segment, days: null };
  const days = raw.days;
  if (typeof days !== "number" || !Number.isInteger(days) || days < 1 || days > 3650) return "Enter a number of days.";
  return { segment, days };
}

function readContent(raw: Record<string, unknown>): Content | string {
  const content = { subject: text(raw.subject).replace(/\s+/g, " "), body: text(raw.body), ctaText: text(raw.ctaText), ctaUrl: text(raw.ctaUrl) };
  if (!content.subject || !content.body) return "A subject and a message are required.";
  if (!content.ctaText !== !content.ctaUrl) return "The button needs both a text and a link.";
  if (content.ctaUrl && !/^https:\/\/[^\s/]+\.[^\s]+$/i.test(content.ctaUrl)) return "The button link must start with https://";
  return content;
}

/** Sign-in dates only. Someone who never signs out can look absent while they still use the site, so the screen says "signed in", not "active". */
export function inSegment(lastSignIn: string | null | undefined, { segment, days }: Audience, now: number): boolean {
  if (segment === "all") return true;
  const at = lastSignIn ? Date.parse(lastSignIn) : NaN;
  if (Number.isNaN(at)) return segment === "never_signed_in";
  const since = now - (days ?? 0) * 86_400_000;
  return segment === "signed_in_within" ? at >= since : segment === "not_signed_in_for" ? at < since : false;
}

/** Everyone with a profile and an address who is in the segment, always in the same order so a run can continue where it stopped. */
async function members(db: Db, audience: Audience, now: number): Promise<Member[]> {
  const accounts = new Map<string, { email: string; lastSignIn: string | null }>();
  for (let page = 1; ; page++) {
    const { data, error } = await db.auth.admin.listUsers({ page, perPage: 1000 });
    if (error) throw new Error("Could not read the accounts");
    const users = (data?.users ?? []) as Array<{ id: string; email?: string; last_sign_in_at?: string | null }>;
    for (const u of users) if (u.email) accounts.set(u.id, { email: u.email, lastSignIn: u.last_sign_in_at ?? null });
    if (users.length < 1000) break;
  }
  const found: Member[] = [];
  for (let after = ""; ; ) {
    const query = db.from("profiles").select("user_id, full_name").order("user_id").limit(1000);
    const { data, error } = await (after ? query.gt("user_id", after) : query);
    if (error) throw new Error("Could not read the profiles");
    const rows = (data ?? []) as Array<{ user_id: string; full_name: string | null }>;
    for (const row of rows) {
      const account = accounts.get(row.user_id);
      if (account && inSegment(account.lastSignIn, audience, now)) found.push({ userId: row.user_id, name: row.full_name, email: account.email });
    }
    if (rows.length < 1000) return found;
    after = rows[rows.length - 1].user_id;
  }
}

/** How many of them would get it now, and why the others would not. Reads only. Null when the check cannot be asked: an unknown count is not a count. */
async function count(db: Db, people: Member[]): Promise<{ willReceive: number; skipped: Record<string, number> } | null> {
  const skipped: Record<string, number> = {};
  let willReceive = 0;
  for (let i = 0; i < people.length; i += 10) {
    const answers = await Promise.all(people.slice(i, i + 10).map((p) => checkBulkGate(db, { enabled: true, bulk: true, email: p.email, template: "broadcast" })));
    for (const a of answers) {
      if (a.allow) willReceive++;
      else if (a.retryable) return null;
      else skipped[a.reason] = (skipped[a.reason] ?? 0) + 1;
    }
  }
  return { willReceive, skipped };
}

export const BroadcastEmail = ({ name, content, address, signature, unsubscribeUrl }: { name?: string | null; content: Content; address: string; signature: string; unsubscribeUrl: string }) => (
  <KretopiaEmail
    preview={content.body.split("\n")[0].slice(0, 120)}
    title={content.subject}
    actions={content.ctaUrl ? <Cta href={content.ctaUrl}>{content.ctaText}</Cta> : undefined}
    note={address}
    unsubscribeUrl={unsubscribeUrl}
  >
    <P>Hi {name?.trim() || "Creative"},</P>
    {content.body.split("\n").filter((line) => line.trim()).map((line, i) => <P key={i}>{line}</P>)}
    <P>{signature}</P>
  </KretopiaEmail>
);

export async function reviewedBroadcast(db: Db, raw: Record<string, unknown>, ctx: Context): Promise<Answer> {
  const { action } = raw;
  if (action !== "preview" && action !== "test" && action !== "send") return refuse(400, "Unknown action");
  if (!ctx.adminId) return refuse(403, "Sign in as an admin to use this.");
  if (!bulkGateEnabled(ctx.env(BULK_GATE_FLAG)) || !(await directBulkReady(db, "broadcast"))) return refuse(503, DIRECT_BULK_NOT_READY);

  const clock = ctx.now ?? Date.now;
  const started = clock();
  const sender = senderFieldsFor("founder", readBulkSenderEnv(ctx.env), { siteName: "Kretopia", fromDomain: FROM_DOMAIN });
  const address = text(ctx.env(POSTAL_ADDRESS_KEY));

  if (action === "preview") {
    const audience = readAudience(raw);
    if (typeof audience === "string") return refuse(400, audience);
    const people = await members(db, audience, started);
    const counted = await count(db, people);
    if (!counted) return refuse(503, DIRECT_BULK_NOT_READY);
    return { status: 200, json: { matched: people.length, ...counted, from: sender.ok ? sender.fields.from : null, postalAddress: !!address } };
  }

  const content = readContent(raw);
  if (typeof content === "string") return refuse(400, content);
  if (!sender.ok) return refuse(503, `The sender is not set up (${sender.reason}). Nothing was sent.`);
  const signature = `— ${sender.fields.from.replace(/ <.*$/, "")}`;

  const mail = async (person: { email: string; name?: string | null }, unsubscribeUrl: string, subject = content.subject): Promise<BroadcastMail> => {
    const email = <BroadcastEmail name={person.name} content={content} address={address || POSTAL_ADDRESS_PLACEHOLDER} signature={signature} unsubscribeUrl={unsubscribeUrl} />;
    return { from: sender.fields.from, replyTo: sender.fields.reply_to, to: [person.email], subject, html: await renderAsync(email), text: await renderAsync(email, { plainText: true }), headers: { "List-Unsubscribe": `<${unsubscribeUrl}>` } };
  };

  if (action === "test") {
    const { data } = await db.auth.admin.getUserById(ctx.adminId);
    const email = data?.user?.email as string | undefined;
    if (!email) return refuse(400, "Your account has no email address.");
    const token = await getUnsubscribeToken(db, email);
    if (!token) return refuse(409, "Your address has unsubscribed from Kretopia emails, so the test was not sent.");
    const { data: profile } = await db.from("profiles").select("full_name").eq("user_id", ctx.adminId).maybeSingle();
    // Not written to email_send_log as a broadcast: a test must not use up the admin's own turn in the frequency cap.
    const { error } = await ctx.send(await mail({ email, name: profile?.full_name }, `${SITE_URL}/unsubscribe?token=${token}`, `[Test] ${content.subject}`));
    return error ? refuse(502, `The email provider refused the test: ${error.message ?? "unknown"}`) : { status: 200, json: { sentTo: email } };
  }

  if (!address) return refuse(503, `The company's postal address is not set (${POSTAL_ADDRESS_KEY}). Nothing was sent.`);
  const audience = readAudience(raw);
  if (typeof audience === "string") return refuse(400, audience);
  const after = text(raw.after);
  const people = await members(db, audience, started);
  if (!after) {
    // The number the admin confirmed must still be the number: otherwise nothing leaves and they confirm the new one.
    const counted = await count(db, people);
    if (!counted) return refuse(503, DIRECT_BULK_NOT_READY);
    if (counted.willReceive !== raw.confirmed || counted.willReceive === 0) return { status: 200, json: { changed: true, matched: people.length, ...counted } };
  }

  const waiting = after ? people.filter((p) => p.userId > after) : people;
  const result = { sent: 0, failed: 0, skipped: 0, stopped: null as string | null, next: null as string | null };
  const failures = new Set<string>();
  let done = 0;
  for (const person of waiting) {
    if (done === BATCH_SIZE || clock() - started > BATCH_MS) { result.next = waiting[done - 1].userId; break; }
    const one = await sendDirectBulk(db, { template: "broadcast", email: person.email }, async (url) => (await ctx.send(await mail(person, url))).error);
    if (one.outcome === "stopped") { result.stopped = one.reason; break; }
    result[one.outcome]++;
    if (one.outcome === "failed") failures.add(one.reason.slice(0, 200));
    done++;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  return { status: 200, json: { ...result, failures: [...failures].slice(0, 5) } };
}
