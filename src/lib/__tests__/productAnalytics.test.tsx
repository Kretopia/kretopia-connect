/**
 * @vitest-environment jsdom
 * @vitest-environment-options { "url": "https://kretopia.com/profile?q=secret" }
 */
import { act, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { __resetCookieConsentMemory, hasAnalyticsConsent, readCookieConsent, saveCookieConsent } from "@/lib/cookieConsent";
import { CookieConsentDialog } from "@/components/consent/CookieConsentDialog";

const db = vi.hoisted(() => ({ count: 0 as number | null, error: null as unknown, asked: [] as unknown[][] }));
const auth = vi.hoisted(() => ({ user: null as { id: string; created_at?: string; email?: string } | null }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { from: (table: string) => ({ select: (...s: unknown[]) => ({ eq: (...e: unknown[]) => ({ neq: async (...n: unknown[]) => { db.asked.push([table, s, e, n]); return { count: db.count, error: db.error }; } }) }) }) },
}));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: auth.user }) }));

import { buildEvent, EVENT_ALLOWLIST, isoWeek, trackAppOpened, trackCosignRequested, trackPassportStarted, trackProjectCreated, trackSignup, type ProductEvent } from "@/lib/productAnalytics";
import { useProductAnalytics } from "@/hooks/useProductAnalytics";
import { isPosthogConfigured, POSTHOG_PUBLISHED, posthogKey } from "@/lib/posthogConfig";

const ID = "11111111-2222-4333-8444-555555555555", OTHER = "99999999-2222-4333-8444-555555555555", KEY = "phc_syntheticKey123";
const NOW = new Date("2026-12-22T10:00:00Z"), SENT = "kretopia:product-analytics-sent", CONSENT = "kretopia:cookie-consent";
const send = vi.fn(async (_url: string, _init: RequestInit) => ({ ok: true }));
const sent = () => send.mock.calls.map(([, init]) => JSON.parse(String(init.body)));
const env = (o: Record<string, unknown> = {}) => { for (const [k, v] of Object.entries({ VITE_FEATURE_POSTHOG: "true", VITE_POSTHOG_KEY: KEY, PROD: true, ...o })) vi.stubEnv(k, v as string); };
const flush = () => act(async () => { await Promise.resolve(); await Promise.resolve(); await Promise.resolve(); });

beforeEach(() => {
  localStorage.clear(); __resetCookieConsentMemory(); send.mockClear(); send.mockResolvedValue({ ok: true });
  Object.assign(db, { count: 0, error: null, asked: [] }); auth.user = null;
  vi.stubGlobal("fetch", send); vi.useFakeTimers({ now: NOW, toFake: ["Date"] }); env();
});
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); vi.useRealTimers(); });

describe("allowlist: no personal data or free text can be built into an event", () => {
  const loose = buildEvent as unknown as (e: string, id: unknown, p: Record<string, unknown>, now: Date, key: string) => unknown;
  const build = (e: string, id: unknown, p: Record<string, unknown> = {}) => loose(e, id, p, NOW, KEY);

  it("holds exactly the five agreed events", () => {
    expect(Object.keys(EVENT_ALLOWLIST)).toEqual(["signup", "passport_started", "first_project", "first_cosign", "return_visit"]);
  });
  it("a body is the key, the event, the internal ID, the time, the location opt-out and the listed properties: nothing else", () => {
    expect(build("signup", ID)).toEqual({ api_key: KEY, event: "signup", distinct_id: ID, timestamp: NOW.toISOString(), properties: { $geoip_disable: true } });
    expect(build("return_visit", ID, { signup_week: "2026-W10" })).toEqual({ api_key: KEY, event: "return_visit", distinct_id: ID, timestamp: NOW.toISOString(), properties: { $geoip_disable: true, signup_week: "2026-W10" } });
  });
  it("refuses an identity that is not an internal ID", () => {
    for (const id of ["person@example.invalid", "Test Person", "", `${ID} Test`, `x${ID}`, null, undefined, 7, { id: ID }]) expect(build("signup", id), String(id)).toBeNull();
  });
  it("refuses any event or property that is not listed", () => {
    for (const e of ["page_view", "Signup", "constructor", "toString", "__proto__"]) expect(build(e, ID), e).toBeNull();
    for (const p of ["email", "name", "$set", "$ip", "$current_url", "title", "signup_week"]) expect(build("signup", ID, { [p]: "x" }), p).toBeNull();
    expect(build("return_visit", ID, { signup_week: "2026-W10", email: "person@example.invalid" })).toBeNull();
    expect(build("return_visit", ID, { note: "2026-W10" })).toBeNull();
    expect(build("return_visit", ID)).toBeNull();
  });
  it("refuses a listed property whose value is not in its closed shape", () => {
    for (const v of ["hello", "person@example.invalid", "2026-W10 Test", "x2026-W10", "2026-W54", "2026-W00", "2026-W10\nx", 202610, null, ["2026-W10"]]) expect(build("return_visit", ID, { signup_week: v }), String(v)).toBeNull();
  });
  it("every allowed property has a closed pattern: anchored, no free text gets through", () => {
    for (const props of Object.values(EVENT_ALLOWLIST) as Record<string, RegExp>[]) for (const [name, re] of Object.entries(props)) {
      expect(re.source, name).toMatch(/^\^.*\$$/); expect(re.flags).not.toMatch(/[mg]/);
      for (const text of ["person@example.invalid", "Test Person", "a private brief", "+000 000 000", "https://example.invalid/x"]) expect(re.test(text), name).toBe(false);
    }
  });
});

describe("nothing leaves unless every condition holds", () => {
  const all = async () => { await trackSignup(ID); await trackPassportStarted(ID); await trackProjectCreated(ID, "p"); await trackCosignRequested(ID, "c"); await trackAppOpened({ id: ID, created_at: "2026-01-05T00:00:00Z" }); };
  const quiet = async () => { await all(); expect(send).not.toHaveBeenCalled(); expect(db.asked).toEqual([]); expect(localStorage.getItem(SENT)).toBeNull(); };

  it("flag off", async () => { saveCookieConsent(true); env({ VITE_FEATURE_POSTHOG: undefined }); await quiet(); });
  it("no key, or a key that is not a public project key", async () => {
    saveCookieConsent(true);
    for (const k of [undefined, "", "phx_personalKey123", "abc", "phc_short"]) { env({ VITE_POSTHOG_KEY: k }); await quiet(); }
  });
  it("no choice yet, or a no", async () => { await quiet(); saveCookieConsent(false); await quiet(); });
  it("development build", async () => { saveCookieConsent(true); env({ PROD: false }); await quiet(); });
  it("with a yes: the EU host, no cookie, no referrer, and neither the page address nor its query", async () => {
    saveCookieConsent(true); await all();
    expect(sent().map((b) => b.event)).toEqual(["signup", "passport_started", "first_project", "first_cosign", "return_visit"]);
    for (const [url, init] of send.mock.calls) {
      expect(url).toBe("https://eu.i.posthog.com/i/v0/e/");
      expect(init).toMatchObject({ method: "POST", credentials: "omit", referrerPolicy: "no-referrer" });
      expect(String(init.body)).not.toMatch(/kretopia\.com|secret/);
    }
  });
  it("a withdrawn yes stops the very next event", async () => { saveCookieConsent(true); await trackSignup(ID); saveCookieConsent(false); await trackPassportStarted(ID); expect(sent()).toHaveLength(1); });
});

describe("events happen once and mean what they say", () => {
  beforeEach(() => { saveCookieConsent(true); });

  it("once per person and device, also when called twice at once", async () => {
    await Promise.all([trackSignup(ID), trackSignup(ID)]); await trackSignup(ID); await trackSignup(OTHER);
    expect(sent().map((b) => b.distinct_id)).toEqual([ID, OTHER]);
  });
  it("a refused or failed request is tried again next time, and never throws", async () => {
    send.mockResolvedValueOnce({ ok: false }); await trackSignup(ID);
    send.mockRejectedValueOnce(new Error("offline")); await expect(trackSignup(ID)).resolves.toBeUndefined();
    await trackSignup(ID); await trackSignup(ID);
    expect(send).toHaveBeenCalledTimes(3);
  });
  it("opening the app: signup on the day the account was created, return_visit on later days, once a day", async () => {
    await trackAppOpened({ id: ID, created_at: "2026-12-22T00:00:01Z" }); await trackAppOpened({ id: ID, created_at: "2026-12-22T00:00:01Z" });
    expect(sent().map((b) => b.event)).toEqual(["signup"]);
    vi.setSystemTime(new Date("2026-12-23T00:00:05Z"));
    await trackAppOpened({ id: ID, created_at: "2026-12-22T00:00:01Z" }); await trackAppOpened({ id: ID, created_at: "2026-12-22T00:00:01Z" });
    vi.setSystemTime(new Date("2026-12-24T09:00:00Z"));
    await trackAppOpened({ id: ID, created_at: "2026-12-22T00:00:01Z" });
    expect(sent().map((b) => [b.event, b.properties.signup_week])).toEqual([["signup", undefined], ["return_visit", "2026-W52"], ["return_visit", "2026-W52"]]);
    expect(JSON.parse(localStorage.getItem(SENT)!)).toEqual([`signup:${ID}`, `return_visit:${ID}:2026-12-24`]);
  });
  it("an account without a readable creation date sends nothing", async () => { await trackAppOpened({ id: ID }); await trackAppOpened({ id: ID, created_at: "x" }); expect(send).not.toHaveBeenCalled(); });
  it("first means none before; an unreadable answer is not a first", async () => {
    db.count = 1; await trackProjectCreated(ID, "p1"); await trackCosignRequested(ID, "c1");
    db.count = null; await trackProjectCreated(ID, "p1");
    db.count = 0; db.error = { message: "x" }; await trackProjectCreated(ID, "p1");
    expect(send).not.toHaveBeenCalled();
    expect(db.asked[0]).toEqual(["projects", ["id", { count: "exact", head: true }], ["created_by", ID], ["id", "p1"]]);
    expect(db.asked[1]).toEqual(["credit_endorsements", ["id", { count: "exact", head: true }], ["requested_by", ID], ["credit_id", "c1"]]);
    db.error = null; await trackProjectCreated(ID, "p1"); await trackCosignRequested(ID, "c1");
    expect(sent().map((b) => b.event)).toEqual(["first_project", "first_cosign"]);
  });
  it("ISO weeks, including the turn of the year", () => {
    for (const [d, w] of [["2026-12-22", "2026-W52"], ["2027-01-03", "2026-W53"], ["2027-01-04", "2027-W01"], ["2024-12-30", "2025-W01"], ["2026-01-01", "2026-W01"]]) expect(isoWeek(new Date(`${d}T12:00:00Z`)), d).toBe(w);
  });
});

describe("the visit hook", () => {
  const Probe = () => { useProductAnalytics(); return null; };
  const user = { id: ID, created_at: "2026-01-05T00:00:00Z", email: "person@example.invalid" };

  it("counts a visit once the person says yes, never sends the email, and forgets its marks on a no", async () => {
    auth.user = user; render(<Probe />); await flush();
    expect(send).not.toHaveBeenCalled();
    act(() => { saveCookieConsent(true); }); await flush();
    expect(sent().map((b) => b.event)).toEqual(["return_visit"]);
    expect(JSON.stringify(sent())).not.toContain("example.invalid");
    expect(localStorage.getItem(SENT)).not.toBeNull();
    act(() => { saveCookieConsent(false); });
    expect(localStorage.getItem(SENT)).toBeNull();
  });
  it("counts the next day when an open tab is looked at again", async () => {
    saveCookieConsent(true); auth.user = user; render(<Probe />); await flush();
    vi.setSystemTime(new Date("2026-12-23T08:00:00Z"));
    act(() => { document.dispatchEvent(new Event("visibilitychange")); }); await flush();
    expect(sent()).toHaveLength(2);
  });
  it("signed out: nothing", async () => { saveCookieConsent(true); render(<Probe />); await flush(); expect(send).not.toHaveBeenCalled(); });
  it("off: listens to nothing", () => {
    env({ VITE_FEATURE_POSTHOG: undefined }); auth.user = user;
    const doc = vi.spyOn(document, "addEventListener"), win = vi.spyOn(window, "addEventListener");
    render(<Probe />);
    expect(doc.mock.calls.filter(([n]) => n === "visibilitychange")).toEqual([]);
    expect(win.mock.calls.filter(([n]) => String(n).startsWith("kretopia:"))).toEqual([]);
  });
});

describe("consent: a yes to Kretopia's own measurement is not a yes to PostHog", () => {
  const store = (version: number, analytics: boolean) => localStorage.setItem(CONSENT, JSON.stringify({ version, analytics, decidedAt: "x" }));

  it("off: the dialog, the version and earlier answers are as before", () => {
    env({ VITE_FEATURE_POSTHOG: undefined }); store(1, true);
    expect(hasAnalyticsConsent()).toBe(true);
    localStorage.clear(); render(<CookieConsentDialog />);
    expect(screen.getByRole("dialog")).toHaveTextContent("With your permission, we also measure how Kretopia is used, to make it better. No advertising trackers.");
    expect(document.body.textContent).not.toMatch(/PostHog/i);
    expect(saveCookieConsent(true).version).toBe(1);
  });
  it("flag on but no key: still as before", () => { env({ VITE_POSTHOG_KEY: "" }); store(1, true); expect(hasAnalyticsConsent()).toBe(true); });
  it("on: an earlier yes is asked again with PostHog named; an earlier no is not asked again", () => {
    store(1, true); expect(readCookieConsent()).toBeNull(); expect(hasAnalyticsConsent()).toBe(false);
    const { unmount } = render(<CookieConsentDialog />);
    expect(screen.getByRole("dialog")).toHaveTextContent("PostHog, a measurement service that keeps the data in the EU");
    act(() => { screen.getByRole("button", { name: "Customise" }).click(); });
    expect(screen.getByRole("dialog")).toHaveTextContent("sign-up, Passport started, first project, first Co-Sign, return visit");
    expect(screen.getByRole("switch", { name: "Analytics cookies" })).toHaveAttribute("aria-checked", "false");
    unmount(); store(1, false); render(<CookieConsentDialog />);
    expect(screen.queryByRole("dialog")).toBeNull();
  });
  it("a yes given with PostHog named holds, also after a rollback; an unknown version does not", () => {
    expect(saveCookieConsent(true).version).toBe(2); expect(hasAnalyticsConsent()).toBe(true);
    env({ VITE_FEATURE_POSTHOG: undefined }); expect(hasAnalyticsConsent()).toBe(true);
    __resetCookieConsentMemory();
    for (const v of [0, 3]) { store(v, true); expect(hasAnalyticsConsent(), String(v)).toBe(false); }
  });
});

describe("the switch in code: a published build receives no variables", () => {
  const none = () => env({ VITE_FEATURE_POSTHOG: undefined, VITE_POSTHOG_KEY: undefined });
  it("needs both the switch and a public project key", () => {
    none();
    expect(isPosthogConfigured({ enabled: true, key: KEY })).toBe(true);
    for (const p of [{ enabled: false, key: KEY }, { enabled: true, key: "" }, { enabled: true, key: "phx_personalKey123" }]) expect(isPosthogConfigured(p), p.key).toBe(false);
  });
  it("sends with the key written in code, and a local key wins over it", async () => {
    const before = { ...POSTHOG_PUBLISHED };
    try {
      none(); Object.assign(POSTHOG_PUBLISHED, { enabled: true, key: KEY }); saveCookieConsent(true);
      await trackSignup(ID); expect(sent().map((e) => e.api_key)).toEqual([KEY]);
      env({ VITE_POSTHOG_KEY: "phc_localKey4567890" }); expect(posthogKey()).toBe("phc_localKey4567890");
    } finally { Object.assign(POSTHOG_PUBLISHED, before); }
  });
});

const probeTypes = () => { // compile-time half of the allowlist: tsc fails if any of these becomes legal
  // @ts-expect-error unknown event
  void ("page_view" satisfies ProductEvent);
  // @ts-expect-error unknown property
  buildEvent("signup", ID, { email: "x" }, NOW, KEY);
  // @ts-expect-error missing property
  buildEvent("return_visit", ID, {}, NOW, KEY);
};
void probeTypes;
