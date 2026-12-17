// P9: usefulness events for Kreto's drafts. Only enumerated values and one number leave the browser; the text is compared locally.
import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";

const rpc = vi.hoisted(() => ({ result: { error: null as unknown }, calls: [] as [string, Record<string, unknown>][] }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc: async (fn: string, args: Record<string, unknown>) => { rpc.calls.push([fn, args]); return rpc.result; } } }));

import { editRatio, noteDrafted, noteEdited, noteUsed, resetDraftEvents } from "@/lib/kretoDraftEvents";
import { KRETO_EVENT_KINDS, KRETO_EVENT_NAMES, KRETO_EVENT_SURFACES, logKretoEvent, logProducerEvent, resetProducerEvents } from "@/lib/kretoProducerEvents";

const flush = () => new Promise((r) => setTimeout(r, 0));
beforeEach(() => { resetDraftEvents(); resetProducerEvents(); rpc.result = { error: null }; rpc.calls = []; });

describe("editRatio", () => {
  it("0 when used as drafted, 1 when fully rewritten, in between otherwise", () => {
    expect(editRatio("Hello there, I would love to help", "Hello there, I would love to help")).toBe(0);
    expect(editRatio("one two three four", "alpha beta gamma delta")).toBe(1);
    expect(editRatio("one two three four", "one two three five")).toBeCloseTo(0.25, 5);
  });
  it("ignores case and spacing, and an empty pair is 0", () => {
    expect(editRatio("Hello   World", "hello world")).toBe(0);
    expect(editRatio("", "")).toBe(0);
  });
});

describe("the draft's life", () => {
  it("drafted, edited once, then accepted with how much changed", async () => {
    noteDrafted("application_draft", "scout", "I shot three music videos last year");
    noteEdited("application_draft", "I shot three music videos last year and a short");
    noteEdited("application_draft", "I shot three music videos last year and a short film");
    noteUsed("application_draft", "I shot three music videos last year and a short film");
    await flush();
    expect(rpc.calls.map((c) => c[1].p_event)).toEqual(["drafted", "edited", "accepted"]);
    const accepted = rpc.calls[2][1];
    expect(accepted).toMatchObject({ p_kind: "application_draft", p_surface: "scout", p_draft_changed: true });
    expect(accepted.p_edit_ratio).toBeGreaterThan(0);
    expect(accepted.p_edit_ratio).toBeLessThan(1);
  });
  it("a draft used as it was says so", async () => {
    noteDrafted("collab_brief_draft", "collab_request", "A short film about a lighthouse");
    noteUsed("collab_brief_draft", "A short film about a lighthouse");
    await flush();
    expect(rpc.calls[1][1]).toMatchObject({ p_event: "accepted", p_draft_changed: false, p_edit_ratio: 0 });
  });
  it("text written by hand, with no Kreto draft behind it, records nothing", async () => {
    noteEdited("application_draft", "my own words");
    noteUsed("application_draft", "my own words");
    await flush();
    expect(rpc.calls).toEqual([]);
  });
  it("a draft is counted once: using it again, or an empty text, adds nothing", async () => {
    noteDrafted("application_draft", "scout", "Hello world");
    noteUsed("application_draft", "");
    noteUsed("application_draft", "Hello world");
    noteUsed("application_draft", "Hello world");
    await flush();
    expect(rpc.calls.filter((c) => c[1].p_event === "accepted").length).toBe(1);
  });
  it("editing back to the draft's own text is not an edit", async () => {
    noteDrafted("application_draft", "scout", "Hello world");
    noteEdited("application_draft", "Hello world");
    await flush();
    expect(rpc.calls.map((c) => c[1].p_event)).toEqual(["drafted"]);
  });
  it("nothing but enumerated values, a boolean and a number ever goes to the database, never the text", async () => {
    const secret = "My rate is 1500 EUR, call me on +33 6 12 34 56 78";
    noteDrafted("application_draft", "scout", secret);
    noteEdited("application_draft", secret + " thanks");
    noteUsed("application_draft", secret + " thanks");
    await flush();
    for (const [fn, args] of rpc.calls) {
      expect(fn).toBe("log_kreto_event");
      expect(Object.keys(args).every((k) => ["p_kind", "p_surface", "p_event", "p_draft_changed", "p_edit_ratio"].includes(k))).toBe(true);
      expect(JSON.stringify(args)).not.toMatch(/1500|\+33|rate|thanks/);
    }
  });
  it("a missing database function never reaches the screen", async () => {
    rpc.result = { error: { code: "PGRST202", message: "Could not find the function public.log_kreto_event" } };
    expect(() => noteDrafted("application_draft", "scout", "x y")).not.toThrow();
    await flush();
    expect(() => noteUsed("application_draft", "x y z")).not.toThrow();
    await flush();
    expect(rpc.calls.length).toBe(1); // it stopped asking after the first miss
  });
});

describe("logKretoEvent", () => {
  it("keeps the producer card's call exactly as it was", async () => {
    await logProducerEvent("enquiry_to_answer", "opened");
    expect(rpc.calls[0]).toEqual(["log_kreto_event", { p_kind: "enquiry_to_answer", p_surface: "kreto_page", p_event: "opened" }]);
  });
  it("clamps a ratio into 0..1 and drops one that is not a number", async () => {
    await logKretoEvent("application_draft", "accepted", "scout", { draftChanged: true, editRatio: 7 });
    await logKretoEvent("application_draft", "accepted", "scout", { editRatio: Number.NaN });
    expect(rpc.calls[0][1].p_edit_ratio).toBe(1);
    expect("p_edit_ratio" in rpc.calls[1][1]).toBe(false);
  });
});

describe("the app's lists match the migration", () => {
  const sql = readFileSync("supabase/migrations/20261217100000_kreto_proposal_events.sql", "utf8");
  const listOf = (column: string) => {
    const m = sql.match(new RegExp(`${column}\\s+text not null check \\(${column} in \\(([^)]*)\\)`));
    expect(m, column).not.toBeNull();
    return [...m![1].matchAll(/'([a-z_]+)'/g)].map((x) => x[1]);
  };
  it("kinds, surfaces and events", () => {
    expect(listOf("kind")).toEqual([...KRETO_EVENT_KINDS]);
    expect(listOf("surface")).toEqual([...KRETO_EVENT_SURFACES]);
    expect(listOf("event")).toEqual([...KRETO_EVENT_NAMES]);
  });
  it("the estimates table covers every kind", () => {
    const rows = [...sql.slice(sql.indexOf("insert into public.kreto_time_estimates")).matchAll(/\('([a-z_]+)', \d+\)/g)].map((m) => m[1]).sort();
    expect(rows).toEqual([...KRETO_EVENT_KINDS].sort());
  });
});
