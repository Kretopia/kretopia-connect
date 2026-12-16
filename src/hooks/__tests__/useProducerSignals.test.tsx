import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";

const db = vi.hoisted(() => ({ tables: {} as Record<string, { data?: unknown; count?: number; error?: unknown } | "throw">, inbox: null as unknown }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: (t: string) => {
      const r = db.tables[t];
      const b: Record<string, unknown> = {};
      for (const m of ["select", "eq", "order"]) b[m] = () => b;
      const settle = () => (r === "throw" ? Promise.reject(new Error("net")) : Promise.resolve({ data: null, count: null, error: null, ...(r ?? {}) }));
      b.maybeSingle = settle;
      b.then = (res: (v: unknown) => unknown, rej: (e: unknown) => unknown) => settle().then(res, rej);
      return b;
    },
  },
}));
vi.mock("@/lib/booking/bookingStudioApi", () => ({ fetchInbox: async () => { if (db.inbox === "throw") throw new Error("not a booking owner"); return db.inbox; } }));

import { useProducerSignals } from "../useProducerSignals";

const wrap = ({ children }: { children: ReactNode }) => <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>{children}</QueryClientProvider>;
const run = async () => { const r = renderHook(() => useProducerSignals("u1"), { wrapper: wrap }); await waitFor(() => expect(r.result.current.data).toBeDefined()); return r.result.current.data!; };

beforeEach(() => {
  db.tables = {
    profiles: { data: { full_name: "Jane", role: "Editor", bio: "Cuts films.", primary_intents: ["gigs"], primary_intent: "gigs" } },
    credits: { count: 3 },
    credit_endorsements: { data: [] },
  };
  db.inbox = { enquiries: [{}, {}], upcoming: [{ start_at: "2026-12-17T10:00:00Z", title: "Mix review" }], awaiting_client: [], claims: [], exceptions: [], to_close: [] };
});

describe("useProducerSignals", () => {
  it("reads each part and keeps counts as counts", async () => {
    const s = await run();
    expect(s.enquiries).toBe(2);
    expect(s.nextSession).toEqual({ startAt: "2026-12-17T10:00:00Z", title: "Mix review" });
    expect(s.passport).toMatchObject({ creditCount: 3, profile: { full_name: "Jane" } });
    expect(s.intents).toEqual(["gigs"]);
    expect(s.cosign).toEqual({ waiting: 0, openHref: null });
  });
  it("a part that cannot be read is unknown (null), never zero, and the others still count", async () => {
    db.inbox = "throw";
    db.tables.credit_endorsements = { error: { code: "42501" } };
    const s = await run();
    expect(s.enquiries).toBeNull();
    expect(s.nextSession).toBeNull();
    expect(s.cosign).toBeNull();
    expect(s.passport).toBeNull(); // the Passport also needs the sent requests
    expect(s.intents).toEqual(["gigs"]);
  });
  it("a Co-Sign waiting with a token opens that request", async () => {
    db.tables.credit_endorsements = { data: [{ token: "a b" }, { token: null }] };
    const s = await run();
    expect(s.cosign).toEqual({ waiting: 2, openHref: "/credit-verify?token=a%20b" });
  });
});
