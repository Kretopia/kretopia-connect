import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * What a member types in "Add Credit" and what is really written. The form was only tested on the requests it sends once the credit
 * is saved; these tests cover the row itself, a refusal, and what must not happen before the save.
 */
type Row = Record<string, unknown>;
const world = vi.hoisted(() => ({
  inserts: [] as Record<string, unknown>[],
  insert: vi.fn(),
  claims: [] as { row: Record<string, unknown>; id: string; creditsSaved: number }[],
  invoke: vi.fn(),
  toast: { success: vi.fn(), warning: vi.fn(), error: vi.fn(), message: vi.fn() },
}));

vi.mock("sonner", () => ({ toast: world.toast }));
vi.mock("@/lib/errorLogger", () => ({ logClientError: vi.fn(async () => {}) }));
vi.mock("@/lib/productAnalytics", () => ({ trackCosignRequested: vi.fn(async () => {}) }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    functions: { invoke: (name: string, arg: unknown) => world.invoke(name, arg) },
    from: (table: string) => {
      if (table === "credits") return { insert: (row: Row) => ({ select: () => ({ single: () => world.insert(row) }) }) };
      if (table === "icdb_project_roles") {
        return { update: (row: Row) => ({ eq: async (_c: string, id: string) => { world.claims.push({ row, id, creditsSaved: world.inserts.length }); return { error: null }; } }) };
      }
      throw new Error(`unexpected table ${table}`);
    },
  },
}));

import { ICDBCreditForm } from "../ICDBCreditForm";

const onSuccess = vi.fn();
const onOpenChange = vi.fn();
const onCreditAdded = vi.fn();
const openForm = (prefill: Parameters<typeof ICDBCreditForm>[0]["prefill"] = null) =>
  render(<ICDBCreditForm open onOpenChange={onOpenChange} onSuccess={onSuccess} onCreditAdded={onCreditAdded} userId="owner-1" prefill={prefill} />);
const titleField = () => screen.getByPlaceholderText(/Carnival 2025 Main Stage/) as HTMLInputElement;
const roleField = () => screen.getByPlaceholderText(/Stage Manager, Director/) as HTMLInputElement;
const addCredit = () => screen.getByRole("button", { name: "Add Credit" });
const goManual = () => fireEvent.click(screen.getByRole("button", { name: /manually/ }));

const zone = process.env.TZ;
// West of Greenwich, where midnight UTC on 1 January is still the year before.
beforeAll(() => { process.env.TZ = "America/Port_of_Spain"; });
afterAll(() => { if (zone === undefined) delete process.env.TZ; else process.env.TZ = zone; });

beforeEach(() => {
  vi.clearAllMocks();
  world.inserts = [];
  world.claims = [];
  world.invoke.mockResolvedValue({ data: null, error: null });
  world.insert.mockImplementation(async (row: Row) => { world.inserts.push(row); return { data: { id: "credit-1" }, error: null }; });
});

describe("the credit that is written", () => {
  it("a first credit typed by hand: one row for the member, with what they typed and nothing they did not say", async () => {
    openForm();
    goManual();
    fireEvent.change(titleField(), { target: { value: "  Harbour Film " } });
    fireEvent.change(roleField(), { target: { value: " Editor" } });
    fireEvent.click(addCredit());
    await waitFor(() => expect(onSuccess).toHaveBeenCalledTimes(1));
    expect(world.inserts).toHaveLength(1);
    expect(world.inserts[0]).toMatchObject({
      user_id: "owner-1", project_name: "Harbour Film", role: "Editor", source: "manual",
      year: null, start_date: null, description: null, url: null, collaborator_user_ids: null,
    });
    // Trust is decided elsewhere: the form never sends a verification value.
    expect(Object.keys(world.inserts[0]).filter((k) => /verif|endorse/.test(k))).toEqual([]);
    expect(onOpenChange).toHaveBeenCalledWith(false);
    expect(onCreditAdded).toHaveBeenCalledWith({ id: "credit-1", project_name: "Harbour Film", role: "Editor", year: undefined });
  });

  it("keeps the year of the date, wherever the member lives", async () => {
    expect(new Date("2019-01-01").getFullYear()).toBe(2018); // the trap this test guards against is really set
    openForm({ project_name: "Harbour Film", role: "Editor", start_date: "2019-01-01" });
    fireEvent.click(addCredit());
    await waitFor(() => expect(onSuccess).toHaveBeenCalled());
    expect(world.inserts[0]).toMatchObject({ year: 2019, start_date: "2019-01-01" });
  });

  it("a project found by the search keeps its own year", async () => {
    world.invoke.mockImplementation(async (name: string) =>
      name === "search-credits-web"
        ? { data: { results: [{ title: "Harbour Film", type: "film", role_suggestion: "Editor", year: 2021, platform: null, description: null, url: "https://example.invalid/f", image_url: null, location: null, client_brand: null }] }, error: null }
        : { data: null, error: null });
    openForm();
    const search = screen.getByPlaceholderText(/Search any project/);
    fireEvent.change(search, { target: { value: "Harbour" } });
    fireEvent.keyDown(search, { key: "Enter" });
    fireEvent.click(await screen.findByText("Harbour Film"));
    fireEvent.click(addCredit());
    await waitFor(() => expect(onSuccess).toHaveBeenCalled());
    expect(world.inserts[0]).toMatchObject({ project_name: "Harbour Film", role: "Editor", year: 2021, url: "https://example.invalid/f", project_type: "film" });
  });

  it.each([["", "Editor"], ["Harbour Film", ""], ["   ", "Editor"], ["Harbour Film", "  "]])("nothing is written without a title and a role (%j, %j)", async (title, role) => {
    openForm();
    goManual();
    fireEvent.change(titleField(), { target: { value: title } });
    fireEvent.change(roleField(), { target: { value: role } });
    fireEvent.click(addCredit());
    await waitFor(() => expect(world.toast.error).toHaveBeenCalledWith("Project name and role are required"));
    expect(world.insert).not.toHaveBeenCalled();
    expect(onOpenChange).not.toHaveBeenCalled();
  });

  it("two quick clicks write one credit", async () => {
    let finish!: (v: unknown) => void;
    world.insert.mockImplementation((row: Row) => { world.inserts.push(row); return new Promise((r) => { finish = r; }); });
    openForm({ project_name: "Harbour Film", role: "Editor" });
    const button = addCredit();
    fireEvent.click(button);
    fireEvent.click(button);
    expect(button).toBeDisabled();
    finish({ data: { id: "credit-1" }, error: null });
    await waitFor(() => expect(onSuccess).toHaveBeenCalledTimes(1));
    expect(world.inserts).toHaveLength(1);
  });
});

describe("when the credit is refused", () => {
  it.each([
    ["the server refuses it", async () => ({ data: null, error: { message: "row refused", code: "42501" } })],
    ["the connection drops", async () => { throw new Error("Failed to fetch"); }],
  ])("%s: no success is announced, the form stays open with everything typed, and a second try works", async (_why, answer) => {
    world.insert.mockImplementationOnce(answer);
    openForm();
    goManual();
    fireEvent.change(titleField(), { target: { value: "Harbour Film" } });
    fireEvent.change(roleField(), { target: { value: "Editor" } });
    fireEvent.click(addCredit());
    await waitFor(() => expect(world.toast.error).toHaveBeenCalledWith(expect.stringMatching(/^Failed to add credit: /)));
    expect(world.toast.success).not.toHaveBeenCalled();
    expect(world.invoke).not.toHaveBeenCalledWith("verify-credit", expect.anything());
    expect(onSuccess).not.toHaveBeenCalled();
    expect(onCreditAdded).not.toHaveBeenCalled();
    expect(onOpenChange).not.toHaveBeenCalled();
    expect(titleField().value).toBe("Harbour Film");
    expect(roleField().value).toBe("Editor");
    await waitFor(() => expect(addCredit()).toBeEnabled());
    fireEvent.click(addCredit());
    await waitFor(() => expect(onSuccess).toHaveBeenCalledTimes(1));
    expect(world.inserts).toHaveLength(1);
  });
});

describe("a role taken from the shared project database", () => {
  async function pickRole() {
    world.invoke.mockImplementation(async (name: string) =>
      name === "search-icdb"
        ? { data: { projects: [{ id: "p1", title: "Harbour Film", type: "film", year: 2020, icdb_project_roles: [{ id: "role-1", role_title: "Editor", is_claimed: false }] }] }, error: null }
        : { data: { results: [] }, error: null });
    openForm();
    const search = screen.getByPlaceholderText(/Search any project/);
    fireEvent.change(search, { target: { value: "Harbour" } });
    fireEvent.keyDown(search, { key: "Enter" });
    fireEvent.click(await screen.findByRole("button", { name: "Editor" }));
    await waitFor(() => expect(roleField().value).toBe("Editor"));
  }

  it("is not taken from others while the member is still only looking", async () => {
    await pickRole();
    expect(world.claims).toEqual([]);
  });

  it("is claimed once, after the credit is saved", async () => {
    await pickRole();
    fireEvent.click(addCredit());
    await waitFor(() => expect(world.claims).toEqual([{ row: { claimed_by: "owner-1", is_claimed: true }, id: "role-1", creditsSaved: 1 }]));
    expect(world.inserts[0]).toMatchObject({ project_name: "Harbour Film", role: "Editor", year: 2020 });
  });

  it("is left alone when the credit was refused, or when the member saved another role", async () => {
    await pickRole();
    world.insert.mockImplementationOnce(async () => ({ data: null, error: { message: "row refused" } }));
    fireEvent.click(addCredit());
    await waitFor(() => expect(world.toast.error).toHaveBeenCalled());
    expect(world.claims).toEqual([]);
    fireEvent.change(roleField(), { target: { value: "Runner" } });
    await waitFor(() => expect(addCredit()).toBeEnabled());
    fireEvent.click(addCredit());
    await waitFor(() => expect(onSuccess).toHaveBeenCalled());
    expect(world.claims).toEqual([]);
  });
});
