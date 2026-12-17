import { describe, expect, it, vi } from "vitest";

vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));

import { passportFactsFrom, passportFieldIds, personalizeGigs } from "@/lib/scoutPersonalization";
import { freshnessOf, isPastFreshness, listingState } from "../../../supabase/functions/_shared/scoutFreshness";
import { groupGigsByCraft } from "@/lib/scoutGigGroups";

const NOW = new Date("2026-12-17T12:00:00Z");
const daysAgo = (n: number) => new Date(NOW.getTime() - n * 86_400_000).toISOString();

const gig = (over: Record<string, unknown> = {}) => ({
  id: "g1", source: "gigboard", source_name: "Remote OK", source_url: "https://remoteok.com/remote-jobs/x-1", apply_url: null,
  title: "Senior Full-Stack Engineer", company: "Acme", location: "Worldwide", remote: true,
  description: "You have experience with TypeScript and React.", compensation: null, fit_score: 70, fit_reason: "old reason",
  scouted_at: daysAgo(2), posted_at: daysAgo(2), skills: ["react"], ...over,
});

/** A technical founder: professional skills in engineering, photography only as an interest. */
const FACTS = passportFactsFrom(
  { role: "Founder", sub_roles: [], professional_skills: [{ skill: "TypeScript" }, { skill: "React" }, "Software Engineering"], passion_skills: ["Photography"], location: "Paris, France", bio: "" },
  [{ role: "CTO", year: 2019 }],
  null,
  NOW,
);

describe("the For You list follows today's Passport", () => {
  it("reads professional skills as skills and passion skills as interests", () => {
    expect(FACTS.profile.skills).toEqual(["TypeScript", "React", "Software Engineering"]);
    expect(FACTS.profile.interests).toEqual(["Photography"]);
    expect(FACTS.profile.experience_years).toBe(7);
    expect(passportFieldIds(FACTS)).toEqual(["engineering"]);
  });

  it("leaves out stored gigs that are not the person's work, whatever score the scan gave them", () => {
    const rows = [
      gig({ id: "ux", title: "UX Designer", description: "Figma and user research.", fit_score: 95, skills: ["design"] }),
      gig({ id: "creator", title: "Content Creator", description: "Make TikToks.", fit_score: 90, skills: [] }),
      gig({ id: "photo", title: "Photographer", description: "Shoot our products.", fit_score: 88, skills: [] }),
      gig({ id: "eng" }),
    ];
    const out = personalizeGigs(rows, FACTS, { now: NOW });
    expect(out.map((g) => g.id)).toEqual(["eng"]);
    expect(out[0].match?.matchedSkills).toEqual(expect.arrayContaining(["TypeScript", "React"]));
    expect(out[0].fit_reason).toMatch(/In your field, Engineering/);
  });

  it("shows the list as stored when the Passport could not be read: an error is not a verdict", () => {
    const rows = [gig({ id: "ux", title: "UX Designer" })];
    expect(personalizeGigs(rows, null, { now: NOW })).toBe(rows);
  });

  it("opens on the person's own field, not on the creative families", () => {
    const groups = groupGigsByCraft([
      { title: "Graphic Designer", fit_score: 90 },
      { title: "Backend Engineer", fit_score: 70 },
    ], ["engineering"]);
    expect(groups[0].id).toBe("engineering");
  });
});

describe("freshness", () => {
  it("counts from the board's date when there is one, and says which date it used", () => {
    expect(freshnessOf({ posted_at: daysAgo(3), scouted_at: daysAgo(1) }, NOW)).toMatchObject({ tier: "week", basis: "posted", days: 3 });
    expect(freshnessOf({ posted_at: null, scouted_at: daysAgo(10) }, NOW)).toMatchObject({ tier: "fortnight", basis: "found" });
    expect(freshnessOf({ posted_at: daysAgo(40), scouted_at: daysAgo(1) }, NOW).tier).toBe("old");
  });

  it("drops a closed posting at once, and one past 30 days unless it was seen open recently", () => {
    expect(isPastFreshness({ scouted_at: daysAgo(1), raw: { closed_at: daysAgo(0) } }, NOW)).toBe(true);
    expect(isPastFreshness({ posted_at: daysAgo(45), scouted_at: daysAgo(40) }, NOW)).toBe(true);
    expect(isPastFreshness({ posted_at: daysAgo(45), scouted_at: daysAgo(40), raw: { verified_at: daysAgo(3) } }, NOW)).toBe(false);
    expect(isPastFreshness({ posted_at: daysAgo(12), scouted_at: daysAgo(12) }, NOW)).toBe(false);
    const rows = [gig({ id: "closed", raw: { closed_at: daysAgo(1) } }), gig({ id: "open" })];
    expect(personalizeGigs(rows, FACTS, { now: NOW }).map((g) => g.id)).toEqual(["open"]);
  });

  it("reads a posting's page: gone or closed is closed, unreachable is unknown, never 'open'", () => {
    const base = { scoutedAt: daysAgo(5), now: NOW };
    expect(listingState({ ...base, status: 404 })).toBe("closed");
    expect(listingState({ ...base, status: 200, text: "Sorry, this job is no longer available." })).toBe("closed");
    expect(listingState({ ...base, status: 200, text: "We are hiring a designer. Apply now." })).toBe("open");
    expect(listingState({ ...base, status: null })).toBe("unknown");
    expect(listingState({ ...base, status: 403 })).toBe("unknown");
    expect(listingState({ status: null, scoutedAt: daysAgo(45), now: NOW })).toBe("stale");
  });
});

describe("the gigs named outside Scout (Today, the Radar, Kreto's start screen)", () => {
  it("score with the same engine as the For You list, so an engineer is never offered a design gig there", () => {
    const facts = passportFactsFrom(
      { role: "Founder", sub_roles: [], professional_skills: ["Software Engineering", "TypeScript", "React"], passion_skills: ["Photography"], location: "Paris", bio: "" },
      [{ role: "CTO", year: 2019 }],
      null,
    );
    const at = new Date("2026-12-17T00:00:00Z");
    const row = (id: string, title: string, description: string, fit_score: number) => ({
      id, source: "gigboard", source_name: "Remote OK", source_url: `https://remoteok.com/${id}`, apply_url: null, title, company: "Studio", location: "Worldwide",
      remote: true, description, compensation: null, fit_score, fit_reason: null, scouted_at: "2026-12-16T00:00:00Z", posted_at: "2026-12-15T00:00:00Z",
    });
    // Stored order (what those surfaces used to trust) puts the design gig first.
    const stored = [row("a", "UX Designer", "Figma and user research required.", 95), row("b", "Frontend Engineer", "You have experience with React and TypeScript.", 70)];
    const shown = personalizeGigs(stored, facts, { now: at });
    expect(shown.map((g) => g.title)).toEqual(["Frontend Engineer"]);
  });
});
