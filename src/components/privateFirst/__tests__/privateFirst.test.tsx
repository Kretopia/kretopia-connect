import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/components/BrandLogo", () => ({ BrandLogo: () => <div data-testid="brand-logo" /> }));
vi.mock("react-helmet-async", () => ({ Helmet: () => null, HelmetProvider: ({ children }: { children: unknown }) => children }));

import { OwnerFlow } from "../OwnerFlow";
import { RecipientView } from "../RecipientView";
import PrivateWorkPreview from "@/pages/PrivateWorkPreview";
import SharedWorkPreview from "@/pages/SharedWorkPreview";

const wrap = (ui: React.ReactNode) => render(<MemoryRouter>{ui}</MemoryRouter>);

describe("dormant pages", () => {
  it("send a visitor home while the switch is off", () => {
    for (const [path, Page] of [["/private-work", PrivateWorkPreview], ["/shared-work", SharedWorkPreview]] as const) {
      const { unmount } = render(
        <MemoryRouter initialEntries={[path]}><Routes><Route path={path} element={<Page />} /><Route path="/" element={<p>home</p>} /></Routes></MemoryRouter>,
      );
      expect(screen.getByText("home")).toBeTruthy();
      unmount();
    }
  });
});

describe("OwnerFlow", () => {
  it("asks for a title before saving", () => {
    wrap(<OwnerFlow />);
    fireEvent.change(screen.getByLabelText("Work"), { target: { value: "  " } });
    fireEvent.click(screen.getByRole("button", { name: "Save privately" }));
    expect(screen.getByText("Add a title to save this work.")).toBeTruthy();
  });

  it("saves privately, adds evidence and details, then shares one version", () => {
    wrap(<OwnerFlow />);
    fireEvent.click(screen.getByRole("button", { name: "Save privately" }));
    expect(screen.getByText(/Saved privately/)).toBeTruthy();
    expect(screen.getByText("Only you")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: /Add evidence/ }));
    fireEvent.click(screen.getByRole("button", { name: "File" }));
    expect(screen.getByText(/Evidence · 1 item/)).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: /Add details/ }));
    fireEvent.click(screen.getByRole("button", { name: "Finished" }));
    fireEvent.click(screen.getByRole("button", { name: "Open to collaboration" }));

    fireEvent.click(screen.getByRole("button", { name: "Choose who sees it" }));
    fireEvent.click(screen.getByRole("button", { name: "Share a version" }));
    fireEvent.change(screen.getByLabelText("Who (email)"), { target: { value: "not-an-email" } });
    fireEvent.click(screen.getByRole("button", { name: "Send version 1" }));
    expect(screen.getByText("That email does not look right.")).toBeTruthy();

    fireEvent.change(screen.getByLabelText("Who (email)"), { target: { value: "dana@example.com" } });
    fireEvent.click(screen.getByRole("button", { name: "Send version 1" }));
    expect(screen.getByText("Where this work is shared")).toBeTruthy();
    expect(screen.getByText("dana@example.com")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Revoke access" }));
    expect(screen.getByText(/Revoked\. The link no longer works/)).toBeTruthy();
  });

  it("offers credit to someone, and says nothing is public until they accept", () => {
    wrap(<OwnerFlow />);
    fireEvent.click(screen.getByRole("button", { name: "Save privately" }));
    fireEvent.click(screen.getByRole("button", { name: /Give someone credit/ }));
    expect(screen.getByText(/Nothing is public until they accept/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Send credit offer" }));
    expect(screen.getByText("Say who you are crediting.")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Who"), { target: { value: "Sam" } });
    fireEvent.click(screen.getByRole("button", { name: "Send credit offer" }));
    expect(screen.getByText(/Credit offered\./)).toBeTruthy();
  });
});

describe("RecipientView", () => {
  const open = () => { fireEvent.change(screen.getByLabelText("Code"), { target: { value: "123456" } }); fireEvent.click(screen.getByRole("button", { name: "Open" })); };

  it("needs the code before showing the work", () => {
    wrap(<RecipientView />);
    fireEvent.click(screen.getByRole("button", { name: "Open" }));
    expect(screen.getByText("Enter the code from the email.")).toBeTruthy();
    open();
    expect(screen.getByText("Tide Lines")).toBeTruthy();
  });

  it("lets an organization confirm, and says it gives no rights", () => {
    wrap(<RecipientView />);
    open();
    fireEvent.click(screen.getByRole("button", { name: "Confirm this credit" }));
    expect(screen.getByText(/gives no ownership, editing or licensing rights/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Sign in to confirm" }));
    expect(screen.getByText(/Confirmed\./)).toBeTruthy();
    expect(screen.getAllByText("Organization Confirmed").length).toBeGreaterThan(0);
  });

  it("gives a buyer no confirm action, only enquiries", () => {
    wrap(<RecipientView />);
    fireEvent.click(screen.getByRole("button", { name: "Buyer" }));
    open();
    expect(screen.queryByRole("button", { name: /Confirm this credit|Co-sign/ })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Send a licensing enquiry" }));
    fireEvent.click(screen.getByRole("button", { name: "Send enquiry" }));
    expect(screen.getByText("Add an email so Maya can reply.")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Your email"), { target: { value: "buyer@company.com" } });
    fireEvent.click(screen.getByRole("button", { name: "Send enquiry" }));
    expect(screen.getByText(/Enquiry sent\./)).toBeTruthy();
  });

  it("marks a flagged credit as disputed", () => {
    wrap(<RecipientView />);
    open();
    fireEvent.click(screen.getByRole("button", { name: "Flag a problem" }));
    fireEvent.click(screen.getByRole("button", { name: "Send flag" }));
    expect(screen.getAllByText("Disputed · under review").length).toBeGreaterThan(0);
  });
});
