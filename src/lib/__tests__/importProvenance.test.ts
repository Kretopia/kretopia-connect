import { describe, expect, it } from "vitest";
import {
  PROVENANCE_LEGEND, creditNote, hostOf, provenanceFromImport, provenanceNote, withoutProvenance,
} from "@/lib/importProvenance";

describe("provenance wording", () => {
  it("names the site a value came from and asks the person to check it", () => {
    expect(provenanceNote({ origin: "public", sourceUrl: "https://www.janedoe.com/about", confidence: "high" })).toBe("From janedoe.com. Check it.");
    expect(provenanceNote({ origin: "public", sourceUrl: "https://janedoe.com", confidence: "low" })).toMatch(/unsure/);
    expect(provenanceNote({ origin: "suggested" })).toMatch(/Suggested by Kreto/);
    expect(provenanceNote({ origin: "public" })).toBe("From the page you gave us. Check it.");
  });

  it("never says verified, and the legend says nothing is", () => {
    const all = [
      provenanceNote({ origin: "public", sourceUrl: "https://a.co", confidence: "high" }),
      provenanceNote({ origin: "suggested" }),
      creditNote({ project_name: "X", source_url: "https://a.co/x" }),
    ].join(" ");
    expect(all).not.toMatch(/verified|confirmed by|certified/i);
    expect(PROVENANCE_LEGEND).toMatch(/Nothing here is verified/);
  });

  it("a credit note says to keep it only if the work is theirs", () => {
    expect(creditNote({ project_name: "Night Market", source_url: "https://vimeo.com/x" })).toBe("From vimeo.com. Keep it only if you did this work.");
    expect(creditNote({ project_name: "Night Market" })).toMatch(/Keep it only if you did this work/);
  });
});

describe("provenance map", () => {
  it("records the fields a link filled with the page's confidence", () => {
    const m = provenanceFromImport(["role", "bio"], { role: { confidence: "high" }, bio: { confidence: "medium" } }, "https://janedoe.com/");
    expect(m.role).toEqual({ origin: "public", sourceUrl: "https://janedoe.com/", confidence: "high" });
    expect(m.bio?.confidence).toBe("medium");
    expect(m.location).toBeUndefined();
  });
  it("a value the person edited or removed is theirs again", () => {
    const m = provenanceFromImport(["role"], undefined, "https://janedoe.com/");
    expect(withoutProvenance(m, "role")).toEqual({});
    expect(withoutProvenance(m, "bio")).toBe(m); // nothing to drop: same object, no re-render
    expect(m.role).toBeDefined(); // the original is not mutated
  });
  it("hostOf tolerates junk", () => {
    expect(hostOf("not a url")).toBeNull();
    expect(hostOf(undefined)).toBeNull();
  });
});
