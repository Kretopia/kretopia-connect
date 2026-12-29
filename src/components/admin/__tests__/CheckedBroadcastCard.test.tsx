import { readFileSync } from "node:fs";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const invoke = vi.fn();
vi.mock("@/integrations/supabase/client", () => ({ supabase: { functions: { invoke: (...a: unknown[]) => invoke(...a) } } }));
// Radix's select needs a real pointer; a native one keeps the same contract (value, onValueChange, options).
vi.mock("@/components/ui/select", () => ({
  Select: ({ value, onValueChange, disabled, children }: { value: string; onValueChange: (v: string) => void; disabled?: boolean; children: React.ReactNode }) => (
    <select aria-label="Who gets it" value={value} disabled={disabled} onChange={(e) => onValueChange(e.target.value)}><option value="" />{children}</select>
  ),
  SelectTrigger: () => null, SelectValue: () => null,
  SelectContent: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  SelectItem: ({ value, children }: { value: string; children: React.ReactNode }) => <option value={value}>{children}</option>,
}));

import { ADMIN_BROADCAST_PUBLISHED, adminBroadcastEnabled } from "@/config/adminBroadcast";
import { CheckedBroadcastCard } from "../CheckedBroadcastCard";

type Body = Record<string, unknown>;
const COUNT = { matched: 5, willReceive: 3, skipped: { suppressed: 2 }, from: "Sample Founder <founder@example.invalid>", postalAddress: true };
let answers: Record<string, (body: Body) => unknown>;
const bodies = (action: string) => invoke.mock.calls.map((c) => c[1].body as Body).filter((b) => b.action === action);
const type = (label: RegExp, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const button = (name: string | RegExp) => screen.getByRole("button", { name });
const write = () => { type(/Subject Line/, "News"); type(/Email Body/, "Hello"); };
const count = async () => { type(/Who gets it/, "all"); fireEvent.click(button("Count")); await screen.findByTestId("broadcast-count"); };
const test = async () => { fireEvent.click(button("Send a test to me")); await screen.findByText(/Test sent to me@example.invalid/); };
const confirm = async () => { fireEvent.click(button("Send")); fireEvent.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: /^Send to/ })); };

beforeEach(() => {
  invoke.mockReset();
  answers = { preview: () => COUNT, test: () => ({ sentTo: "me@example.invalid" }), send: () => ({ sent: 3, failed: 0, skipped: 2, stopped: null, next: null }) };
  invoke.mockImplementation(async (_fn: string, { body }: { body: Body }) => {
    try { return { data: await answers[body.action as string](body), error: null }; } catch (e) { return { data: null, error: e }; }
  });
});

describe("the checked broadcast", () => {
  it("is off on the published site, where the older card stays", () => {
    expect(ADMIN_BROADCAST_PUBLISHED.enabled).toBe(false);
    expect(adminBroadcastEnabled()).toBe(false);
    expect(readFileSync("src/pages/Admin.tsx", "utf8")).toContain("adminBroadcastEnabled() ? <CheckedBroadcastCard /> : (");
  });

  it("opens Send only after a count and a test, then sends once to the confirmed number", async () => {
    render(<CheckedBroadcastCard />);
    write();
    expect(button("Send")).toBeDisabled();
    await count();
    expect(screen.getByTestId("broadcast-count")).toHaveTextContent("3 people will get this email");
    expect(screen.getByTestId("broadcast-count")).toHaveTextContent("2 people left out: unsubscribed or undeliverable");
    expect(button("Send")).toBeDisabled();
    await test();
    fireEvent.click(button("Send"));
    const dialog = await screen.findByRole("alertdialog");
    expect(dialog).toHaveTextContent("Send to 3 people?");
    expect(bodies("send")).toEqual([]);
    fireEvent.click(within(dialog).getByRole("button", { name: "Send to 3 people" }));
    expect(await screen.findByText(/Finished: 3 sent, 0 failed, 2 left out/)).toBeInTheDocument();
    expect(bodies("send")).toEqual([expect.objectContaining({ segment: "all", subject: "News", body: "Hello", confirmed: 3 })]);
    expect(button("Send")).toBeDisabled();
  });

  it("asks for a new test when the message changes, and a new count when the group changes", async () => {
    render(<CheckedBroadcastCard />);
    write(); await count(); await test();
    expect(button("Send")).toBeEnabled();
    type(/Email Body/, "Hello again");
    expect(button("Send")).toBeDisabled();
    expect(screen.getByText(/The message changed since your test/)).toBeInTheDocument();
    type(/Email Body/, "Hello");
    expect(button("Send")).toBeEnabled();
    type(/Who gets it/, "never_signed_in");
    expect(screen.queryByTestId("broadcast-count")).toBeNull();
    expect(button("Send")).toBeDisabled();
  });

  it("has no default number of days", async () => {
    render(<CheckedBroadcastCard />);
    type(/Who gets it/, "not_signed_in_for");
    expect(screen.getByLabelText("Days")).toHaveValue("");
    expect(button("Count")).toBeDisabled();
    type(/Days/, "45");
    fireEvent.click(button("Count"));
    expect(bodies("preview")).toEqual([{ action: "preview", segment: "not_signed_in_for", days: 45 }]);
    await screen.findByTestId("broadcast-count");
  });

  it.each([[{ postalAddress: false }, /postal address is not set/], [{ from: null }, /sender is not set up/]])("stays closed with %o", async (over, message) => {
    answers.preview = () => ({ ...COUNT, ...over });
    render(<CheckedBroadcastCard />);
    write(); await count(); await test();
    expect(screen.getByText(message)).toBeInTheDocument();
    expect(button("Send")).toBeDisabled();
  });

  it("sends nothing more and shows the new number when it changed", async () => {
    answers.send = () => ({ changed: true, matched: 5, willReceive: 2, skipped: { suppressed: 3 } });
    render(<CheckedBroadcastCard />);
    write(); await count(); await test(); await confirm();
    expect(await screen.findByRole("alert")).toHaveTextContent(/number of people changed/);
    expect(screen.getByTestId("broadcast-count")).toHaveTextContent("2 people will get this email");
    expect(bodies("send")).toHaveLength(1);
    expect(button("Send")).toBeEnabled();
  });

  it("continues group after group with the same message, and Stop ends it after the current one", async () => {
    let release: (v: unknown) => void = () => {};
    answers.send = (b) => (b.after === "u1" ? new Promise((r) => { release = r; }) : { sent: 1, failed: 0, skipped: 0, stopped: null, next: "u1" });
    render(<CheckedBroadcastCard />);
    write(); await count(); await test(); await confirm();
    await waitFor(() => expect(bodies("send")).toHaveLength(2));
    fireEvent.click(button("Stop"));
    release({ sent: 1, failed: 0, skipped: 0, stopped: null, next: "u2" });
    expect(await screen.findByText(/Stopped: 2 sent/)).toBeInTheDocument();
    expect(bodies("send").map((b) => b.after)).toEqual([undefined, "u1"]);
  });

  it("stops when a whole group fails, with the provider's reason", async () => {
    answers.send = () => ({ sent: 0, failed: 40, skipped: 0, stopped: null, next: "u40", failures: ["domain not verified"] });
    render(<CheckedBroadcastCard />);
    write(); await count(); await test(); await confirm();
    expect(await screen.findByText(/Stopped: 0 sent, 40 failed/)).toBeInTheDocument();
    expect(screen.getByText(/domain not verified/)).toBeInTheDocument();
    expect(bodies("send")).toHaveLength(1);
  });

  it("shows the server's own words when a test is refused, and never claims it left", async () => {
    answers.test = () => { throw { message: "non-2xx", context: new Response(JSON.stringify({ error: "The sender is not set up. Nothing was sent." }), { status: 503 }) }; };
    render(<CheckedBroadcastCard />);
    write();
    fireEvent.click(button("Send a test to me"));
    expect(await screen.findByRole("alert")).toHaveTextContent("The sender is not set up. Nothing was sent.");
    expect(screen.queryByText(/Test sent to/)).toBeNull();
  });
});
