import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { useState } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter } from "react-router-dom";
import { HelmetProvider } from "react-helmet-async";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

/**
 * The use case, end to end with the real Scout page, post form, All Sources list and search: a creator (Creator mode, never switched)
 * posts a barter collaboration for a photoshoot ("MODEL CALL — SANUR, BALI") and finds it in Scout and in the search under Scout.
 * Only the backend is replaced, by a small in-memory `opportunities` table; every other table is empty.
 */

interface Row { id: string; created_at: string; status: string; [k: string]: unknown }
const db = vi.hoisted(() => ({ rows: [] as Row[], inserted: [] as Array<Record<string, unknown>>, otherWrites: [] as string[] }));
const role = { admin: false };
const spies = vi.hoisted(() => ({ toast: vi.fn(), updateAccountType: vi.fn(), invoke: vi.fn() }));

vi.mock("@/hooks/useAuth", () => ({ useAuth: () => ({ user: { id: "u1", email: "creator@example.test" }, loading: false, subscriptionInfo: { tier: "free" } }) }));
vi.mock("@/hooks/useAccountTone", () => ({ useAccountTone: () => ({ tone: "creative", updateAccountType: spies.updateAccountType }) }));
vi.mock("@/hooks/useUserRole", () => ({ useUserRole: () => ({ isAdmin: role.admin, roles: role.admin ? ["admin"] : [], loading: false }) }));
vi.mock("@/hooks/useFeatureGate", () => ({ useFeatureGate: () => ({ guard: () => true }) }));
vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast: spies.toast }) }));
vi.mock("@/hooks/useVoiceSearch", () => ({ useVoiceSearch: () => ({ supported: false, status: "idle" }) }));
vi.mock("@/lib/analytics", () => ({ analytics: { featureUsed: vi.fn(), opportunityCreate: vi.fn() } }));
vi.mock("@/lib/scoutPeopleSearch", () => ({ SCOUT_PEOPLE_PAGE_SIZE: 50, scoutSearchTarget: (q: string) => `/scout?q=${q}`, searchScoutPeople: () => Promise.resolve({ users: [], hasMore: false }) }));
vi.mock("@/components/brand/KretoScene", () => ({ KretoScene: () => null }));
vi.mock("@/components/scout/ScoutKretoAssist", () => ({ ScoutKretoAssist: () => null }));
vi.mock("@/components/opportunity/AIJobDescriptionGenerator", () => ({ AIJobDescriptionGenerator: () => null }));

vi.mock("@/integrations/supabase/client", () => {
  const opportunitiesTable = () => {
    const filters: Array<(r: Row) => boolean> = [];
    let newestFirst = false;
    let max = 1000;
    let pendingInsert: Row | null = null;
    const q: Record<string, unknown> = {};
    q.select = () => q;
    q.in = (col: string, vals: string[]) => { filters.push((r) => vals.includes(String(r[col]))); return q; };
    q.eq = (col: string, v: unknown) => { filters.push((r) => r[col] === v); return q; };
    q.ilike = (col: string, pattern: string) => {
      const body = pattern.slice(1, -1).replace(/\\([\\%_])/g, "$1").toLowerCase();
      filters.push((r) => String(r[col] ?? "").toLowerCase().includes(body));
      return q;
    };
    q.order = (_c: string, o: { ascending: boolean }) => { newestFirst = !o.ascending; return q; };
    q.limit = (n: number) => { max = n; return q; };
    q.insert = (payload: Record<string, unknown>) => {
      db.inserted.push(payload);
      pendingInsert = { ...payload, id: `opp-${db.rows.length + 1}`, created_at: new Date().toISOString() } as Row;
      return q;
    };
    q.single = () => {
      if (pendingInsert) { db.rows.push(pendingInsert); const id = pendingInsert.id; pendingInsert = null; return Promise.resolve({ data: { id }, error: null }); }
      return Promise.resolve({ data: null, error: null });
    };
    q.maybeSingle = () => Promise.resolve({ data: null, error: null });
    q.then = (ok: (v: unknown) => unknown, bad: (e: unknown) => unknown) => {
      let data = db.rows.filter((r) => filters.every((f) => f(r)));
      if (newestFirst) data = [...data].sort((a, b) => b.created_at.localeCompare(a.created_at));
      return Promise.resolve({ data: data.slice(0, max), error: null }).then(ok, bad);
    };
    return q;
  };
  const otherTable = (table: string) => {
    const q: Record<string, unknown> = {};
    for (const m of ["select", "eq", "in", "gt", "gte", "lt", "neq", "not", "is", "or", "order", "limit", "range", "ilike", "abortSignal"]) q[m] = () => q;
    for (const m of ["insert", "update", "upsert", "delete"]) q[m] = () => { db.otherWrites.push(`${table}.${m}`); return q; };
    q.maybeSingle = () => Promise.resolve({ data: null, error: null });
    q.single = () => Promise.resolve({ data: null, error: null });
    q.then = (ok: (v: unknown) => unknown, bad: (e: unknown) => unknown) => Promise.resolve({ data: [], error: null }).then(ok, bad);
    return q;
  };
  return {
    supabase: {
      from: (t: string) => (t === "opportunities" ? opportunitiesTable() : otherTable(t)),
      auth: { getUser: () => Promise.resolve({ data: { user: { id: "u1" } } }), getSession: () => Promise.resolve({ data: { session: null } }) },
      functions: {
        invoke: (name: string, ...rest: unknown[]) => {
          spies.invoke(name, ...rest);
          if (name === "moderate-opportunity") return Promise.resolve({ data: { flagged: false }, error: null });
          // The scouting function answers with the listing it created and its claim token; the listing is stored like any other.
          if (name === "extract-gig-details") {
            db.rows.push({ id: "opp-scouted", title: "Model call — Sanur, Bali", type: "barter", status: "active", location: "Sanur, Bali", description: "Barter photoshoot, two models.", compensation: "Edited photos", image_url: null, claim_status: "unclaimed", scouted_by: "admin-1", created_at: new Date().toISOString() });
            return Promise.resolve({ data: { success: true, opportunity: { id: "opp-scouted", claim_token: "0123456789abcdef" } }, error: null });
          }
          return Promise.resolve({ data: null, error: { message: "skipped in test" } });
        },
      },
      storage: { from: () => ({ upload: () => Promise.resolve({ error: null }), getPublicUrl: () => ({ data: { publicUrl: "" } }) }) },
    },
  };
});

import Scout from "@/pages/Scout";
import { UnifiedSearchDropdown } from "@/components/search/UnifiedSearchDropdown";
import { clearPublicSearchMemory } from "@/lib/publicSearch";

const TITLE = "MODEL CALL — SANUR, BALI";
// Scout's list tidies shouting titles into "Model Call — Sanur, Bali"; the search shows the title as posted. Both are the same listing.
const TITLE_ANY_CASE = /model call — sanur, bali/i;

function Page() {
  const [client] = useState(() => new QueryClient({ defaultOptions: { queries: { retry: false } } }));
  return (
    <HelmetProvider>
      <QueryClientProvider client={client}>
        <MemoryRouter initialEntries={["/scout?tab=all"]}>
          <Scout />
          <UnifiedSearchDropdown variant="hero" intentSearch scopeSearch scope="scout" />
        </MemoryRouter>
      </QueryClientProvider>
    </HelmetProvider>
  );
}

beforeEach(() => {
  role.admin = false;
  db.rows = [];
  db.inserted = [];
  db.otherWrites = [];
  Object.values(spies).forEach((s) => s.mockClear());
  clearPublicSearchMemory();
  sessionStorage.clear();
  localStorage.clear();
});

describe("Ethan's case: a creator posts a barter collaboration for a photoshoot", () => {
  it("posts from Scout in Creator mode and finds it in Scout and in the search under Scout, without any mode switch", async () => {
    render(<Page />);

    // Before: nothing posted, nothing invented.
    const post = await screen.findByRole("button", { name: /Post an opportunity/ });
    expect(screen.queryByText(TITLE_ANY_CASE)).toBeNull();

    // The form opens on Collaboration (Creator mode); the creator picks Barter, which is one click away, no mode switch.
    fireEvent.click(post);
    expect(await screen.findByRole("heading", { name: "Post an opportunity" })).toBeInTheDocument();
    fireEvent.click(await screen.findByRole("button", { name: "Change" }));
    fireEvent.click(screen.getByText("Barter / Trade"));

    fireEvent.change(await screen.findByLabelText(/Title|What are you/i, { selector: "#post-title" }), { target: { value: TITLE } });
    fireEvent.change(document.querySelector("#post-description") as HTMLElement, { target: { value: "Photoshoot in Sanur for a new swimwear label. Looking for two models, 3 hours, golden hour." } });
    fireEvent.change(document.querySelector("#barter-offering") as HTMLElement, { target: { value: "Edited photos + a 2-night villa stay" } });
    fireEvent.change(document.querySelector("#barter-requesting") as HTMLElement, { target: { value: "3 hours of modelling and 1 Instagram Story" } });
    fireEvent.change(document.querySelector("#post-location") as HTMLElement, { target: { value: "Sanur, Bali" } });
    fireEvent.click(screen.getByRole("button", { name: /Post Barter Gig/ }));

    // The post: a real insert, active, owned by the creator, typed barter.
    await waitFor(() => expect(db.inserted).toHaveLength(1));
    expect(db.inserted[0]).toMatchObject({ title: TITLE, type: "barter", status: "active", created_by: "u1", location: "Sanur, Bali" });
    expect(spies.invoke).toHaveBeenCalledWith("moderate-opportunity", expect.anything());
    await waitFor(() => expect(spies.toast).toHaveBeenCalledWith(expect.objectContaining({ title: "Opportunity posted" })));

    // No mode switch: the account mode was never written, nothing but the opportunity was.
    expect(spies.updateAccountType).not.toHaveBeenCalled();
    expect(db.otherWrites).toEqual([]);

    // Scout: the All Sources list now shows it (the catalog was refreshed by the post).
    await waitFor(() => expect(screen.getAllByText(TITLE_ANY_CASE).length).toBeGreaterThan(0));

    // Search, Scout topic: found by its title, by words in any order, and shown with its type.
    const box = screen.getAllByRole("combobox").find((el) => el.tagName === "INPUT") as HTMLElement;
    fireEvent.change(box, { target: { value: "model bali" } });
    const results = await screen.findByRole("region", { name: "Search results" });
    await waitFor(() => expect(within(results).getByText(TITLE_ANY_CASE)).toBeInTheDocument());
  });

  it("shows an honest empty state in search when nothing has been posted", async () => {
    render(<Page />);
    const box = (await screen.findAllByRole("combobox")).find((el) => el.tagName === "INPUT") as HTMLElement;
    fireEvent.change(box, { target: { value: "model bali" } });
    const results = await screen.findByRole("region", { name: "Search results" });
    await waitFor(() => expect(results).toHaveTextContent(/couldn.t find an exact match for .model bali./));
    expect(results).not.toHaveTextContent(TITLE_ANY_CASE);
  });

  it("keeps the scouting button away from members who are not admins", async () => {
    render(<Page />);
    await screen.findByRole("button", { name: /Post an opportunity/ });
    expect(screen.queryByRole("button", { name: /Add from text or screenshot/ })).toBeNull();
  });

  it("an admin pastes the text, gets the listing and a claim link, and the listing shows in Scout", async () => {
    role.admin = true;
    render(<Page />);
    fireEvent.click(await screen.findByRole("button", { name: /Add from text or screenshot/ }));
    fireEvent.change(await screen.findByPlaceholderText(/Copy & paste the casting call/), { target: { value: "MODEL CALL — SANUR, BALI. Barter photoshoot, two models." } });
    fireEvent.click(screen.getByRole("button", { name: /Extract & Create Gig/ }));

    expect(await screen.findByDisplayValue("https://www.kretopia.com/claim-gig/0123456789abcdef")).toBeInTheDocument();
    expect(spies.invoke).toHaveBeenCalledWith("extract-gig-details", { body: expect.objectContaining({ text: expect.stringContaining("MODEL CALL"), source_platform: "facebook" }) });
    // Scout's list was refreshed by the creation, and says honestly that nobody has claimed it yet.
    await waitFor(() => expect(screen.getAllByText(TITLE_ANY_CASE).length).toBeGreaterThan(0));
    const card = (await screen.findAllByTestId("catalog-card")).find((c) => TITLE_ANY_CASE.test(c.textContent ?? ""))!;
    expect(card).toHaveTextContent("Scouted · not claimed yet");
    expect(card.querySelector('a[href="/opportunity/opp-scouted"]')).not.toBeNull();

    // Back from the dialog, the search under Scout finds the same listing and says the same thing.
    fireEvent.click(screen.getByRole("button", { name: "Scout Another" }));
    await waitFor(() => expect(screen.queryByDisplayValue(/claim-gig/)).toBeNull());
    const box = screen.getAllByRole("combobox").find((el) => el.tagName === "INPUT") as HTMLElement;
    fireEvent.change(box, { target: { value: "model bali" } });
    const results = await screen.findByRole("region", { name: "Search results" });
    await waitFor(() => expect(within(results).getByText(TITLE_ANY_CASE)).toBeInTheDocument());
    expect(results).toHaveTextContent("Scouted by Kretopia · not claimed yet");
  });
});
