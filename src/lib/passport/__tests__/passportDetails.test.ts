import { describe, expect, it } from "vitest";
import { buildPassportDetails, formatRateFigure, passportDetailsIsEmpty, safePassportLink } from "../passportDetails";

describe("buildPassportDetails", () => {
  it("shows every Basics, Rates and Links field the owner filled in, in the editor's order", () => {
    const details = buildPassportDetails({
      username: "maya", role: "Director", sub_roles: ["colorist", "director", "sound_designer"], location: "Lyon, France",
      passport_profession: "filmmaker", hourly_rate: 75, project_rate: "2000", rate_currency: "EUR",
      website: "maya.example.com", instagram_url: "https://www.instagram.com/maya/", vimeo_url: "https://vimeo.com/maya",
    });
    expect(details.identity).toEqual([
      { label: "Handle", value: "@maya" },
      { label: "Main role", value: "Director" },
      { label: "Also", value: "Colorist · Sound Designer" },
      { label: "Based in", value: "Lyon, France" },
      { label: "Passport type", value: "Filmmaker / Director / Editor" },
    ]);
    expect(details.rates).toEqual([
      { label: "Hourly rate", figure: "€75", unit: "per hour" },
      { label: "Project rate", figure: "€2,000", unit: "per project" },
    ]);
    expect(details.currency).toBe("EUR");
    expect(details.links.map((l) => [l.label, l.href, l.display])).toEqual([
      ["Website", "https://maya.example.com/", "maya.example.com"],
      ["Instagram", "https://www.instagram.com/maya/", "instagram.com/maya"],
      ["Vimeo", "https://vimeo.com/maya", "vimeo.com/maya"],
    ]);
  });

  it("leaves blank fields out instead of inventing them", () => {
    const details = buildPassportDetails({ username: " ", hourly_rate: 0, project_rate: null, website: "" });
    expect(passportDetailsIsEmpty(details)).toBe(true);
    expect(details.currency).toBeNull();
  });
});

describe("safePassportLink", () => {
  it("refuses anything that is not a web address", () => {
    for (const bad of ["javascript:alert(1)", "data:text/html,x", "mailto:a@b.co", "not a link", "localhost", ""]) {
      expect(safePassportLink(bad)).toBeNull();
    }
  });
});

describe("formatRateFigure", () => {
  it("writes a rate as a currency figure and ignores zero or unreadable amounts", () => {
    expect(formatRateFigure(1500, "USD")).toBe("$1,500");
    expect(formatRateFigure("75", "GBP")).toBe("£75");
    expect(formatRateFigure(0, "USD")).toBeNull();
    expect(formatRateFigure("abc", "USD")).toBeNull();
  });
});
