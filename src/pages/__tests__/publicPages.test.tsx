import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { HelmetProvider } from "react-helmet-async";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { ROUTES, resolveLegacyPath } from "@/lib/routes";
import ForCreatives from "../ForCreatives";
import ForCompanies from "../ForCompanies";
import MeetKreto from "../MeetKreto";
import KrePay from "../KrePay";
import CreativePassport from "../CreativePassport";
import About from "../About";
import Contact from "../Contact";
import Pricing from "../Pricing";

/**
 * The public pages open without a session: they are rendered here with no AuthProvider and no signed-in user, and every internal link on
 * them must go to a page the app has. /krepay is the signed-in KrePay tool, so the public KrePay page lives at /meet-krepay.
 */
const APP = readFileSync(resolve(__dirname, "../../App.tsx"), "utf8");
const declared = [...APP.matchAll(/<Route path="([^"]+)"/g)].map((m) => m[1]);
const routeValues = new Set<string>(Object.values(ROUTES));

const exists = (href: string) => {
  const [pathAndSearch] = href.split("#");
  const [pathname, search = ""] = pathAndSearch.split("?");
  if (!pathname) return true; // a link to a section of the same page
  if (routeValues.has(pathname) || declared.includes(pathname)) return true;
  if (resolveLegacyPath(pathname, search ? `?${search}` : "", "")) return true;
  return declared.some((pattern) => pattern.includes(":") && new RegExp(`^${pattern.replace(/:[^/]+/g, "[^/]+")}$`).test(pathname));
};

const PAGES = [
  ["/for-creatives", ForCreatives],
  ["/for-companies", ForCompanies],
  ["/meet-kreto", MeetKreto],
  ["/meet-krepay", KrePay],
  ["/creative-passport", CreativePassport],
  ["/about", About],
  ["/contact", Contact],
  ["/pricing", Pricing],
] as const;

describe.each(PAGES)("public page %s", (path, Page) => {
  const view = () => render(
    <HelmetProvider>
      <MemoryRouter initialEntries={[path]}>
        <Page />
      </MemoryRouter>
    </HelmetProvider>,
  );

  it("renders for a visitor, with one title and no header or footer of its own", () => {
    const { container } = view();
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(container.querySelector("footer:not([data-card-part])")).toBeNull();
    expect(container.querySelector("nav[aria-label='Main navigation']")).toBeNull();
  });

  it("only links to pages and routes the app has", () => {
    const { container } = view();
    const internal = [...container.querySelectorAll("a[href]")]
      .map((a) => a.getAttribute("href") ?? "")
      .filter((href) => href.startsWith("/") || href.startsWith("#"));
    const missing = internal.filter((href) => !exists(href));
    expect(missing).toEqual([]);
  });
});

describe("For Creatives, first step", () => {
  it("draws the public Passport as a visitor sees it, on invented data and with no link into the app", () => {
    const { container } = render(
      <HelmetProvider>
        <MemoryRouter initialEntries={["/for-creatives"]}>
          <ForCreatives />
        </MemoryRouter>
      </HelmetProvider>,
    );
    const passport = within(screen.getByRole("article", { name: "Public Creative Passport, sample" }));
    expect(passport.getByText("Proof of work")).toBeInTheDocument();
    expect(passport.getByText("Strongest credits")).toBeInTheDocument();
    expect(passport.getByText(/Sample data/)).toBeInTheDocument();
    // A visitor's view: no owner prompts, and no link inside the sample.
    expect(passport.queryByText(/Request a Co-Sign|Still open/)).toBeNull();
    expect(passport.queryByRole("link")).toBeNull();
    expect(container.querySelectorAll("article[aria-label^='Public Creative Passport']")).toHaveLength(1);
  });
});

describe("For Creatives, last step", () => {
  it("stacks three sample Kreto cards and brings the other ones forward on request", () => {
    render(
      <HelmetProvider>
        <MemoryRouter initialEntries={["/for-creatives"]}>
          <ForCreatives />
        </MemoryRouter>
      </HelmetProvider>,
    );
    const next = screen.getByRole("region", { name: "Your next move, sample" });
    expect(within(next).getByRole("heading", { name: "Your next move" })).toBeInTheDocument();
    // The cards behind are out of reach until one is brought forward.
    expect(screen.queryByRole("region", { name: "Moving forward, sample" })).toBeNull();
    const tabs = within(screen.getByRole("group", { name: "Show a card" }));
    expect(tabs.getByRole("button", { name: "Your next move" })).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(tabs.getByRole("button", { name: "Moving forward" }));
    expect(within(screen.getByRole("region", { name: "Moving forward, sample" })).getByText("credits awaiting co-sign")).toBeInTheDocument();
    fireEvent.click(tabs.getByRole("button", { name: "Ask Kreto" }));
    const chat = within(screen.getByRole("region", { name: "Kreto chat, sample" }));
    expect(chat.getByRole("heading", { name: "What should we work on?" })).toBeInTheDocument();
    expect(chat.getByRole("link", { name: "See everything Kreto can do" })).toHaveAttribute("href", "/meet-kreto");
    expect(screen.getByText(/Sample data\. In Kretopia these cards/)).toBeInTheDocument();
  });
});

describe("public and signed-in routes", () => {
  it("registers every public page outside ProtectedRoute", () => {
    for (const [path] of PAGES) {
      const line = APP.split("\n").find((l) => l.includes(`<Route path="${path}"`));
      expect(line, path).toBeTruthy();
      expect(line, path).not.toContain("ProtectedRoute");
    }
  });

  it("keeps /krepay as the signed-in tool", () => {
    const line = APP.split("\n").find((l) => l.includes("<Route path={ROUTES.krepay}"));
    expect(ROUTES.krepay).toBe("/krepay");
    expect(line).toContain("ProtectedRoute");
    expect(APP).not.toContain('<Route path="/krepay"');
  });

  it("points the public KrePay page's own call to action at the signed-in tool", () => {
    render(
      <HelmetProvider>
        <MemoryRouter initialEntries={["/meet-krepay"]}>
          <KrePay />
        </MemoryRouter>
      </HelmetProvider>,
    );
    const links = screen.getAllByRole("link", { name: /Open KrePay/ });
    expect(links.length).toBeGreaterThan(0);
    for (const link of links) expect(link).toHaveAttribute("href", ROUTES.krepay);
    expect(within(document.body).queryByText(/Voix Confirm/)).toBeNull();
  });
});
