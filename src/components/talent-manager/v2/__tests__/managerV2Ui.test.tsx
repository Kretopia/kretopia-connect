import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import type { LedgerLine } from "../useManagerV2";

const state: { ledger: { data?: LedgerLine[]; isLoading?: boolean; isError?: boolean }; reps: { data?: unknown[]; isLoading?: boolean; isError?: boolean } } = { ledger: {}, reps: {} };
const createMutate = vi.fn();

vi.mock("../useManagerV2", async () => {
  const mutation = { mutate: vi.fn(), isPending: false };
  const q = (s: () => Record<string, unknown>) => () => ({ refetch: vi.fn(), ...s() });
  return {
    useLedger: q(() => state.ledger),
    useMarkPaidExternal: () => mutation,
    useRaiseDispute: () => mutation,
    useRepresentations: q(() => state.reps),
    useInvitations: q(() => ({ data: [] })),
    useCreateInvitation: () => ({ mutate: createMutate, isPending: false }),
    useRevokeInvitation: () => mutation,
    useEndRepresentation: () => mutation,
    useProposeTerms: () => mutation,
  };
});
vi.mock("../../useTalentManager", () => ({ useTalentProfiles: () => ({ data: {} }) }));

import { CommissionTab } from "../CommissionTab";
import { RepresentationTab } from "../RepresentationTab";
import { TermsPreview } from "../TermsPreview";

const line = (o: Partial<LedgerLine>): LedgerLine => ({ id: "l", kind: "accrual", currency: "EUR", base_minor: 100000, commission_minor: 10000, livemode: true, related_id: null, recorded_at: "2026-12-01T10:00:00Z", manager_id: "m", talent_user_id: "t", project_id: "p", rate_bps: 1000, ...o });

beforeEach(() => { state.ledger = {}; state.reps = { data: [] }; createMutate.mockClear(); });

describe("TermsPreview", () => {
  it("talent bears it: the client's price does not change and the numbers add up", () => {
    render(<TermsPreview bps={1000} bearer="talent" />);
    const box = screen.getByTestId("terms-preview");
    expect(box.textContent).toContain("900.00");
    expect(box.textContent).toContain("100.00");
    expect(box.textContent).toMatch(/client's price does not change/);
    expect(box.textContent).toMatch(/not a payment/);
  });
  it("client bears it: the talent keeps the whole rate", () => {
    render(<TermsPreview bps={1000} bearer="client" />);
    expect(screen.getByTestId("terms-preview").textContent).toMatch(/Added to the client's price/);
  });
});

describe("CommissionTab", () => {
  it("failed read says so and shows no number", () => {
    state.ledger = { isError: true };
    render(<CommissionTab userId="u" viewer="manager" />);
    expect(screen.getByRole("alert").textContent).toMatch(/nothing is shown rather than a wrong number/);
    expect(screen.queryByTestId("ledger-totals")).toBeNull();
  });
  it("no rows is an empty state, not zero", () => {
    state.ledger = { data: [] };
    render(<CommissionTab userId="u" viewer="manager" />);
    expect(screen.getByTestId("ledger-empty").textContent).toMatch(/No managed payment recorded yet/);
  });
  it("one block per currency, never added together; test rows hidden until asked", () => {
    state.ledger = { data: [line({ id: "1" }), line({ id: "2", currency: "USD", commission_minor: 500 }), line({ id: "3", livemode: false, commission_minor: 99999 })] };
    render(<CommissionTab userId="u" viewer="manager" />);
    const totals = screen.getByTestId("ledger-totals");
    expect(totals.querySelectorAll("li")).toHaveLength(2);
    expect(totals.textContent).toContain("€100.00");
    expect(totals.textContent).toContain("$5.00");
    expect(totals.textContent).not.toContain("999.99");
    fireEvent.click(screen.getByRole("switch", { name: /test-mode/i }));
    expect(screen.getByTestId("ledger-totals").textContent).toContain("€1,099.99");
  });
  it("the copy never says paid by Kretopia", () => {
    state.ledger = { data: [line({})] };
    const { container } = render(<CommissionTab userId="u" viewer="manager" />);
    expect(container.textContent).toMatch(/Kretopia does not hold or pay this money/);
    expect(container.textContent).not.toMatch(/we pay|automatic(ally)? paid|guaranteed/i);
  });
  it("the manager can mark an open accrual settled; the talent gets a question button instead", () => {
    state.ledger = { data: [line({})] };
    const { unmount } = render(<CommissionTab userId="u" viewer="manager" />);
    expect(screen.getByRole("button", { name: "Mark settled" })).toBeTruthy();
    unmount();
    render(<CommissionTab userId="u" viewer="talent" />);
    expect(screen.queryByRole("button", { name: "Mark settled" })).toBeNull();
    expect(screen.getByRole("button", { name: "Question this line" })).toBeTruthy();
  });
  it("an accrual already settled outside Kretopia offers no second payout", () => {
    state.ledger = { data: [line({ id: "a" }), line({ id: "p", kind: "paid_external", related_id: "a", base_minor: 0 })] };
    render(<CommissionTab userId="u" viewer="manager" />);
    expect(screen.queryByRole("button", { name: "Mark settled" })).toBeNull();
  });
});

describe("RepresentationTab invite form", () => {
  const renderTab = () => render(<MemoryRouter><RepresentationTab managerId="m" /></MemoryRouter>);
  it("sends the exact terms the preview shows", () => {
    renderTab();
    fireEvent.change(screen.getByLabelText("Commission (%)"), { target: { value: "12,5" } });
    fireEvent.click(screen.getByRole("button", { name: "Create invitation link" }));
    expect(createMutate).toHaveBeenCalledWith({ p_commission_bps: 1250, p_base: "talent_net", p_bearer: "talent", p_ttl_days: 14 });
  });
  it("refuses a rate above the cap and says why, without calling the server", () => {
    renderTab();
    fireEvent.change(screen.getByLabelText("Commission (%)"), { target: { value: "35" } });
    expect(screen.getByRole("alert").textContent).toMatch(/between 0 and 20%/);
    expect((screen.getByRole("button", { name: "Create invitation link" }) as HTMLButtonElement).disabled).toBe(true);
    expect(createMutate).not.toHaveBeenCalled();
  });
  it("an unreachable backend is an explicit state, not an empty roster", () => {
    state.reps = { isError: true };
    renderTab();
    expect(screen.getByRole("alert").textContent).toMatch(/couldn't load this section/);
    expect(screen.queryByText(/No one yet/)).toBeNull();
  });
});
