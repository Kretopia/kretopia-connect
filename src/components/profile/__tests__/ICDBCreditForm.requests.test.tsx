import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Saving a credit asks the people named on it to confirm it. The form used to announce "N confirmation requests sent" whatever
 * happened next. These tests save a real form and compare what it says with what was really recorded and mailed.
 */
type Row = Record<string, unknown>;
const world = vi.hoisted(() => ({
  rows: [] as Record<string, unknown>[],
  refuse: new Set<string>(),
  invite: vi.fn(),
  notify: vi.fn(async () => {}),
  toast: { success: vi.fn(), warning: vi.fn(), error: vi.fn(), message: vi.fn() },
}));

vi.mock("sonner", () => ({ toast: world.toast }));
vi.mock("@/lib/productAnalytics", () => ({ trackCosignRequested: vi.fn(async () => {}) }));
vi.mock("@/lib/cosignNotifications", () => ({
  cosignRequestPath: (t: string) => `/credit-verify?token=${t}`,
  notifyCosignRequest: world.notify,
}));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    functions: { invoke: (name: string, arg: unknown) => (name === "send-credit-invite" ? world.invite(arg) : Promise.resolve({ data: null, error: null })) },
    from: (table: string) => {
      if (table === "credits") return { insert: () => ({ select: () => ({ single: async () => ({ data: { id: "credit-1" }, error: null }) }) }) };
      if (table === "profiles") return { select: () => ({ ilike: () => ({ neq: () => ({ limit: async () => ({ data: [{ user_id: "member-ana", full_name: "Ana Example", avatar_url: null, role: "Colorist" }] }) }) }) }) };
      return {
        insert: (row: Row) => ({ select: () => ({ maybeSingle: async () => {
          const who = String(row.endorser_id ?? row.endorser_email);
          if (world.refuse.has(who)) return { data: null, error: { message: "refused" } };
          const saved = { ...row, token: `token-${who}` };
          world.rows.push(saved);
          return { data: saved, error: null };
        } }) }),
        select: () => ({ eq: () => ({ eq: async () => ({ data: world.rows, error: null }) }) }),
      };
    },
  },
}));

import { ICDBCreditForm } from "../ICDBCreditForm";

const onCreditAdded = vi.fn();
const onSuccess = vi.fn();
const emailed = (...emails: string[]) => ({ data: { success: true, invites: emails.map((email) => ({ email, email_sent: true })) }, error: null });

function openForm() {
  render(<ICDBCreditForm open onOpenChange={vi.fn()} onSuccess={onSuccess} onCreditAdded={onCreditAdded} userId="owner-1" prefill={{ project_name: "Harbour Film", role: "Editor" }} />);
}
async function addMember() {
  fireEvent.change(screen.getByPlaceholderText("Search platform users..."), { target: { value: "Ana" } });
  fireEvent.click(await screen.findByText("Ana Example"));
}
function addPerson(name: string, email: string) {
  if (!screen.queryByPlaceholderText("Email")) fireEvent.click(screen.getByRole("button", { name: /Invite someone not on Kretopia/ }));
  fireEvent.change(screen.getByPlaceholderText("Name"), { target: { value: name } });
  const field = screen.getByPlaceholderText("Email");
  fireEvent.change(field, { target: { value: email } });
  fireEvent.click(field.parentElement!.querySelector("button")!);
}
async function save() {
  fireEvent.click(screen.getByRole("button", { name: "Add Credit" }));
  await waitFor(() => expect(onSuccess).toHaveBeenCalled());
}

beforeEach(() => {
  vi.clearAllMocks();
  world.rows = [];
  world.refuse.clear();
  world.invite.mockResolvedValue(emailed());
});

describe("saving a credit and asking for confirmation", () => {
  it("everyone was asked: one request each, the member is notified with their own link, and the count is announced", async () => {
    world.invite.mockResolvedValue(emailed("ben@x.invalid"));
    openForm();
    await addMember();
    addPerson("Ben", "Ben@X.invalid");
    await save();
    expect(world.rows).toEqual([
      expect.objectContaining({ credit_id: "credit-1", requested_by: "owner-1", endorser_id: "member-ana", status: "pending" }),
      expect.objectContaining({ credit_id: "credit-1", requested_by: "owner-1", endorser_email: "ben@x.invalid", status: "pending" }),
    ]);
    expect(world.notify).toHaveBeenCalledWith(expect.objectContaining({ endorserId: "member-ana", token: "token-member-ana" }));
    expect(world.toast.success).toHaveBeenCalledWith("Credit added. 2 confirmation requests sent.");
    expect(world.toast.warning).not.toHaveBeenCalled();
  });

  it.each([
    ["the email server fails", async () => ({ data: null, error: { message: "500" } })],
    ["the call breaks", async () => { throw new Error("offline"); }],
    ["the address is refused", async () => ({ data: { invites: [{ email: "ben@x.invalid", email_sent: false }] }, error: null })],
    ["the server does not say whether it was sent", async () => ({ data: { invites: [{ email: "ben@x.invalid" }] }, error: null })],
  ])("no email announced when %s: the member gets the link to send", async (_why, answer) => {
    const writeText = vi.fn(async () => {});
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    world.invite.mockImplementation(answer);
    openForm();
    addPerson("Ben", "ben@x.invalid");
    await save();
    expect(world.toast.success).not.toHaveBeenCalled();
    const [title, options] = world.toast.warning.mock.calls[0];
    expect(title).toBe("Credit added, but not everyone was asked.");
    expect(options.description).toBe("No email confirmed for Ben. Send the link yourself.");
    options.action.onClick();
    expect(writeText).toHaveBeenCalledWith(expect.stringMatching(/\/credit-verify\?token=token-ben@x\.invalid$/));
  });

  it("shares the link that works now when the email step replaced the request's token", async () => {
    const writeText = vi.fn(async () => {});
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    world.invite.mockImplementation(async () => { world.rows[0].token = "new-token"; return { data: { invites: [] }, error: null }; });
    openForm();
    addPerson("Ben", "ben@x.invalid");
    await save();
    world.toast.warning.mock.calls[0][1].action.onClick();
    expect(writeText).toHaveBeenCalledWith(expect.stringMatching(/token=new-token$/));
  });

  it("a request that was not saved is named, nobody is mailed for it, and the credit goes to the next step", async () => {
    world.refuse.add("member-ana").add("ben@x.invalid");
    openForm();
    await addMember();
    addPerson("Ben", "ben@x.invalid");
    await save();
    expect(world.notify).not.toHaveBeenCalled();
    expect(world.invite).not.toHaveBeenCalled();
    expect(world.toast.warning.mock.calls[0][1]).toMatchObject({ description: "Ana Example, Ben could not be asked. Try again from your credits.", action: undefined });
    expect(onCreditAdded).toHaveBeenCalledWith(expect.objectContaining({ id: "credit-1" }));
  });

  it("nobody named: the same message as before, and the same next step", async () => {
    openForm();
    await save();
    expect(world.toast.success).toHaveBeenCalledWith("Credit added. Now get it confirmed so it counts.");
    expect(onCreditAdded).toHaveBeenCalled();
    expect(world.invite).not.toHaveBeenCalled();
  });

  it("one address is asked once, whatever its case", async () => {
    world.invite.mockResolvedValue(emailed("ben@x.invalid"));
    openForm();
    addPerson("Ben", "ben@x.invalid");
    addPerson("Ben", "BEN@x.invalid");
    await save();
    expect(world.rows).toHaveLength(1);
    expect(world.toast.success).toHaveBeenCalledWith("Credit added. 1 confirmation request sent.");
  });
});
