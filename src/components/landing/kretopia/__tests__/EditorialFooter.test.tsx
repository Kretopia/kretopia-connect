import { describe, expect, it } from "vitest";
import { render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

import { EditorialFooter } from "@/components/landing/kretopia/EditorialFooter";

describe("EditorialFooter legal column", () => {
  it("points at the Terms of Service and the Privacy Policy, in place of Legal and Privacy", () => {
    render(
      <MemoryRouter>
        <EditorialFooter />
      </MemoryRouter>,
    );
    const company = screen.getByRole("navigation", { name: "Company" });
    const links = within(company).getAllByRole("link");
    expect(links.map((l) => [l.textContent, l.getAttribute("href")])).toEqual([
      ["About", "/about"],
      ["Contact", "/contact"],
      ["Terms of Service", "/terms"],
      ["Privacy Policy", "/privacy"],
      ["Community Guidelines", "/community-guidelines"],
    ]);
    expect(within(company).queryByRole("link", { name: "Company" })).not.toBeInTheDocument();
    expect(within(company).queryByRole("link", { name: "Privacy" })).not.toBeInTheDocument();
  });
});

describe("EditorialFooter balanced variant", () => {
  const linksOf = (variant?: "balanced") => {
    const { unmount } = render(
      <MemoryRouter>
        <EditorialFooter variant={variant} />
      </MemoryRouter>,
    );
    const columns = screen.getAllByRole("navigation").map((nav) => ({
      heading: nav.getAttribute("aria-label"),
      links: within(nav).getAllByRole("link").map((l) => [l.textContent, l.getAttribute("href")]),
    }));
    unmount();
    return columns;
  };

  it("holds the same links as the default footer, none added or dropped", () => {
    const all = (cols: ReturnType<typeof linksOf>) => cols.flatMap((c) => c.links.map((l) => `${l[0]}|${l[1]}`)).sort();
    expect(all(linksOf("balanced"))).toEqual(all(linksOf()));
  });

  it("evens the columns out to 4 / 4 / 4 / 5", () => {
    expect(linksOf("balanced").map((c) => c.links.length)).toEqual([4, 4, 4, 5]);
  });

  it("leaves the default footer as it was, since other pages share it", () => {
    expect(linksOf().map((c) => c.links.length)).toEqual([5, 3, 4, 5]);
  });

  it("Pricing still opens the real public pricing page", () => {
    const pricing = linksOf("balanced").flatMap((c) => c.links).find((l) => l[0] === "Pricing");
    expect(pricing?.[1]).toBe("/pricing");
  });
});


describe("EditorialFooter for a visitor", () => {
  it("keeps the site's column order and sends the product links to the public pages", () => {
    render(
      <MemoryRouter>
        <EditorialFooter />
      </MemoryRouter>,
    );
    expect(screen.getAllByRole("navigation").map((nav) => nav.getAttribute("aria-label"))).toEqual(["Product", "For", "Explore", "Company"]);
    const href = (name: string) => screen.getByRole("link", { name }).getAttribute("href");
    expect(href("Creative Passport")).toBe("/creative-passport");
    expect(href("Kreto")).toBe("/meet-kreto");
    expect(href("KrePay")).toBe("/meet-krepay");
    expect(href("Creatives")).toBe("/for-creatives");
    expect(href("Companies")).toBe("/for-companies");
  });

  it("offers Back to top just before the seam", () => {
    render(
      <MemoryRouter>
        <EditorialFooter />
      </MemoryRouter>,
    );
    expect(screen.getByRole("button", { name: "Back to top" })).toBeInTheDocument();
  });
});
