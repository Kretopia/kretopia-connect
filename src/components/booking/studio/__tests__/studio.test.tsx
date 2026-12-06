import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({ ownerRpc: vi.fn(), callStudioEndpoint: vi.fn(), fetchHours: vi.fn(), fetchServices: vi.fn(), fetchInbox: vi.fn(), fetchTrust: vi.fn(), fetchPlan: vi.fn(), startTrial: vi.fn(), setReviewStatus: vi.fn(), inviteReview: vi.fn(), addCreditDraft: vi.fn(), publishCredit: vi.fn() }));
vi.mock("@/lib/booking/bookingStudioApi", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/lib/booking/bookingStudioApi")>()), ...api }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc: vi.fn(), from: vi.fn(), functions: { invoke: vi.fn() } } }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import { ClaimReview } from "../ClaimReview";
import { StudioHours } from "../StudioHours";
import { StudioInbox } from "../StudioInbox";
import type { StudioClaim, StudioRequest } from "@/lib/booking/bookingStudioApi";

const wrap = (ui: ReactNode) => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>{ui}</QueryClientProvider>);
const OWNER = "owner-1";
const request: StudioRequest = { id: "r1", kind: "deposit", amount_idr: 300_000, status: "PENDING_REVIEW", due_at: null, net_received_idr: 0, claims: [], receipts: [] };
const claim = (over: Partial<StudioClaim> = {}): StudioClaim => ({ id: "c1", status: "PENDING_REVIEW", claimed_idr: 300_000, confirmed_idr: null, method: "qris", reference: "RRN-998877", paid_at: "2026-12-10T03:00:00Z", submitted_at: "2026-12-10T03:05:00Z", has_proof: false, rejection_reason: null, exception: null, exception_resolved_at: null, exception_note: null, ...over });

beforeEach(() => { Object.values(api).forEach((f) => f.mockReset()); });

describe("reviewing a client's payment", () => {
  it("cannot be confirmed until the professional says they checked their own account", async () => {
    api.ownerRpc.mockResolvedValue(undefined);
    const onChanged = vi.fn();
    wrap(<ClaimReview ownerId={OWNER} request={request} claim={claim()} onChanged={onChanged} />);
    const confirm = screen.getByRole("button", { name: /confirm payment/i }) as HTMLButtonElement;
    expect(confirm.disabled).toBe(true);
    fireEvent.click(screen.getByLabelText(/i checked my own account/i));
    expect(confirm.disabled).toBe(false);
    fireEvent.change(screen.getByLabelText(/amount you received/i), { target: { value: "290.000" } });
    fireEvent.click(confirm);
    await waitFor(() => expect(onChanged).toHaveBeenCalled());
    expect(api.ownerRpc).toHaveBeenCalledWith("booking_review_claim", { p_owner: OWNER, p_claim: "c1", p_accept: true, p_checked_account: true, p_confirmed_amount: 290_000, p_reason: null });
  });

  it("sending a payment back needs a reason, and records no money", async () => {
    api.ownerRpc.mockResolvedValue(undefined);
    wrap(<ClaimReview ownerId={OWNER} request={request} claim={claim()} onChanged={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: /i didn't receive it/i }));
    fireEvent.click(screen.getByRole("button", { name: /send back/i }));
    expect((await screen.findByRole("alert")).textContent).toMatch(/short reason/i);
    expect(api.ownerRpc).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText(/what should your client know/i), { target: { value: "nothing arrived" } });
    fireEvent.click(screen.getByRole("button", { name: /send back/i }));
    await waitFor(() => expect(api.ownerRpc).toHaveBeenCalledWith("booking_review_claim", expect.objectContaining({ p_accept: false, p_checked_account: false, p_confirmed_amount: null, p_reason: "nothing arrived" })));
  });

  it("opens the screenshot only through a short signed link, in a new tab with no opener", async () => {
    api.callStudioEndpoint.mockResolvedValue({ url: "https://files.example/signed?x=1" });
    const openSpy = vi.spyOn(window, "open").mockReturnValue(null);
    wrap(<ClaimReview ownerId={OWNER} request={request} claim={claim({ has_proof: true })} onChanged={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: /open screenshot/i }));
    await waitFor(() => expect(openSpy).toHaveBeenCalledWith("https://files.example/signed?x=1", "_blank", "noopener,noreferrer"));
    expect(api.callStudioEndpoint).toHaveBeenCalledWith({ action: "proof_link", claim_id: "c1" });
    openSpy.mockRestore();
  });

  it("flags an exception and lets the professional mark it handled", async () => {
    api.ownerRpc.mockResolvedValue(undefined);
    wrap(<ClaimReview ownerId={OWNER} request={request} claim={claim({ status: "MERCHANT_CONFIRMED", confirmed_idr: 200_000, exception: "partial" })} onChanged={vi.fn()} />);
    expect(screen.getByText(/less than requested/i)).toBeTruthy();
    fireEvent.change(screen.getByLabelText(/note on how you handled it/i), { target: { value: "balance at the session" } });
    fireEvent.click(screen.getByRole("button", { name: /mark handled/i }));
    await waitFor(() => expect(api.ownerRpc).toHaveBeenCalledWith("booking_resolve_exception", { p_owner: OWNER, p_claim: "c1", p_note: "balance at the session" }));
  });
});

describe("weekly hours", () => {
  it("saves only the days that are open, as minutes after midnight, Sunday as 0", async () => {
    api.fetchHours.mockResolvedValue({ resource_id: "res", name: "Main", timezone: "Asia/Makassar", rules: [{ weekday: 1, start_minute: 600, end_minute: 1080 }, { weekday: 0, start_minute: 720, end_minute: 900 }] });
    api.ownerRpc.mockResolvedValue("res");
    wrap(<StudioHours ownerId={OWNER} />);
    fireEvent.click(await screen.findByRole("button", { name: /save hours/i }));
    await waitFor(() => expect(api.ownerRpc).toHaveBeenCalled());
    const [fn, args] = api.ownerRpc.mock.calls[0];
    expect(fn).toBe("booking_owner_save_hours");
    expect([...args.p_rules].sort((a: { weekday: number }, b: { weekday: number }) => a.weekday - b.weekday)).toEqual([{ weekday: 0, start_minute: 720, end_minute: 900 }, { weekday: 1, start_minute: 600, end_minute: 1080 }]);
    expect(args.p_timezone).toBe("Asia/Makassar");
  });

  it("refuses a day that ends before it starts, without calling the server", async () => {
    api.fetchHours.mockResolvedValue({ resource_id: "res", name: "Main", timezone: "Asia/Makassar", rules: [{ weekday: 1, start_minute: 600, end_minute: 1080 }] });
    wrap(<StudioHours ownerId={OWNER} />);
    const closes = await screen.findByLabelText("Monday closes");
    fireEvent.change(closes, { target: { value: "09:00" } });
    fireEvent.click(screen.getByRole("button", { name: /save hours/i }));
    expect((await screen.findByRole("alert")).textContent).toMatch(/end must be after the start/i);
    expect(api.ownerRpc).not.toHaveBeenCalled();
  });
});

describe("the inbox", () => {
  const empty = { enquiries: [], awaiting_client: [], claims: [], exceptions: [], upcoming: [], to_close: [] };
  it("says plainly when nothing needs the professional", async () => {
    api.fetchInbox.mockResolvedValue(empty);
    wrap(<StudioInbox ownerId={OWNER} onOpen={vi.fn()} refreshKey={0} />);
    expect(await screen.findByText(/nothing needs you right now/i)).toBeTruthy();
  });
  it("puts payments to check first and opens the booking when a row is chosen", async () => {
    api.fetchInbox.mockResolvedValue({ ...empty,
      enquiries: [{ project_id: "p2", title: "Custom tattoo", client_name: "Ana", created_at: "2026-12-09T03:00:00Z", source: "own_link" }],
      claims: [{ claim_id: "c1", project_id: "p1", title: "Small tattoo", client_name: "Komang", request_kind: "deposit", requested_idr: 300_000, claimed_idr: 300_000, method: "qris", reference: "RRN-1", paid_at: "2026-12-10T03:00:00Z", has_proof: false, submitted_at: "2026-12-10T03:05:00Z", exception: null }] });
    const onOpen = vi.fn();
    wrap(<StudioInbox ownerId={OWNER} onOpen={onOpen} refreshKey={0} />);
    const headings = (await screen.findAllByRole("heading", { level: 2 })).map((h) => h.textContent ?? "");
    expect(headings[0]).toMatch(/payments to check/i);
    expect(headings[1]).toMatch(/new enquiries/i);
    fireEvent.click(screen.getByRole("button", { name: /small tattoo/i }));
    expect(onOpen).toHaveBeenCalledWith("p1");
  });
});

import { StudioPlan } from "../StudioPlan";
import { StudioTrust } from "../StudioTrust";
import type { PlanStatus, Trust } from "@/lib/booking/bookingStudioApi";

const plan = (over: Partial<PlanStatus> = {}): PlanStatus => ({ plan: "free", trial_started_at: null, trial_ends_at: null, trial_days_left: null, trial_available: true, limits: { published_services: 3, new_projects_per_month: 20 }, usage: { published_services: 3, new_projects_this_month: 4 }, ...over });

describe("the plan", () => {
  it("shows use against the limits and starts the trial without any payment step", async () => {
    api.fetchPlan.mockResolvedValue(plan()); api.startTrial.mockResolvedValue("2027-01-05T00:00:00Z");
    wrap(<StudioPlan ownerId={OWNER} />);
    expect(await screen.findByText("3 of 3")).toBeTruthy();
    expect(screen.getByText("4 of 20")).toBeTruthy();
    expect(screen.queryByText(/card number|checkout|pay now/i)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /start 30-day trial/i }));
    await waitFor(() => expect(api.startTrial).toHaveBeenCalledWith(OWNER));
  });
  it("shows the days left during the trial and offers nothing to start", async () => {
    api.fetchPlan.mockResolvedValue(plan({ plan: "trial", trial_days_left: 12, trial_available: false, limits: { published_services: null, new_projects_per_month: null } }));
    wrap(<StudioPlan ownerId={OWNER} />);
    expect(await screen.findByText(/12 days left/i)).toBeTruthy();
    expect(screen.queryByRole("button", { name: /start 30-day trial/i })).toBeNull();
  });
  it("says plainly when the trial was used and nothing can be bought yet", async () => {
    api.fetchPlan.mockResolvedValue(plan({ trial_available: false }));
    wrap(<StudioPlan ownerId={OWNER} />);
    expect(await screen.findByText(/already been used/i)).toBeTruthy();
    expect(screen.queryByRole("button", { name: /start 30-day trial/i })).toBeNull();
  });
});

describe("reviews and credits", () => {
  const trust = (over: Partial<Trust> = {}): Trust => ({
    reviews: [
      { id: "rv1", project_id: "p1", title: "Small piece", client_name: "Dewi Sari", rating: 5, body: "Lovely.", consent_to_publish: true, status: "submitted", created_at: "2026-12-01T00:00:00Z", published_at: null },
      { id: "rv2", project_id: "p2", title: "Sleeve", client_name: "Komang", rating: 3, body: "Fine.", consent_to_publish: false, status: "submitted", created_at: "2026-12-02T00:00:00Z", published_at: null },
    ],
    credits: [], finished: [{ project_id: "p3", title: "Leg piece", client_name: "Putu", review_invited: false, has_review: false, has_credit: false }], ...over,
  });
  it("offers to show only a review its client allowed", async () => {
    api.fetchTrust.mockResolvedValue(trust()); api.setReviewStatus.mockResolvedValue(null); api.inviteReview.mockResolvedValue(null); api.addCreditDraft.mockResolvedValue("d9");
    wrap(<StudioTrust ownerId={OWNER} />);
    expect(await screen.findByText("Lovely.")).toBeTruthy();
    expect(screen.getAllByRole("button", { name: /show on my passport/i })).toHaveLength(1);
    expect(screen.getByText(/didn't allow their review to be shown/i)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /show on my passport/i }));
    await waitFor(() => expect(api.setReviewStatus).toHaveBeenCalledWith(OWNER, "rv1", "published"));
  });
  it("asks for a review, and asks for a credit with a line the client will see", async () => {
    api.fetchTrust.mockResolvedValue(trust({ reviews: [] })); api.setReviewStatus.mockResolvedValue(null); api.inviteReview.mockResolvedValue(null); api.addCreditDraft.mockResolvedValue("d9");
    wrap(<StudioTrust ownerId={OWNER} />);
    fireEvent.click(await screen.findByRole("button", { name: /ask for a review/i }));
    await waitFor(() => expect(api.inviteReview).toHaveBeenCalledWith(OWNER, "p3"));
    fireEvent.click(screen.getByRole("button", { name: /ask to credit this work/i }));
    const send = screen.getByRole("button", { name: /send request/i }) as HTMLButtonElement;
    expect(send.disabled).toBe(true);
    fireEvent.change(screen.getByLabelText(/credit line/i), { target: { value: "Leg piece, my studio" } });
    fireEvent.click(send);
    await waitFor(() => expect(api.addCreditDraft).toHaveBeenCalledWith(OWNER, "p3", "Leg piece, my studio"));
  });
  it("only publishes a credit the client allowed", async () => {
    api.fetchTrust.mockResolvedValue(trust({ reviews: [], finished: [], credits: [
      { id: "d1", project_id: "p1", title: "A", client_name: "Dewi", caption: "Allowed line", allowed: true, status: "draft", created_at: "2026-12-01T00:00:00Z", published_at: null },
      { id: "d2", project_id: "p2", title: "B", client_name: "Komang", caption: "Waiting line", allowed: false, status: "draft", created_at: "2026-12-01T00:00:00Z", published_at: null }] })); api.setReviewStatus.mockResolvedValue(null); api.inviteReview.mockResolvedValue(null); api.addCreditDraft.mockResolvedValue("d9");
    wrap(<StudioTrust ownerId={OWNER} />);
    await screen.findByText(/allowed line/i);
    expect(screen.getAllByRole("button", { name: /^publish$/i })).toHaveLength(1);
  });
});
