import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import type { ClientRow, ManagerJobRow, MyJobProposal, RepresentationRow } from "../useManagerV2";

type Q = { data?: unknown[]; isLoading?: boolean; isError?: boolean };
const state: { reps: Q; clients: Q; jobs: Q; mine: Q } = { reps: {}, clients: {}, jobs: {}, mine: {} };
const proposeMutate = vi.fn(); const withdrawMutate = vi.fn(); const respondMutate = vi.fn();

vi.mock("../useManagerV2", () => {
  const q = (s: () => Q) => () => ({ refetch: vi.fn(), ...s() });
  return {
    useRepresentations: q(() => state.reps),
    useManagerClients: q(() => state.clients),
    useManagerJobs: q(() => state.jobs),
    useMyManagedJobs: q(() => state.mine),
    useProposeJob: () => ({ mutate: proposeMutate, isPending: false }),
    useWithdrawJob: () => ({ mutate: withdrawMutate, isPending: false }),
    useRespondJob: () => ({ mutate: respondMutate, isPending: false }),
  };
});
vi.mock("../../useTalentManager", () => ({ useTalentProfiles: () => ({ data: { t1: { user_id: "t1", full_name: "Tia Talent" } } }) }));

import { JobsTab } from "../JobsTab";
import { MyJobProposals } from "../MyJobProposals";

const rep = (o: Partial<RepresentationRow> = {}): RepresentationRow => ({ id: "r1", talent_user_id: "t1", status: "active", accepted_at: "2026-12-01T00:00:00Z", ended_at: null, end_reason: null,
  representation_terms: [{ version: 1, commission_bps: 1000, base: "talent_net", bearer: "talent", accepted_at: "2026-12-01T00:00:00Z" }], ...o });
const client = (o: Partial<ClientRow> = {}): ClientRow => ({ id: "c1", name: "Acme", company: null, email: null, currency: "EUR", notes: null, created_at: "2026-12-01T00:00:00Z", ...o });
const job = (o: Partial<ManagerJobRow> = {}): ManagerJobRow => ({ id: "j1", representation_id: "r1", talent_user_id: "t1", client_id: "c1", title: "Brand film", amount_minor: 100000, currency: "EUR", deadline: null, status: "proposed", project_id: null, created_at: "2026-12-05T10:00:00Z", decided_at: null, ...o });
const mine = (o: Partial<MyJobProposal> = {}): MyJobProposal => ({ id: "j1", status: "proposed", title: "Brand film", brief: "Two days", amount_minor: 100000, currency: "EUR", deadline: null, created_at: "2026-12-05T10:00:00Z", decided_at: null, project_id: null,
  manager_name: "Ana", organization: "Ana Agency", commission_bps: 1000, bearer: "talent", base: "talent_net", terms_version: 1, talent_minor: 90000, manager_minor: 10000, client_extra_minor: 0, ...o });

beforeEach(() => { state.reps = { data: [rep()] }; state.clients = { data: [client()] }; state.jobs = { data: [] }; state.mine = { data: [] }; proposeMutate.mockClear(); withdrawMutate.mockClear(); respondMutate.mockClear(); });
const wrap = (ui: React.ReactElement) => render(<MemoryRouter>{ui}</MemoryRouter>);

describe("JobsTab (manager)", () => {
  it("explains what is missing instead of offering a form that cannot work", () => {
    state.reps = { data: [] }; state.clients = { data: [] };
    wrap(<JobsTab managerId="m" />);
    expect(screen.getByRole("status").textContent).toMatch(/talent who accepted your terms/);
    expect(screen.getByRole("status").textContent).toMatch(/need a client/);
    expect(screen.queryByRole("button", { name: /send proposal/i })).toBeNull();
  });

  it("a paused or ended representation is not offered", () => {
    state.reps = { data: [rep({ status: "paused" }), rep({ id: "r2", status: "ended", ended_at: "2026-12-02T00:00:00Z" })] };
    wrap(<JobsTab managerId="m" />);
    expect(screen.getByRole("status").textContent).toMatch(/paused or ended representation can't take new jobs/);
  });

  it("shows the split from the accepted terms in the client's currency, then sends exact minor units", () => {
    wrap(<JobsTab managerId="m" />);
    fireEvent.change(screen.getByLabelText("Talent"), { target: { value: "r1" } });
    fireEvent.change(screen.getByLabelText("Client"), { target: { value: "c1" } });
    fireEvent.change(screen.getByLabelText("Job title"), { target: { value: "  Brand film " } });
    fireEvent.change(screen.getByLabelText("Talent's rate for this job"), { target: { value: "1000" } });
    const box = screen.getByTestId("job-split");
    expect(box.textContent).toContain("€900.00");
    expect(box.textContent).toContain("€100.00");
    expect(box.textContent).toMatch(/not a payment/);
    expect((screen.getByLabelText("Currency") as HTMLInputElement).value).toBe("EUR");
    fireEvent.click(screen.getByRole("button", { name: /send proposal/i }));
    expect(proposeMutate).toHaveBeenCalledWith({ p_representation: "r1", p_client: "c1", p_title: "Brand film", p_brief: null, p_amount_minor: 100000, p_currency: "EUR", p_deadline: null });
  });

  it("bearer client: the extra shows on the client's price and the talent keeps the whole rate", () => {
    state.reps = { data: [rep({ representation_terms: [{ version: 2, commission_bps: 1500, base: "talent_net", bearer: "client", accepted_at: "2026-12-01T00:00:00Z" }] })] };
    wrap(<JobsTab managerId="m" />);
    fireEvent.change(screen.getByLabelText("Talent"), { target: { value: "r1" } });
    fireEvent.change(screen.getByLabelText("Client"), { target: { value: "c1" } });
    fireEvent.change(screen.getByLabelText("Talent's rate for this job"), { target: { value: "1000" } });
    const box = screen.getByTestId("job-split");
    expect(box.textContent).toMatch(/Talent receives€1,000\.00/);
    expect(box.textContent).toMatch(/Added to the client's price€150\.00/);
  });

  it("refuses an amount it cannot read and never calls the database", () => {
    wrap(<JobsTab managerId="m" />);
    fireEvent.change(screen.getByLabelText("Talent"), { target: { value: "r1" } });
    fireEvent.change(screen.getByLabelText("Client"), { target: { value: "c1" } });
    fireEvent.change(screen.getByLabelText("Job title"), { target: { value: "X" } });
    fireEvent.change(screen.getByLabelText("Talent's rate for this job"), { target: { value: "12.345" } });
    expect(screen.getByRole("alert").textContent).toMatch(/no more decimals/);
    expect((screen.getByRole("button", { name: /send proposal/i }) as HTMLButtonElement).disabled).toBe(true);
    expect(proposeMutate).not.toHaveBeenCalled();
  });

  it("lists proposals with their status; only a waiting one can be withdrawn", () => {
    state.jobs = { data: [job(), job({ id: "j2", title: "Remix", status: "accepted", project_id: "p" }), job({ id: "j3", title: "Teaser", status: "declined" })] };
    wrap(<JobsTab managerId="m" />);
    expect(screen.getByTestId("job-status-proposed").textContent).toBe("Waiting for the talent");
    expect(screen.getByTestId("job-status-accepted").textContent).toMatch(/project created/);
    expect(screen.getAllByRole("button", { name: "Withdraw" })).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: "Withdraw" }));
    expect(withdrawMutate).toHaveBeenCalledWith({ p_job: "j1" });
  });

  it("a failed read says so, never shows an empty list", () => {
    state.jobs = { isError: true };
    wrap(<JobsTab managerId="m" />);
    expect(screen.getByRole("alert").textContent).toMatch(/couldn't load/);
  });
});

describe("MyJobProposals (talent)", () => {
  it("renders nothing when there is no proposal", () => {
    const { container } = wrap(<MyJobProposals userId="t1" />);
    expect(container.textContent).toBe("");
  });

  it("shows the database's split before the buttons, and answers with the job id", () => {
    state.mine = { data: [mine()] };
    wrap(<MyJobProposals userId="t1" />);
    const card = screen.getByTestId("job-proposal");
    expect(card.textContent).toContain("€900.00");
    expect(card.textContent).toContain("€100.00");
    expect(card.textContent).toMatch(/Terms v1, fixed for this job/);
    expect(card.textContent).toMatch(/Kretopia holds and pays out nothing/);
    fireEvent.click(within(card).getByRole("button", { name: "Accept this job" }));
    expect(respondMutate).toHaveBeenCalledWith({ p_job: "j1", p_accept: true });
    fireEvent.click(within(card).getByRole("button", { name: "Decline" }));
    expect(respondMutate).toHaveBeenCalledWith({ p_job: "j1", p_accept: false });
  });

  it("an accepted job links to its project and has no buttons; earlier ones sit in a disclosure", () => {
    state.mine = { data: [mine({ status: "accepted", project_id: "p9" })] };
    wrap(<MyJobProposals userId="t1" />);
    expect(screen.queryByRole("button", { name: "Accept this job" })).toBeNull();
    expect(screen.getByRole("link", { name: "Open the project" }).getAttribute("href")).toBe("/studio/p9");
    expect(screen.getByText(/Earlier proposals \(1\)/)).toBeTruthy();
  });

  it("a failed read is an error, not 'no proposal'", () => {
    state.mine = { isError: true };
    wrap(<MyJobProposals userId="t1" />);
    expect(screen.getByRole("alert").textContent).toMatch(/couldn't load/);
  });
});
