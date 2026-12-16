import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, Route, Routes } from "react-router-dom";

const h = vi.hoisted(() => ({ rpc: vi.fn(), invoke: vi.fn(), flag: true }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc: (...a: unknown[]) => h.rpc(...a), functions: { invoke: (...a: unknown[]) => h.invoke(...a) } } }));
vi.mock("@/lib/featureFlags", () => ({ isFeatureEnabled: () => h.flag }));

import StageReview from "../StageReview";

const row = (over: Record<string, unknown> = {}) => ({
  turn_id: "t1", candidate_user_id: "u1", username: "ann", full_name: "Ann Lee", avatar_url: null, started_at: "2026-12-20T18:05:00Z", ended_at: "2026-12-20T18:07:00Z",
  transcript_id: "tr1", recording_status: "ready", offset_seconds: 300, length_seconds: 120, consent: true, decision: "undecided", scores: {}, notes: [], released_label: null, ...over,
});
const base = (rows: unknown[], over: Record<string, unknown> = {}) => ({
  stage: { id: "s1", title: "Scout night", type: "scout", status: "ended", recording_enabled: true, review_enabled: true },
  criteria: ["Voice", "Presence", "Fit"], rubric_locked: false, recordings_without_start_time: 0, rows, ...over,
});

let queueData: unknown;
const calls = () => h.rpc.mock.calls.filter((c) => c[0] !== "stage_audition_queue");

function setup() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={["/stages/stage/s1/review"]}>
        <Routes><Route path="/stages/stage/:id/review" element={<StageReview embedded />} /></Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  h.rpc.mockReset(); h.invoke.mockReset(); h.flag = true;
  queueData = base([row(), row({ turn_id: "t2", candidate_user_id: "u2", username: "ben", full_name: "Ben Ray", offset_seconds: 600, consent: false, decision: "shortlist", scores: { "1": 5 }, notes: [{ id: "n1", at_seconds: 612, body: "Warm opening" }] })]);
  h.rpc.mockImplementation(async (fn: string) => (fn === "stage_audition_queue" ? { data: queueData, error: null } : { data: {}, error: null }));
  h.invoke.mockResolvedValue({ data: { download_link: "https://example.invalid/rec.mp4" }, error: null });
});

describe("StageReview", () => {
  it("says it is not switched on, and asks the database nothing, while the flag is off", () => {
    h.flag = false; setup();
    expect(screen.getByText(/isn't switched on/)).toBeTruthy();
    expect(h.rpc).not.toHaveBeenCalled();
  });

  it("a backend without the review functions says so: it is not an empty queue", async () => {
    h.rpc.mockResolvedValue({ data: null, error: { code: "PGRST202", message: "Could not find the function public.stage_audition_queue" } });
    setup();
    expect(await screen.findByText(/isn't switched on for this account yet/)).toBeTruthy();
    expect(screen.queryByText(/No one has taken a turn/)).toBeNull();
  });

  it("a visitor who is not the host is told so", async () => {
    h.rpc.mockResolvedValue({ data: null, error: { code: "42501", message: "sa_not_host: only the host of this stage" } });
    setup();
    expect(await screen.findByText("Only the host of this stage can review its auditions.")).toBeTruthy();
  });

  it("a stage with no turns says so", async () => {
    queueData = base([]); setup();
    expect(await screen.findByText(/No one has taken a turn on this stage yet/)).toBeTruthy();
  });

  it("lists candidates in order with their state, and flags a missing consent only when the stage collects it", async () => {
    setup();
    const list = await screen.findByRole("list", { name: "Candidates" });
    const items = within(list).getAllByRole("listitem");
    expect(items).toHaveLength(2);
    expect(items[0].textContent).toContain("1. Ann Lee");
    expect(items[0].textContent).toContain("Not rated");
    expect(items[1].textContent).toContain("Shortlist");
    expect(items[1].textContent).toContain("5 / 5 · 1 of 3 rated");
    expect(items[1].textContent).toContain("Consent missing");
    expect(items[0].textContent).not.toContain("Consent missing");
  });

  it("does not cry 'consent missing' on a stage that never collected it, and says what is true instead", async () => {
    queueData = base([row({ consent: false })], { stage: { id: "s1", title: "Scout night", type: "scout", status: "ended", recording_enabled: true, review_enabled: false } });
    setup();
    await screen.findByRole("list", { name: "Candidates" });
    expect(screen.queryByText("Consent missing")).toBeNull();
    expect(screen.getByRole("note").textContent).toMatch(/doesn't keep a consent record/);
  });

  it("rating a criterion asks the database, and the screen follows the database's answer", async () => {
    setup();
    await screen.findByRole("list", { name: "Candidates" });
    queueData = base([row({ scores: { "1": 4 } }), (queueData as { rows: unknown[] }).rows[1]]);
    fireEvent.click(screen.getByRole("radio", { name: "Voice: 4 of 5" }));
    await waitFor(() => expect(calls()).toContainEqual(["stage_audition_save_review", { p_turn: "t1", p_decision: null, p_scores: { "1": 4 } }]));
    await waitFor(() => expect(screen.getByRole("radio", { name: "Voice: 4 of 5" }).getAttribute("aria-checked")).toBe("true"));
  });

  it("a rating that fails to save says so and does not look saved", async () => {
    setup();
    await screen.findByRole("list", { name: "Candidates" });
    h.rpc.mockImplementation(async (fn: string) => (fn === "stage_audition_queue" ? { data: queueData, error: null } : { data: null, error: { code: "22023", message: "boom" } }));
    fireEvent.click(screen.getByRole("radio", { name: "Voice: 2 of 5" }));
    expect((await screen.findByRole("alert")).textContent).toBe("That didn't save. Nothing changed.");
    expect(screen.getByRole("radio", { name: "Voice: 2 of 5" }).getAttribute("aria-checked")).toBe("false");
  });

  it("the decision is private, and says nothing is sent", async () => {
    setup();
    await screen.findByRole("list", { name: "Candidates" });
    expect(screen.getByText(/Only you see this. The candidate is told nothing/)).toBeTruthy();
    fireEvent.click(screen.getByRole("radio", { name: "Pass" }));
    await waitFor(() => expect(calls()).toContainEqual(["stage_audition_save_review", { p_turn: "t1", p_decision: "pass", p_scores: null }]));
  });

  it("adds a note at a typed position, refuses a position that is not one, and never saves an empty note", async () => {
    setup();
    await screen.findByRole("list", { name: "Candidates" });
    const save = screen.getByRole("button", { name: "Save note" }) as HTMLButtonElement;
    expect(save.disabled).toBe(true);
    fireEvent.change(screen.getByLabelText("Add a note"), { target: { value: "Flat on the bridge" } });
    fireEvent.change(screen.getByLabelText("At"), { target: { value: "1:7" } });
    expect(save.disabled).toBe(true);
    expect(screen.getByText("Use minutes and seconds, like 1:23.")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("At"), { target: { value: "5:42" } });
    expect(save.disabled).toBe(false);
    fireEvent.click(save);
    await waitFor(() => expect(calls()).toContainEqual(["stage_audition_add_note", { p_turn: "t1", p_at_seconds: 342, p_body: "Flat on the bridge" }]));
  });

  it("moves between candidates and shows each one's own notes", async () => {
    setup();
    await screen.findByRole("list", { name: "Candidates" });
    expect(screen.getByText(/Candidate 1 of 2/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Next candidate" }));
    expect(screen.getByText(/Candidate 2 of 2/)).toBeTruthy();
    expect(screen.getByText("Warm opening")).toBeTruthy();
    expect((screen.getByRole("button", { name: "Next candidate" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("does not move the player, and says why, when the turn's position is not known", async () => {
    queueData = base([row({ offset_seconds: 540, length_seconds: 0 })]);
    setup();
    await screen.findByRole("list", { name: "Candidates" });
    expect(screen.getByText(/isn't known/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Jump to the start of this turn/ })).toBeNull();
  });

  it("offers the jump when it is known, and says there is nothing to play when no recording covers the turn", async () => {
    setup();
    expect(await screen.findByRole("button", { name: /Jump to the start of this turn \(5:00\)/ })).toBeTruthy();
  });

  it("says there is nothing to play when no recording covers the turn, and rating still works", async () => {
    queueData = base([row({ transcript_id: null, offset_seconds: null })]);
    setup();
    expect(await screen.findByText(/No recording with a known start time covers this turn/)).toBeTruthy();
    expect(h.invoke).not.toHaveBeenCalled();
    expect(screen.getByRole("radio", { name: "Voice: 3 of 5" })).toBeTruthy();
  });

  it("a recording that cannot be opened says why, and the rating still works", async () => {
    h.invoke.mockResolvedValue({ data: null, error: new Error("not allowed") });
    setup();
    await screen.findByRole("list", { name: "Candidates" });
    expect(await screen.findByText(/recording may still be processing|not allowed/i)).toBeTruthy();
    expect(screen.getByRole("radio", { name: "Voice: 3 of 5" })).toBeTruthy();
  });

  it("compares two candidates side by side, with an unrated criterion read as 'Not rated', never zero", async () => {
    setup();
    await screen.findByRole("list", { name: "Candidates" });
    fireEvent.click(screen.getByRole("button", { name: "Compare" }));
    expect(screen.getByText(/Pick two or three candidates/)).toBeTruthy();
    fireEvent.click(screen.getByRole("checkbox", { name: "Compare Ann Lee" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "Compare Ben Ray" }));
    const table = screen.getByRole("table");
    expect(within(table).getByText("5 / 5")).toBeTruthy();
    expect(within(table).getAllByText("Not rated").length).toBeGreaterThanOrEqual(5);
    expect(within(table).getByText("Warm opening")).toBeTruthy();
    expect(table.textContent).not.toMatch(/\b0 \/ 5/);
  });

  it("never claims a candidate is verified, ranked, or told anything", async () => {
    setup();
    await screen.findByRole("list", { name: "Candidates" });
    const text = document.body.textContent ?? "";
    expect(text).not.toMatch(/verified|ranking|leaderboard|winner/i);
  });

  it("shares a result only when the host taps it, with the label that matches the decision", async () => {
    setup();
    fireEvent.click(await screen.findByRole("button", { name: /Ben Ray/ }));
    fireEvent.click(await screen.findByRole("button", { name: /Share a result with this candidate/ }));
    fireEvent.click(screen.getByRole("button", { name: /Share “Shortlisted”/ }));
    await waitFor(() => expect(calls().some((c) => c[0] === "stage_audition_release")).toBe(true));
    expect(calls().find((c) => c[0] === "stage_audition_release")![1]).toEqual({ p_turn: "t2", p_label: "shortlisted" });
  });

  it("offers no release while a candidate is undecided", async () => {
    setup();
    await screen.findByRole("list", { name: "Candidates" });
    expect(screen.queryByRole("button", { name: /Share a result with this candidate/ })).toBeNull();
  });
});
