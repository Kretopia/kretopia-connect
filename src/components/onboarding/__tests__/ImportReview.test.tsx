import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { DiscoveredCreditsList, FieldProvenanceNote, ProvenanceLegend } from "../ImportReview";

describe("FieldProvenanceNote", () => {
  it("says where a value came from and removes it on one tap", () => {
    const onRemove = vi.fn();
    render(<FieldProvenanceNote provenance={{ origin: "public", sourceUrl: "https://janedoe.com", confidence: "high" }} fieldLabel="Role" onRemove={onRemove} />);
    expect(screen.getByText(/From janedoe\.com\. Check it\./)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Remove the role we filled in" }));
    expect(onRemove).toHaveBeenCalledTimes(1);
  });
  it("shows the value when the control may not display it, and no button when removal is handled elsewhere", () => {
    render(<FieldProvenanceNote provenance={{ origin: "public", sourceUrl: "https://janedoe.com" }} fieldLabel="Location" valuePreview="Ubud, ID" />);
    expect(screen.getByText(/“Ubud, ID”/)).toBeTruthy();
    expect(screen.queryByRole("button")).toBeNull();
  });
});

describe("ProvenanceLegend", () => {
  it("states that nothing is verified", () => {
    render(<ProvenanceLegend />);
    expect(screen.getByTestId("provenance-legend").textContent).toMatch(/Nothing here is verified/);
  });
});

describe("DiscoveredCreditsList", () => {
  const credits = [
    { project_name: "Night Market", role: "sound designer", year: 2023, source_url: "https://janedoe.com/work" },
    { project_name: "Salt Road", role: "", year: null },
  ];
  it("ticks nothing for the person and says so in the count", () => {
    render(<DiscoveredCreditsList credits={credits} selected={new Set()} onToggle={() => {}} />);
    const boxes = screen.getAllByRole("checkbox");
    expect(boxes).toHaveLength(2);
    boxes.forEach((b) => expect(b.getAttribute("aria-checked")).toBe("false"));
    expect(screen.getByText(/Tick only the ones you worked on \(0 ticked\)/)).toBeTruthy();
  });
  it("asks for the person's own part on each credit, never calls it verified", () => {
    render(<DiscoveredCreditsList credits={credits} selected={new Set()} onToggle={() => {}} />);
    expect(screen.getByText("From janedoe.com. Keep it only if you did this work.")).toBeTruthy();
    expect(screen.getByText("Role not found on the page")).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/verified/i);
  });
  it("toggles by index and reflects the selection", () => {
    const onToggle = vi.fn();
    render(<DiscoveredCreditsList credits={credits} selected={new Set([1])} onToggle={onToggle} />);
    const boxes = screen.getAllByRole("checkbox");
    expect(boxes[1].getAttribute("aria-checked")).toBe("true");
    fireEvent.click(boxes[0]);
    expect(onToggle).toHaveBeenCalledWith(0);
  });
  it("renders nothing without credits", () => {
    const { container } = render(<DiscoveredCreditsList credits={[]} selected={new Set()} onToggle={() => {}} />);
    expect(container.firstChild).toBeNull();
  });
});
