import { describe, it, expect, vi } from "vitest";
import { useState } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { BankPicker } from "../BankPicker";
import type { BankEntry } from "@/lib/banks/bankRegistry";

function Harness({ onPick }: { onPick: (b: BankEntry | null) => void }) {
  const [value, setValue] = useState("");
  const [picked, setPicked] = useState<BankEntry | null>(null);
  return <BankPicker id="bank" value={value} picked={picked} onChange={setValue} onPick={(b) => { setPicked(b); onPick(b); }} />;
}

describe("BankPicker", () => {
  it("suggests popular and online banks before anything is typed", () => {
    render(<Harness onPick={vi.fn()} />);
    fireEvent.focus(screen.getByRole("combobox"));
    expect(screen.getByRole("group", { name: "Popular banks" })).toBeInTheDocument();
    expect(screen.getByRole("group", { name: "Online banks" })).toBeInTheDocument();
    expect(screen.getByRole("option", { name: /Revolut/ })).toBeInTheDocument();
    expect(screen.getByRole("option", { name: /HSBC/ })).toBeInTheDocument();
  });

  it("shows the bank's tile while typing and picks it from the list", () => {
    const onPick = vi.fn();
    render(<Harness onPick={onPick} />);
    const input = screen.getByRole("combobox");
    fireEvent.change(input, { target: { value: "mon" } });
    // The tile beside the field already points at the best match.
    expect(screen.getAllByRole("img", { name: "Monzo" }).length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole("option", { name: /Monzo/ }));
    expect(onPick).toHaveBeenCalledWith(expect.objectContaining({ id: "monzo" }));
    expect(input).toHaveValue("Monzo");
  });

  it("picks with the keyboard", () => {
    const onPick = vi.fn();
    render(<Harness onPick={onPick} />);
    const input = screen.getByRole("combobox");
    fireEvent.change(input, { target: { value: "rev" } });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(onPick).toHaveBeenCalledWith(expect.objectContaining({ id: "revolut" }));
  });

  it("never invents a bank: an unknown name stays as typed with a generic tile", () => {
    const onPick = vi.fn();
    render(<Harness onPick={onPick} />);
    fireEvent.change(screen.getByRole("combobox"), { target: { value: "Caisse du village" } });
    expect(screen.queryByRole("option")).not.toBeInTheDocument();
    expect(screen.getByRole("img", { name: "Bank account" })).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent(/No suggestion/);
    expect(onPick).not.toHaveBeenCalled();
  });
});
