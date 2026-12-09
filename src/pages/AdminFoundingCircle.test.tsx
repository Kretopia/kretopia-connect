import { describe, expect, it, vi, beforeEach } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";

const rpc = vi.fn();
vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc: (...a: unknown[]) => rpc(...a) } }));
vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast: vi.fn() }) }));
vi.mock("@/components/SEO", () => ({ SEO: () => null }));
vi.mock("@/components/features/FeaturePageHeader", () => ({ FeaturePageHeader: (p: { title: string; subtitle: string }) => <header><h1>{p.title}</h1><p>{p.subtitle}</p></header> }));
vi.mock("@/components/studio-reference/StudioFeatureShell", () => ({ StudioFeatureShell: ({ children }: { children: React.ReactNode }) => <main>{children}</main> }));
const flag = vi.fn();
vi.mock("@/lib/featureFlags", () => ({ useFeatureFlag: (f: string) => flag(f) }));

import AdminFoundingCircle from "./AdminFoundingCircle";

const rules = {
  cohort_size: 25, accept_window_hours: 72, challenge_days: 30, review_working_days: 10, lifetime_cap: 500, reminder_days: [7],
  core_missions: ["identity"], impact_required: 0, impact_missions: {},
};
const candidate = (over: Record<string, unknown> = {}) => ({
  id: "c1", user_id: "u1", cohort_id: "cohort-001", state: "in_review", rules_version: "v1", username: "kai", name: "Kai", avatar_url: null,
  applied_at: "2026-12-01T00:00:00Z", invited_at: null, accept_by: null, accepted_at: "2026-12-02T00:00:00Z", deadline_at: "2027-01-01T00:00:00Z",
  review_started_at: null, review_due_at: "2027-01-10T00:00:00Z", review_hold: false, review_hold_reason: null, days_left: null, accept_hours_left: null,
  reviewer_id: null, backup_reviewer_id: null, appeal_contact_id: null, decided_by: null, decided_at: null, decision_reason: null, member_no: null,
  last_activity: "2026-12-03T00:00:00Z", readiness: { ready: true, missing: [] }, decisions: [{ mission_id: "identity", status: "approved", missing_items: null, decided_by: "r", decided_at: "2026-12-04T00:00:00Z" }],
  evidence: [], exceptions: [], ...over,
});
const overview = (cs: unknown[]) => ({
  server_now: "2026-12-09T00:00:00Z", me: { id: "m", is_admin: true, staff_role: null }, capacity: { issued: 0, cap: 500 },
  rules: [{ version: "v1", status: "PROPOSED", config: rules }], cohorts: [{ id: "cohort-001", name: "Cohort 001", status: "draft", size_cap: 25, rules_version: "v1", held: 1 }], staff: [], candidates: cs,
});

function mount() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={qc}><MemoryRouter><AdminFoundingCircle /></MemoryRouter></QueryClientProvider>);
}

beforeEach(() => { rpc.mockReset(); flag.mockReset(); flag.mockReturnValue(true); });

describe("AdminFoundingCircle", () => {
  it("renders nothing of the console while the flag is off", () => {
    flag.mockReturnValue(false);
    mount();
    expect(rpc).not.toHaveBeenCalled();
    expect(screen.queryByText("Founding Circle.")).toBeNull();
  });

  it("tells a non-staff account it is not on the review team", async () => {
    rpc.mockResolvedValue({ data: null, error: { message: "fc_not_staff: you are not on the review team" } });
    mount();
    expect(await screen.findByText(/not on the review team/i)).toBeTruthy();
    expect(screen.queryByText("Award membership")).toBeNull();
  });

  it("awards through the server and only reports it once the server answered", async () => {
    rpc.mockImplementation(async (fn: string) => fn === "fc_console_overview" ? { data: overview([candidate()]), error: null } : { data: { ok: true, member_no: 1 }, error: null });
    mount();
    const btn = await screen.findByRole("button", { name: "Award membership" });
    fireEvent.click(btn);
    await waitFor(() => expect(rpc).toHaveBeenCalledWith("fc_award", { p_candidate: "c1" }));
  });

  it("disables the award while the review is not ready or on hold", async () => {
    rpc.mockResolvedValue({ data: overview([candidate({ readiness: { ready: false, missing: ["identity not approved"] } })]), error: null });
    mount();
    const btn = await screen.findByRole("button", { name: "Award membership" });
    expect((btn as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText(/identity not approved/)).toBeTruthy();
  });

  it("asks for a reason before declining and sends it with the move", async () => {
    rpc.mockImplementation(async (fn: string) => fn === "fc_console_overview" ? { data: overview([candidate()]), error: null } : { data: { ok: true }, error: null });
    mount();
    fireEvent.click(await screen.findByRole("button", { name: "Decline" }));
    const confirm = await screen.findByRole("button", { name: "Confirm" });
    expect((confirm as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(screen.getByLabelText("Reason"), { target: { value: "not a fit this wave" } });
    fireEvent.click(confirm);
    await waitFor(() => expect(rpc).toHaveBeenCalledWith("fc_staff_transition", { p_candidate: "c1", p_to: "declined", p_reason: "not a fit this wave" }));
  });

  it("refreshes evidence through the server, for one candidate and for everyone", async () => {
    rpc.mockImplementation(async (fn: string) => fn === "fc_console_overview" ? { data: overview([candidate()]), error: null } : { data: { ok: true, recorded: 2 }, error: null });
    mount();
    fireEvent.click(await screen.findByRole("button", { name: "Refresh evidence" }));
    await waitFor(() => expect(rpc).toHaveBeenCalledWith("fc_sync_evidence", { p_candidate: "c1" }));
    fireEvent.click(screen.getByRole("button", { name: "Refresh all evidence" }));
    await waitFor(() => expect(rpc).toHaveBeenCalledWith("fc_sync_all_evidence", {}));
  });

  it("shows evidence flags and rejects a piece of evidence only with a reason", async () => {
    const ev = { id: "e1", mission_id: "identity", event_type: "cosign.received", source_table: "credit_endorsements", source_id: "abc12345", evidence_status: "externally_confirmed", occurred_at: "2026-12-05T00:00:00Z", flags: ["reciprocal_pair"], related_party: false, review_reason: null };
    rpc.mockImplementation(async (fn: string) => fn === "fc_console_overview" ? { data: overview([candidate({ evidence: [ev] })]), error: null } : { data: { ok: true }, error: null });
    mount();
    expect(await screen.findByText(/They co-signed each other/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Reject evidence cosign.received" }));
    const save = await screen.findByRole("button", { name: "Save review" });
    expect((save as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(screen.getByLabelText("Reason"), { target: { value: "business partner" } });
    fireEvent.click(save);
    await waitFor(() => expect(rpc).toHaveBeenCalledWith("fc_review_evidence", { p_evidence: "e1", p_status: "rejected", p_reason: "business partner" }));
  });

  it("adds evidence by hand, with a link required for anything above self-reported", async () => {
    rpc.mockImplementation(async (fn: string) => fn === "fc_console_overview" ? { data: overview([candidate()]), error: null } : { data: { ok: true }, error: null });
    mount();
    fireEvent.click(await screen.findByRole("button", { name: "Add evidence" }));
    const dialog = within(await screen.findByRole("dialog"));
    const submit = dialog.getByRole("button", { name: "Add evidence" }) as HTMLButtonElement;
    fireEvent.change(dialog.getByLabelText(/What this is and how you checked it/), { target: { value: "Read the critique thread" } });
    expect(submit.disabled).toBe(false);   // self-reported needs no link
    fireEvent.change(dialog.getByLabelText("Standing"), { target: { value: "evidence_linked" } });
    expect(submit.disabled).toBe(true);    // linked evidence needs something to point at
    fireEvent.change(dialog.getByLabelText(/Link or record/), { target: { value: "https://example.test/critique/1" } });
    expect(submit.disabled).toBe(false);
    fireEvent.click(submit);
    await waitFor(() => expect(rpc).toHaveBeenCalledWith("fc_record_manual_evidence", {
      p_candidate: "c1", p_mission: "identity", p_event_type: "peer_critique", p_status: "evidence_linked", p_note: "Read the critique thread", p_source: "https://example.test/critique/1", p_related_party: false,
    }));
  });

  it("shows what the candidate wrote on the form when the reviewer opens the history", async () => {
    rpc.mockImplementation(async (fn: string) => {
      if (fn === "fc_console_overview") return { data: overview([candidate()]), error: null };
      if (fn === "fc_console_referrals") return { data: { used: 0, max: 3, connector_open: false, referrals: [] }, error: null };
      if (fn === "fc_console_application") return { data: { application: { discipline: "Photographer", based_in: "Canggu", availability: "part_time", work_link: "https://x.test/w" }, consent_version: "privacy-draft-1", consent_at: "2026-12-01T00:00:00Z" }, error: null };
      return { data: [], error: null };
    });
    mount();
    fireEvent.click(await screen.findByRole("button", { name: "Reviewers and history" }));
    expect(await screen.findByText("Canggu")).toBeTruthy();
    expect(rpc).toHaveBeenCalledWith("fc_console_application", { p_candidate: "c1" });
    expect(screen.getByText("part time")).toBeTruthy();
  });

  it("shows the server's sentence when a decision is refused, and keeps the dialog open", async () => {
    rpc.mockImplementation(async (fn: string) => fn === "fc_console_overview" ? { data: overview([candidate()]), error: null } : { data: null, error: { message: "fc_appeal_contact_conflict: the appeal contact cannot make this decision" } });
    mount();
    fireEvent.click(await screen.findByRole("button", { name: "Decline" }));
    fireEvent.change(await screen.findByLabelText("Reason"), { target: { value: "reason here" } });
    fireEvent.click(screen.getByRole("button", { name: "Confirm" }));
    expect(await screen.findByText("the appeal contact cannot make this decision")).toBeTruthy();
    expect(screen.getByLabelText("Reason")).toBeTruthy();
  });
  // A console that answers every read the card makes; `other` answers everything else (the actions).
  const serve = (cs: unknown[], refs: unknown, other: (fn: string) => { data: unknown; error: { message: string } | null }) => rpc.mockImplementation(async (fn: string) => {
    if (fn === "fc_console_overview") return { data: overview(cs), error: null };
    if (fn === "fc_console_referrals") return { data: refs, error: null };
    if (fn === "fc_console_audit") return { data: [], error: null };
    if (fn === "fc_console_application") return { data: { application: {}, consent_version: "privacy-draft-1", consent_at: "2026-12-01T00:00:00Z" }, error: null };
    return other(fn);
  });
  const ok = () => ({ data: { ok: true }, error: null });

  const referralList = (over: Record<string, unknown> = {}) => ({
    used: 1, max: 3, connector_open: false,
    referrals: [{ id: "r1", referred_user_id: "u9", referred_username: "bee", attributed_at: "2026-12-05T00:00:00Z", status: "pending", qualified_at: null, qualifying_source: null, note: "Met at the Canggu meetup", rejection: null, recorded_by: "adm", ...over }],
  });

  it("lists a candidate's referrals with how each was documented, and says Connector does not count while closed", async () => {
    serve([candidate()], referralList(), ok);
    mount();
    fireEvent.click(await screen.findByRole("button", { name: "Reviewers and history" }));
    expect(await screen.findByText("@bee")).toBeTruthy();
    expect(screen.getByText(/Met at the Canggu meetup/)).toBeTruthy();
    expect(screen.getByText("Referrals (1 of 3)")).toBeTruthy();
    expect(screen.getByText(/not counted as mission evidence/)).toBeTruthy();
    expect(rpc).toHaveBeenCalledWith("fc_console_referrals", { p_candidate: "c1" });
  });

  it("records a referral only with a username and a real note, and sends exactly those", async () => {
    serve([candidate()], { used: 0, max: 3, connector_open: false, referrals: [] }, ok);
    mount();
    fireEvent.click(await screen.findByRole("button", { name: "Reviewers and history" }));
    fireEvent.click(await screen.findByRole("button", { name: "Record a referral" }));
    const dialog = within(await screen.findByRole("dialog"));
    const submit = dialog.getByRole("button", { name: "Record referral" }) as HTMLButtonElement;
    expect(submit.disabled).toBe(true);
    fireEvent.change(dialog.getByLabelText("Their @username"), { target: { value: "@Bee_Studio" } });
    fireEvent.change(dialog.getByLabelText(/How you know/), { target: { value: "short" } });
    expect(submit.disabled).toBe(true);
    fireEvent.change(dialog.getByLabelText(/How you know/), { target: { value: "Introduced at the studio open day" } });
    expect(submit.disabled).toBe(false);
    fireEvent.click(submit);
    await waitFor(() => expect(rpc).toHaveBeenCalledWith("fc_record_referral", { p_referrer: "c1", p_username: "bee_studio", p_note: "Introduced at the studio open day" }));
  });

  it("qualifies through the server, and rejects only with a reason", async () => {
    serve([candidate()], referralList(), ok);
    mount();
    fireEvent.click(await screen.findByRole("button", { name: "Reviewers and history" }));
    fireEvent.click(await screen.findByRole("button", { name: "Qualify" }));
    await waitFor(() => expect(rpc).toHaveBeenCalledWith("fc_qualify_referral", { p_referral: "r1" }));
    fireEvent.click(await screen.findByRole("button", { name: "Reject" }));
    const dialog = within(await screen.findByRole("dialog"));
    const confirm = dialog.getByRole("button", { name: "Reject referral" }) as HTMLButtonElement;
    expect(confirm.disabled).toBe(true);
    fireEvent.change(dialog.getByLabelText("Reason"), { target: { value: "mass outreach, not personal" } });
    fireEvent.click(confirm);
    await waitFor(() => expect(rpc).toHaveBeenCalledWith("fc_reject_referral", { p_referral: "r1", p_reason: "mass outreach, not personal" }));
  });

  it("offers no referral actions once a candidate is no longer in play, and no qualify for a finished referral", async () => {
    serve([candidate({ state: "awarded", member_no: 7 })], referralList({ status: "qualified", qualified_at: "2026-12-07T00:00:00Z" }), () => ok());
    mount();
    fireEvent.click(await screen.findByRole("button", { name: "Everyone" }));
    fireEvent.click(await screen.findByRole("button", { name: "Reviewers and history" }));
    expect(await screen.findByText("@bee")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Record a referral" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Qualify" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Reject" })).toBeNull();
  });

  it("shows the server's sentence when a referral is refused", async () => {
    serve([candidate()], { used: 0, max: 3, connector_open: false, referrals: [] }, () => ({ data: null, error: { message: "fc_referral_duplicate_identity: this person already has an attribution under another account" } }));
    mount();
    fireEvent.click(await screen.findByRole("button", { name: "Reviewers and history" }));
    fireEvent.click(await screen.findByRole("button", { name: "Record a referral" }));
    const dialog = within(await screen.findByRole("dialog"));
    fireEvent.change(dialog.getByLabelText("Their @username"), { target: { value: "bee" } });
    fireEvent.change(dialog.getByLabelText(/How you know/), { target: { value: "Introduced at the studio open day" } });
    fireEvent.click(dialog.getByRole("button", { name: "Record referral" }));
    expect(await screen.findByText("this person already has an attribution under another account")).toBeTruthy();
  });
  const dryRun = (over: Record<string, unknown> = {}) => ({
    template: "fc-update-passport", sends_nothing: true, truncated: false,
    policy: { status: "PROPOSED", cooldown_days: 30, daily_cap: 30, stale_profile_days: 30 },
    totals: { audience: 10, would_send: 3, over_daily_cap: 0, excluded: { suppressed: 1, recently_emailed: 2, no_email: 1 } },
    rows: [
      { user_id: "u1", username: "alice", first_name: "Alice", email_masked: "a***@x***.test", decision: "would_send", reason: null },
      { user_id: "u2", username: "bob", first_name: "Bob", email_masked: "b***@x***.test", decision: "excluded", reason: "suppressed" },
    ], ...over,
  });

  it("drafts the invitation for one invited person to copy, and sends nothing", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    serve([candidate({ state: "invited", accept_by: "2026-12-12T09:00:00Z", accept_hours_left: 60 })], { used: 0, max: 3, connector_open: false, referrals: [] }, () => ok());
    mount();
    fireEvent.click(await screen.findByRole("button", { name: "Draft the message" }));
    const dialog = within(await screen.findByRole("dialog"));
    const body = dialog.getByLabelText("Message") as HTMLTextAreaElement;
    expect(body.value).toContain("Hi Kai,");
    expect(body.value).toContain("within 72 hours (by 2026-12-12 09:00 UTC)");
    expect(body.value).toContain("/founding-circle/invitation");
    expect(dialog.queryByRole("button", { name: /send/i })).toBeNull();
    fireEvent.click(dialog.getByRole("button", { name: "Copy message" }));
    await waitFor(() => expect(writeText).toHaveBeenCalledWith(body.value));
    expect(await dialog.findByText("Copied")).toBeTruthy();
    expect(rpc.mock.calls.map((c) => c[0]).filter((fn) => !/^fc_console_/.test(String(fn)))).toEqual([]);   // no action was sent to the server at all
  });

  it("offers the draft only while a person is invited", async () => {
    serve([candidate({ state: "in_review" })], { used: 0, max: 3, connector_open: false, referrals: [] }, () => ok());
    mount();
    await screen.findByRole("button", { name: "Award membership" });
    expect(screen.queryByRole("button", { name: "Draft the message" })).toBeNull();
  });

  it("runs the email dry run for an administrator: totals, reasons, masked addresses, and says nothing was sent", async () => {
    rpc.mockImplementation(async (fn: string) => fn === "fc_console_overview" ? { data: overview([candidate()]), error: null } : fn === "fc_email_dry_run" ? { data: dryRun(), error: null } : { data: [], error: null });
    mount();
    fireEvent.click(await screen.findByRole("button", { name: "Run dry run" }));
    expect(await screen.findByText(/Nothing was sent\./)).toBeTruthy();
    expect(rpc).toHaveBeenCalledWith("fc_email_dry_run", { p_template: "fc-update-passport", p_limit: 2000 });
    expect(screen.getByText("1 · Unsubscribed, bounced or complained")).toBeTruthy();
    expect(screen.getByText("a***@x***.test")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Export dry run (CSV)" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /send (email|message|now|these)|^send$/i })).toBeNull();   // no way to send from here
  });

  it("shows the server's sentence when the dry run is refused, and hides the panel from non-administrators", async () => {
    rpc.mockImplementation(async (fn: string) => fn === "fc_console_overview" ? { data: overview([candidate()]), error: null } : { data: null, error: { message: "fc_not_admin: administrators only" } });
    mount();
    fireEvent.click(await screen.findByRole("button", { name: "Run dry run" }));
    expect(await screen.findByText("administrators only")).toBeTruthy();
    cleanup();
    rpc.mockImplementation(async (fn: string) => fn === "fc_console_overview" ? { data: { ...overview([candidate()]), me: { id: "m", is_admin: false, staff_role: "reviewer" } }, error: null } : { data: [], error: null });
    mount();
    await screen.findByRole("button", { name: "Award membership" });
    expect(screen.queryByRole("button", { name: "Run dry run" })).toBeNull();
  });
});
