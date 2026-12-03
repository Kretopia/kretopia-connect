import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const getSession = vi.fn();
const lookups = vi.hoisted(() => ({ n: 0 }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    auth: { getSession: (...a: unknown[]) => getSession(...a) },
    rpc: () => Promise.resolve({}),
    from: () => { lookups.n += 1; return { select: () => ({ eq: () => ({ eq: () => ({ maybeSingle: () => Promise.resolve({ data: { id: "c1" } }) }) }) }) }; },
  },
}));

import { lastKretoTiming, streamCopilot, warmPrimaryThread } from "../thriveCopilot";

const enc = new TextEncoder();
const sse = (text: string) => `data: ${JSON.stringify({ choices: [{ delta: { content: text } }] })}\n`;

function streamOf(chunks: string[], failAfter = false): ReadableStream<Uint8Array> {
  let i = 0;
  return new ReadableStream({
    pull(controller) {
      if (i < chunks.length) controller.enqueue(enc.encode(chunks[i++]));
      else if (failAfter) controller.error(new TypeError("network error"));
      else controller.close();
    },
  });
}

const run = async (response: Response | Error) => {
  vi.stubGlobal("fetch", vi.fn(() => (response instanceof Error ? Promise.reject(response) : Promise.resolve(response))));
  const out = { text: "", errors: [] as string[], done: 0 };
  await streamCopilot({
    messages: [{ role: "user", content: "pitch a senior full-stack software engineer" }],
    surface: "home",
    conversationId: "11111111-1111-4111-8111-111111111111",
    onDelta: (t) => { out.text += t; },
    onDone: () => { out.done += 1; },
    onError: (e) => { out.errors.push(e); },
  });
  return out;
};

beforeEach(() => getSession.mockResolvedValue({ data: { session: { access_token: "t", user: { id: "u1" } } } }));
afterEach(() => vi.unstubAllGlobals());

describe("streamCopilot", () => {
  it("delivers a complete reply once", async () => {
    const out = await run(new Response(streamOf([sse("Hello "), sse("there"), "data: [DONE]\n"]), { status: 200 }));
    expect(out).toEqual({ text: "Hello there", errors: [], done: 1 });
  });

  it("says the message is kept when the request never gets an answer", async () => {
    const out = await run(new TypeError("Load failed"));
    expect(out.done).toBe(0);
    expect(out.errors).toHaveLength(1);
    expect(out.errors[0]).toMatch(/Your message is kept/);
  });

  it("reports a connection that drops mid-reply instead of throwing, and keeps what arrived", async () => {
    const out = await run(new Response(streamOf([sse("Partial ")], true), { status: 200 }));
    expect(out.text).toBe("Partial ");
    expect(out.done).toBe(0);
    expect(out.errors).toEqual(["The reply was interrupted before it finished. Your message is saved: try again to get the full answer."]);
  });

  it("reports a drop before the first token as a network failure", async () => {
    const out = await run(new Response(streamOf([], true), { status: 200 }));
    expect(out.errors[0]).toMatch(/dropped before a reply arrived/);
  });

  it("surfaces the server's own error for a refused request", async () => {
    const out = await run(new Response(JSON.stringify({ error: "Invalid request." }), { status: 400 }));
    expect(out.errors).toEqual(["Invalid request."]);
  });

  it("looks the shared thread up once per page load, not once per message, and can do it ahead of the first message", async () => {
    const send = async () => {
      vi.stubGlobal("fetch", vi.fn(() => Promise.resolve(new Response(streamOf([sse("ok"), "data: [DONE]\n"]), { status: 200 }))));
      await streamCopilot({ messages: [{ role: "user", content: "hi" }], surface: "home", onDelta: () => {}, onDone: () => {}, onError: () => {} });
    };
    lookups.n = 0;
    warmPrimaryThread("u1");
    await send();
    await send();
    await send();
    expect(lookups.n).toBe(1);
  });

  it("records where the time went: until the server answered and until the first word", async () => {
    const out = await run(new Response(streamOf([sse("Hello"), "data: [DONE]\n"]), { status: 200, headers: { "Server-Timing": "identity;dur=40, checks;dur=60, total;dur=120" } }));
    expect(out.text).toBe("Hello");
    const t = lastKretoTiming();
    expect(t.serverTiming).toBe("identity;dur=40, checks;dur=60, total;dur=120");
    expect(typeof t.headersMs).toBe("number");
    expect(typeof t.firstTokenMs).toBe("number");
    expect(t.firstTokenMs!).toBeGreaterThanOrEqual(t.headersMs!);
  });
});
