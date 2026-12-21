import { describe, expect, it, vi, beforeEach } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";

type Result = { data: unknown; error: unknown };
const results: { transcript: Result; items: Result } = { transcript: { data: null, error: null }, items: { data: [], error: null } };

vi.mock("@/integrations/supabase/client", () => {
  const channel = { on: () => channel, subscribe: () => channel };
  return {
    supabase: {
      from: (table: string) => {
        const q: any = {
          select: () => q,
          eq: () => q,
          maybeSingle: () => Promise.resolve(results.transcript),
          order: () => Promise.resolve(table === "call_action_items" ? results.items : results.transcript),
        };
        return q;
      },
      channel: () => channel,
      removeChannel: () => {},
      functions: { invoke: vi.fn() },
    },
  };
});
vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast: vi.fn() }) }));

import { CallRecapSheet } from "../CallRecapSheet";

describe("call recap: a failed read is not an empty or forbidden recap", () => {
  beforeEach(() => {
    results.transcript = { data: null, error: null };
    results.items = { data: [], error: null };
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  it("says the recap could not be loaded and offers to try again when the read fails", async () => {
    results.transcript = { data: null, error: { message: "network" } };
    render(<CallRecapSheet open onOpenChange={() => {}} transcriptId="t1" />);
    expect(await screen.findByText("Couldn't load this recap")).toBeInTheDocument();
    expect(screen.queryByText("This recap isn't available to you")).not.toBeInTheDocument();

    results.transcript = { data: null, error: null };
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("This recap isn't available to you")).toBeInTheDocument();
  });

  it("says the recap is not available when the read succeeds with no row", async () => {
    render(<CallRecapSheet open onOpenChange={() => {}} transcriptId="t2" />);
    expect(await screen.findByText("This recap isn't available to you")).toBeInTheDocument();
    expect(screen.queryByText("Couldn't load this recap")).not.toBeInTheDocument();
  });
});
