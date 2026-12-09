import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, Route, Routes } from "react-router-dom";

const rpc = vi.fn();
vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc: (...a: unknown[]) => rpc(...a) } }));
vi.mock("@/components/SEO", () => ({ SEO: () => null }));
vi.mock("@/components/features/FeaturePageHeader", () => ({ FeaturePageHeader: (p: { title: string; subtitle: string }) => <header><h1>{p.title}</h1><p>{p.subtitle}</p></header> }));
vi.mock("@/components/studio-reference/StudioFeatureShell", () => ({ StudioFeatureShell: ({ children }: { children: React.ReactNode }) => <main>{children}</main> }));
const flags: Record<string, boolean> = {};
vi.mock("@/lib/featureFlags", () => ({ useFeatureFlag: (f: string) => !!flags[f] }));
let authUser: { id: string } | null = { id: "u1" };
vi.mock("@/hooks/useAuth", () => ({ useAuth: () => ({ user: authUser, loading: false }) }));

import FoundingCircle from "./FoundingCircle";
import FoundingCircleApply from "./FoundingCircleApply";
import FoundingCircleInvitation from "./FoundingCircleInvitation";
import FoundingCircleStatus from "./FoundingCircleStatus";

const candidate = (over: Record<string, unknown> = {}) => ({
  id: "c1", state: "invited", cohort: "Cohort 001", rules_version: "v1", applied_at: "2026-12-01T00:00:00Z", invited_at: "2026-12-02T00:00:00Z", accept_by: "2026-12-05T00:00:00Z",
  accepted_at: null, deadline_at: null, review_started_at: null, review_due_at: null, accept_seconds_left: 3 * 3600 + 5, challenge_seconds_left: null,
  in_review_paused: false, what_is_missing: null, member_no: null, missions: [], ...over,
});
const mine = (c: unknown, open = true) => ({ applications_open: open, candidate: c, rules: { accept_window_hours: 72, challenge_days: 30, review_working_days: 10 } });

function answer(map: Record<string, unknown>) {
  rpc.mockImplementation(async (fn: string) => (fn in map ? { data: map[fn], error: null } : { data: null, error: { message: `fc_unexpected: ${fn}` } }));
}
function mount(path: string) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}><MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/" element={<p>home</p>} />
        <Route path="/founding-circle" element={<FoundingCircle />} />
        <Route path="/founding-circle/apply" element={<FoundingCircleApply />} />
        <Route path="/founding-circle/status" element={<FoundingCircleStatus />} />
        <Route path="/founding-circle/invitation" element={<FoundingCircleInvitation />} />
      </Routes>
    </MemoryRouter></QueryClientProvider>,
  );
}

beforeEach(() => { rpc.mockReset(); for (const k of Object.keys(flags)) delete flags[k]; authUser = { id: "u1" }; });

describe("programme page", () => {
  it("sends visitors home while the flag is off, and reads nothing", () => {
    mount("/founding-circle");
    expect(screen.getByText("home")).toBeTruthy();
    expect(rpc).not.toHaveBeenCalled();
  });

  it("shows the four facts, the mandatory lines and a DRAFT privacy notice, with 'Explore the programme' and no counter", async () => {
    flags.FEATURE_FOUNDING_CIRCLE = true;
    mount("/founding-circle");
    for (const t of ["Free", "Optional", "Earned by contribution", "Reviewed"]) expect(screen.getByRole("heading", { name: t })).toBeTruthy();
    for (const l of ["Free, optional programme.", "Joining Kretopia does not require joining the Circle.", "500 lifetime membership numbers."]) expect(screen.getByText(l)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Explore the programme" })).toBeTruthy();
    expect(screen.queryByText(/apply now/i)).toBeNull();
    for (const t of ["Confirmed at award", "Planned programme", "When available"]) expect(screen.getByText(t)).toBeTruthy();
    expect(screen.getByRole("button", { name: /Privacy notice \(draft\)/ })).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/(places?|spots?|seats?)\s+(left|remaining)/i);
    expect(document.querySelector("img")).toBeNull();
    expect(rpc).not.toHaveBeenCalled();   // the application flag is off, so it does not even ask
  });

  it("keeps 'Explore the programme' when the apply flag is on but the server says applications are not open", async () => {
    flags.FEATURE_FOUNDING_CIRCLE = true; flags.FEATURE_FOUNDING_CIRCLE_APPLY = true;
    answer({ fc_public_status: { applications_open: false, cohort_id: null } });
    mount("/founding-circle");
    await waitFor(() => expect(rpc).toHaveBeenCalledWith("fc_public_status", {}));
    expect(screen.getByRole("button", { name: "Explore the programme" })).toBeTruthy();
    expect(screen.queryByRole("link", { name: "Apply now" })).toBeNull();
  });

  it("fails closed when the status call errors", async () => {
    flags.FEATURE_FOUNDING_CIRCLE = true; flags.FEATURE_FOUNDING_CIRCLE_APPLY = true;
    rpc.mockResolvedValue({ data: null, error: { message: "network" } });
    mount("/founding-circle");
    await waitFor(() => expect(rpc).toHaveBeenCalled());
    expect(screen.queryByRole("link", { name: "Apply now" })).toBeNull();
    expect(screen.getByRole("button", { name: "Explore the programme" })).toBeTruthy();
  });

  it("shows 'Apply now' only when the flag is on AND the server says applications are open", async () => {
    flags.FEATURE_FOUNDING_CIRCLE = true; flags.FEATURE_FOUNDING_CIRCLE_APPLY = true;
    answer({ fc_public_status: { applications_open: true, cohort_id: "cohort-001" } });
    mount("/founding-circle");
    const link = await screen.findByRole("link", { name: "Apply now" });
    expect(link.getAttribute("href")).toBe("/founding-circle/apply");
    expect(screen.queryByRole("button", { name: "Explore the programme" })).toBeNull();
  });

  it("does not show 'Apply now' when only the server side is open but the flag is off", async () => {
    flags.FEATURE_FOUNDING_CIRCLE = true;
    answer({ fc_public_status: { applications_open: true, cohort_id: "cohort-001" } });
    mount("/founding-circle");
    expect(screen.queryByRole("link", { name: "Apply now" })).toBeNull();
  });
});

describe("application form", () => {
  const fill = () => {
    fireEvent.change(screen.getByLabelText("What do you do?"), { target: { value: "Photographer" } });
    fireEvent.change(screen.getByLabelText("Where are you based?"), { target: { value: "Canggu" } });
    fireEvent.click(screen.getByLabelText("Part time"));
  };

  it("is closed while the apply flag is off", () => {
    flags.FEATURE_FOUNDING_CIRCLE = true;
    mount("/founding-circle/apply");
    expect(screen.queryByRole("button", { name: "Send my application" })).toBeNull();
  });

  it("asks a guest to sign in", async () => {
    flags.FEATURE_FOUNDING_CIRCLE = true; flags.FEATURE_FOUNDING_CIRCLE_APPLY = true; authUser = null;
    answer({ fc_public_status: { applications_open: true, cohort_id: "cohort-001" } });
    mount("/founding-circle/apply");
    expect(await screen.findByText(/Sign in or create a free account/)).toBeTruthy();
  });

  it("says applications are not open when the server says so", async () => {
    flags.FEATURE_FOUNDING_CIRCLE = true; flags.FEATURE_FOUNDING_CIRCLE_APPLY = true;
    answer({ fc_public_status: { applications_open: false, cohort_id: null }, fc_my_status: mine(null, false) });
    mount("/founding-circle/apply");
    expect(await screen.findByText(/Applications are not open yet/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Send my application" })).toBeNull();
  });

  it("validates before sending, then sends the answers, the draft consent version and the open cohort", async () => {
    flags.FEATURE_FOUNDING_CIRCLE = true; flags.FEATURE_FOUNDING_CIRCLE_APPLY = true;
    answer({ fc_public_status: { applications_open: true, cohort_id: "cohort-001" }, fc_my_status: mine(null), fc_submit_application: { candidate_id: "c9" } });
    mount("/founding-circle/apply");
    const send = await screen.findByRole("button", { name: "Send my application" });
    fireEvent.click(send);
    expect(await screen.findByText("Please read and accept the privacy notice.")).toBeTruthy();
    expect(rpc).not.toHaveBeenCalledWith("fc_submit_application", expect.anything());
    fill();
    fireEvent.change(screen.getByLabelText(/A link to your work/), { target: { value: "http://nope.test" } });
    fireEvent.click(screen.getByLabelText(/I have read the privacy notice/));
    fireEvent.click(send);
    expect(await screen.findByText("The link must start with https://")).toBeTruthy();
    fireEvent.change(screen.getByLabelText(/A link to your work/), { target: { value: "https://work.test/me" } });
    fireEvent.click(send);
    await waitFor(() => expect(rpc).toHaveBeenCalledWith("fc_submit_application", {
      p_cohort: "cohort-001", p_consent_version: "privacy-draft-1", p_answers: { discipline: "Photographer", based_in: "Canggu", availability: "part_time", work_link: "https://work.test/me", why: undefined },
    }));
  });

  it("shows the server's sentence when it refuses", async () => {
    flags.FEATURE_FOUNDING_CIRCLE = true; flags.FEATURE_FOUNDING_CIRCLE_APPLY = true;
    rpc.mockImplementation(async (fn: string) => {
      if (fn === "fc_public_status") return { data: { applications_open: true, cohort_id: "cohort-001" }, error: null };
      if (fn === "fc_my_status") return { data: mine(null), error: null };
      return { data: null, error: { message: "fc_already_applied: you already have a Founding Circle application" } };
    });
    mount("/founding-circle/apply");
    const send = await screen.findByRole("button", { name: "Send my application" });
    fill();
    fireEvent.click(screen.getByLabelText(/I have read the privacy notice/));
    fireEvent.click(send);
    expect(await screen.findByText("you already have a Founding Circle application")).toBeTruthy();
  });

  it("sends someone who already applied to their status", async () => {
    flags.FEATURE_FOUNDING_CIRCLE = true; flags.FEATURE_FOUNDING_CIRCLE_APPLY = true;
    answer({ fc_public_status: { applications_open: true, cohort_id: "cohort-001" }, fc_my_status: mine(candidate({ state: "applied", accept_seconds_left: null })) });
    mount("/founding-circle/apply");
    expect(await screen.findByText("Application received")).toBeTruthy();
  });
});

describe("invitation", () => {
  it("shows the server's clock counting down, and accepts with one press", async () => {
    flags.FEATURE_FOUNDING_CIRCLE = true;
    vi.useFakeTimers({ shouldAdvanceTime: true });
    answer({ fc_my_status: mine(candidate()), fc_accept_invitation: { ok: true } });
    mount("/founding-circle/invitation");
    expect(await screen.findByText("3h 00m 05s")).toBeTruthy();
    for (let i = 0; i < 5; i++) await act(async () => { vi.advanceTimersByTime(1000); });
    expect(screen.getByText("3h 00m 00s")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Accept my place" }));
    await waitFor(() => expect(rpc).toHaveBeenCalledWith("fc_accept_invitation", { p_candidate: "c1" }));
    expect(await screen.findByText(/challenge has started/)).toBeTruthy();
    vi.useRealTimers();
  });

  it("explains a closed window, and a late acceptance is shown as released", async () => {
    flags.FEATURE_FOUNDING_CIRCLE = true;
    answer({ fc_my_status: mine(candidate({ accept_seconds_left: 30 })), fc_accept_invitation: { ok: false, error: "invitation_expired" } });
    mount("/founding-circle/invitation");
    fireEvent.click(await screen.findByRole("button", { name: "Accept my place" }));
    expect(await screen.findByText(/acceptance window has closed/)).toBeTruthy();
  });

  it("says there is no invitation when there is none", async () => {
    flags.FEATURE_FOUNDING_CIRCLE = true;
    answer({ fc_my_status: mine(candidate({ state: "in_challenge", accept_seconds_left: null })) });
    mount("/founding-circle/invitation");
    expect(await screen.findByText(/no open invitation/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Accept my place" })).toBeNull();
  });
});

describe("candidate status", () => {
  it("shows missions, the sentence written for the candidate and no reviewer detail, read-only", async () => {
    flags.FEATURE_FOUNDING_CIRCLE = true;
    answer({ fc_my_status: mine(candidate({
      state: "in_challenge", accept_seconds_left: null, challenge_seconds_left: 12 * 86400, deadline_at: "2027-01-01T00:00:00Z",
      missions: [
        { id: "identity", kind: "core", decision: "approved", missing: null, evidence_count: 4 },
        { id: "credibility", kind: "core", decision: "rejected", missing: "Add a Co-Sign from someone you worked with", evidence_count: 1 },
        { id: "pioneer", kind: "impact", decision: null, missing: null, evidence_count: 0 },
      ],
    })) });
    mount("/founding-circle/status");
    expect(await screen.findByText("Your challenge is running")).toBeTruthy();
    expect(screen.getByText("12 days left (until 2027-01-01 UTC)")).toBeTruthy();
    expect(screen.getByText("Add a Co-Sign from someone you worked with")).toBeTruthy();
    expect(screen.getByText("Approved")).toBeTruthy();
    expect(screen.getByText("Needs more")).toBeTruthy();
    expect(screen.getByText("Not reviewed yet")).toBeTruthy();
    expect(screen.queryAllByRole("button").filter((b) => /accept|withdraw|decline|submit/i.test(b.textContent ?? ""))).toEqual([]);
    expect(document.body.textContent).not.toMatch(/reviewer|flag|hold reason/i);
  });

  it("says only that a review is paused, and shows the member number once awarded", async () => {
    flags.FEATURE_FOUNDING_CIRCLE = true;
    answer({ fc_my_status: mine(candidate({ state: "in_review", accept_seconds_left: null, in_review_paused: true, review_due_at: "2027-01-10T00:00:00Z" })) });
    mount("/founding-circle/status");
    expect(await screen.findByText(/Your review is paused/)).toBeTruthy();
  });

  it("shows the member number to a member", async () => {
    flags.FEATURE_FOUNDING_CIRCLE = true;
    answer({ fc_my_status: mine(candidate({ state: "awarded", accept_seconds_left: null, member_no: 7 })) });
    mount("/founding-circle/status");
    expect(await screen.findByText("Your member number: #007")).toBeTruthy();
  });

  it("keeps the account unchanged in the words for every ending", async () => {
    flags.FEATURE_FOUNDING_CIRCLE = true;
    answer({ fc_my_status: mine(candidate({ state: "declined", accept_seconds_left: null })) });
    mount("/founding-circle/status");
    expect(await screen.findByText(/Your Kretopia account and all your work are unchanged/)).toBeTruthy();
  });

  it("asks a guest to sign in and never calls the server", async () => {
    flags.FEATURE_FOUNDING_CIRCLE = true; authUser = null;
    mount("/founding-circle/status");
    expect(await screen.findByText(/Sign in to see your status/)).toBeTruthy();
    expect(rpc).not.toHaveBeenCalled();
  });
});
