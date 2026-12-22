// The ONLY place that talks to PostHog. No SDK: one fetch per event, so there is no autocapture, page address, referrer, form field, session replay or
// PostHog cookie. What may leave is the allowlist below and nothing else. Definitions and how to read the numbers: docs/product/PRODUCT_ANALYTICS.md.
import { supabase } from "@/integrations/supabase/client";
import { hasAnalyticsConsent } from "@/lib/cookieConsent";
import { isPosthogConfigured, POSTHOG_HOST, posthogKey } from "@/lib/posthogConfig";

/** event -> its allowed properties -> the exact shape of the value. A property needs a closed pattern here: free text cannot be described, so it cannot be sent. */
export const EVENT_ALLOWLIST = {
  signup: {},
  passport_started: {},
  first_project: {},
  first_cosign: {},
  return_visit: { signup_week: /^20\d{2}-W(0[1-9]|[1-4]\d|5[0-3])$/ },
} as const satisfies Record<string, Record<string, RegExp>>;

export type ProductEvent = keyof typeof EVENT_ALLOWLIST;
/** An event without properties takes `{}` and nothing else (a plain empty type would let any property through). */
export type ProductEventProps<E extends ProductEvent> = keyof (typeof EVENT_ALLOWLIST)[E] extends never ? Record<string, never> : { [K in keyof (typeof EVENT_ALLOWLIST)[E]]: string };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The exact body that would be sent, or null when anything in it is not on the allowlist. Types can be bypassed; this check cannot. */
export function buildEvent<E extends ProductEvent>(event: E, userId: string, props: ProductEventProps<E>, now: Date, key: string) {
  if (!Object.prototype.hasOwnProperty.call(EVENT_ALLOWLIST, event) || typeof userId !== "string" || !UUID.test(userId)) return null;
  const allowed = EVENT_ALLOWLIST[event] as Record<string, RegExp>;
  const given = props as Record<string, unknown>;
  const names = Object.keys(allowed);
  if (Object.keys(given).length !== names.length) return null;
  const properties: Record<string, string | boolean> = { $geoip_disable: true };
  for (const name of names) {
    const value = given[name];
    if (typeof value !== "string" || !allowed[name].test(value)) return null;
    properties[name] = value;
  }
  return { api_key: key, event, distinct_id: userId, timestamp: now.toISOString(), properties };
}

const isRealSite = () => import.meta.env.PROD && !/id-preview--|lovableproject\.com|lovable\.app$|^localhost$|^127\./.test(window.location.hostname);
/** Read again before every request, so a withdrawn yes stops the next event at once. */
const mayMeasure = () => isPosthogConfigured() && isRealSite() && hasAnalyticsConsent();

// What this device already sent, so an event does not repeat. Written only after a yes; removed when the yes is withdrawn.
const SENT_KEY = "kretopia:product-analytics-sent";
const inFlight = new Set<string>();
const readSent = (): string[] => {
  try {
    const list: unknown = JSON.parse(localStorage.getItem(SENT_KEY) ?? "[]");
    return Array.isArray(list) ? list.filter((x): x is string => typeof x === "string") : [];
  } catch { return []; }
};
const writeSent = (list: string[]) => { try { localStorage.setItem(SENT_KEY, JSON.stringify(list.slice(-20))); } catch { /* storage blocked: an event may repeat */ } };
export const forgetSentEvents = () => { try { localStorage.removeItem(SENT_KEY); } catch { /* nothing kept */ } };

async function sendOnce<E extends ProductEvent>(marker: string, event: E, userId: string, props: ProductEventProps<E>): Promise<void> {
  if (!mayMeasure() || inFlight.has(marker) || readSent().includes(marker)) return;
  const body = buildEvent(event, userId, props, new Date(), posthogKey()!);
  if (!body) return;
  inFlight.add(marker);
  try {
    const res = await fetch(`${POSTHOG_HOST}/i/v0/e/`, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
      credentials: "omit", referrerPolicy: "no-referrer", keepalive: true,
    });
    // One "already visited today" mark is enough: older days are dropped.
    if (res.ok && hasAnalyticsConsent()) writeSent([...readSent().filter((m) => event !== "return_visit" || !m.startsWith("return_visit:")), marker]);
  } catch { /* measurement never breaks the app; the next occasion tries again */ } finally {
    inFlight.delete(marker);
  }
}

const utcDay = (d: Date) => d.toISOString().slice(0, 10);

/** ISO week (Monday first, UTC) of a date, "2026-W52". */
export function isoWeek(date: Date): string {
  const d = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  d.setUTCDate(d.getUTCDate() + 4 - (d.getUTCDay() || 7)); // the Thursday of this week decides its year
  const week = Math.ceil(((d.getTime() - Date.UTC(d.getUTCFullYear(), 0, 1)) / 86_400_000 + 1) / 7);
  return `${d.getUTCFullYear()}-W${String(week).padStart(2, "0")}`;
}

export const trackSignup = (userId: string) => sendOnce(`signup:${userId}`, "signup", userId, {});
export const trackPassportStarted = (userId: string) => sendOnce(`passport_started:${userId}`, "passport_started", userId, {});

/** The app was opened by a signed-in person: `signup` on the UTC day the account was created, `return_visit` on any later day, once a day. */
export function trackAppOpened(user: { id: string; created_at?: string }): Promise<void> {
  const created = new Date(user.created_at ?? "");
  if (Number.isNaN(created.getTime())) return Promise.resolve();
  const today = utcDay(new Date());
  if (utcDay(created) === today) return trackSignup(user.id);
  return sendOnce(`return_visit:${user.id}:${today}`, "return_visit", user.id, { signup_week: isoWeek(created) });
}

/** Sent only when the backend confirms there was none before; an unreadable answer sends nothing. Off, or without consent, not even the question is asked. */
async function trackFirst(event: "first_project" | "first_cosign", userId: string, noneBefore: () => PromiseLike<{ count: number | null; error: unknown }>) {
  const marker = `${event}:${userId}`;
  if (!mayMeasure() || readSent().includes(marker)) return;
  try {
    const { count, error } = await noneBefore();
    if (!error && count === 0) await sendOnce(marker, event, userId, {});
  } catch { /* never breaks the action that just succeeded */ }
}

/** Call after a project was created by this person. */
export const trackProjectCreated = (userId: string, projectId: string) =>
  trackFirst("first_project", userId, () => supabase.from("projects").select("id", { count: "exact", head: true }).eq("created_by", userId).neq("id", projectId));

/** Call after a Co-Sign was requested by this person. Several people asked on the same first credit still count as the first. */
export const trackCosignRequested = (userId: string, creditId: string) =>
  trackFirst("first_cosign", userId, () => supabase.from("credit_endorsements").select("id", { count: "exact", head: true }).eq("requested_by", userId).neq("credit_id", creditId));
