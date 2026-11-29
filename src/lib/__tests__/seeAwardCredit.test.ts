import { describe, expect, it } from "vitest";
import { cleanAwardCategory, readAwardParam, seeAwardCreditDraft, seeAwardCreditHref } from "../seeAwardCredit";

describe("SEE award credit draft", () => {
  it("prefills title, category, role, year-bearing date and issuer; nothing is marked verified", () => {
    const d = seeAwardCreditDraft("Best Venue");
    expect(d).toMatchObject({ project_name: "SEE Events Bali Awards 2026 — Best Venue", role: "Winner", project_type: "awards_show", client_brand: "SEE Events Bali", start_date: "2026-12-02" });
    expect(Object.keys(d).some((k) => /verif|cosign|co_sign/i.test(k))).toBe(false);
  });
  it("tolerates a missing category and cleans what comes from the URL", () => {
    expect(seeAwardCreditDraft("").project_name).toBe("SEE Events Bali Awards 2026");
    expect(cleanAwardCategory("  Best\n\tVenue \u0000 ")).toBe("Best Venue");
    expect(cleanAwardCategory("x".repeat(200))).toHaveLength(80);
  });
  it("round-trips through the existing Add credit entry, and an ordinary Add credit has no award", () => {
    const href = seeAwardCreditHref("Best \"Collab\" & Co");
    expect(href.startsWith("/profile?add=credit&award=")).toBe(true);
    const params = new URL(href, "https://x.test").searchParams;
    expect(readAwardParam(params)).toBe('Best "Collab" & Co');
    expect(readAwardParam(new URLSearchParams("add=credit"))).toBeNull();
  });
});
