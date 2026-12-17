import { describe, expect, it } from "vitest";
import {
  analyzeListing, buildPassport, fieldOf, matchListing, matchSentence, mentions, normalizeSkill,
} from "../../../supabase/functions/_shared/scoutMatch";

/** The profile from the report: a technical founder whose Passport lists engineering skills, shown "UX Designer" and "Creator". */
const ENGINEER = buildPassport({
  role: "Founder",
  sub_roles: [],
  skills: ["Software Engineering", "Product Development", "Technical Leadership", "TypeScript", "React", "Node.js"],
  interests: ["Photography", "Music"],
  experience_roles: ["CTO"],
  experience_years: 8,
});
const CTX = { ageDays: 1, locationBonus: 6 };

describe("normalising skills", () => {
  it("brings different spellings of one skill together, and drops what is not a skill", () => {
    expect(normalizeSkill("ReactJS")).toBe("react");
    expect(normalizeSkill(" Adobe After Effects ")).toBe("after effects");
    expect(normalizeSkill("UI/UX")).toBe("ux design");
    expect(normalizeSkill("Communication")).toBe("");
    expect(normalizeSkill("")).toBe("");
  });

  it("finds whole skills only", () => {
    expect(mentions("we use java and kotlin", "java")).toBe(true);
    expect(mentions("we use javascript", "java")).toBe(false);
    expect(mentions("go to market plan", "go")).toBe(false);
    expect(mentions("golang services", "go")).toBe(true);
    expect(mentions("c++ and c# required", "c++")).toBe(true);
  });

  it("reads the field of a title, the specific craft before the general word", () => {
    expect(fieldOf("Senior Software Engineer")?.id).toBe("engineering");
    expect(fieldOf("Sound Engineer")?.id).toBe("audio-music");
    expect(fieldOf("Product Designer")?.id).toBe("product-ux");
    expect(fieldOf("Video Editor")?.id).toBe("video-motion");
    expect(fieldOf("Content Creator")?.id).toBe("social-community");
    expect(fieldOf("Barista")).toBeNull();
  });
});

describe("the Passport", () => {
  it("holds a field on real evidence: a role, a credit, or two skills, never one stray skill or an interest", () => {
    expect(ENGINEER.primary).toBe("engineering");
    expect(ENGINEER.fields.map((f) => f.id)).not.toContain("photo");
    expect(ENGINEER.interestFields.has("photo")).toBe(true);
    const oneSkill = buildPassport({ role: "Founder", skills: ["Photoshop"] });
    expect(oneSkill.fields).toHaveLength(0);
  });

  it("does not read 'engineering' as sound engineering or 'product' as production", () => {
    const ids = ENGINEER.fields.map((f) => f.id);
    expect(ids).not.toContain("audio-music");
    expect(ids).not.toContain("events-production");
    expect(ids).not.toContain("video-motion");
  });

  it("says when there is nothing to match on", () => {
    expect(buildPassport({ role: "Creator", skills: [], interests: ["Design"] }).empty).toBe(true);
    expect(buildPassport({ role: "Florist" }).empty).toBe(false);
  });
});

describe("the reported case: an engineer is not recommended design and creator roles", () => {
  it.each(["UX Designer", "Senior Product Designer", "Content Creator", "Photographer", "Musician for wedding band", "Graphic Designer"])("leaves out %s", (title) => {
    const m = matchListing(ENGINEER, { title, description: "Join our team. Figma, user research and a strong portfolio required.", tags: ["design"] }, CTX);
    expect(m.include).toBe(false);
  });

  it("recommends engineering work, and explains it with the person's own skills", () => {
    const m = matchListing(ENGINEER, {
      title: "Senior Full-Stack Engineer",
      description: "Requirements: 5+ years of experience. You have strong experience with TypeScript, React and PostgreSQL. Nice to have: Kubernetes.",
      tags: ["node.js"],
    }, CTX);
    expect(m.include).toBe(true);
    expect(m.relation).toBe("direct");
    expect(m.score).toBeGreaterThanOrEqual(75);
    expect(m.matchedSkills).toEqual(expect.arrayContaining(["TypeScript", "React", "Node.js"]));
    expect(m.satisfied).toEqual(expect.arrayContaining(["TypeScript", "React", "5+ years of experience"]));
    expect(m.missing).toEqual(["PostgreSQL"]);
    expect(matchSentence(m)).toMatch(/In your field, Engineering/);
    expect(matchSentence(m)).toMatch(/Not on your Passport: PostgreSQL/);
  });

  it("an interest is never a reason to recommend a job", () => {
    const m = matchListing(ENGINEER, { title: "Photographer", description: "Shoot products for our shop." }, CTX);
    expect(m.include).toBe(false);
    expect(m.excludedBecause).toBe("interest_only");
  });

  it("skills alone hold a field less firmly than a role or a credit", () => {
    const bySkills = buildPassport({ role: "Founder", skills: ["TypeScript", "React"] });
    const byRole = buildPassport({ role: "Software Engineer", skills: ["TypeScript", "React"] });
    const listing = { title: "Frontend Engineer", description: "You have experience with React and TypeScript." };
    expect(matchListing(bySkills, listing, CTX).include).toBe(true);
    expect(matchListing(bySkills, listing, CTX).score).toBeLessThan(matchListing(byRole, listing, CTX).score);
  });
});

describe("requirements", () => {
  it("separates what a listing requires from what it would like", () => {
    const l = analyzeListing({ title: "Motion Designer", description: "Must have After Effects. 3+ years required. Bonus: Cinema 4D." });
    expect(l.required).toContain("after effects");
    expect(l.listed).toContain("cinema 4d");
    expect(l.required).not.toContain("cinema 4d");
    expect(l.minYears).toBe(3);
  });

  it("each missing requirement lowers the score, and missing most of them leaves a same-field job out", () => {
    const dev = buildPassport({ role: "Software Engineer", skills: ["React", "TypeScript"] });
    const all = matchListing(dev, { title: "Frontend Engineer", description: "You have experience with React and TypeScript." }, CTX);
    const some = matchListing(dev, { title: "Frontend Engineer", description: "You have experience with React, Vue and Angular." }, CTX);
    const none = matchListing(dev, { title: "Backend Engineer", description: "Must have Rust, Kubernetes and Terraform." }, CTX);
    expect(all.score).toBeGreaterThan(some.score);
    expect(some.missing).toEqual(expect.arrayContaining(["Vue", "Angular"]));
    expect(none.score).toBeLessThan(60);
    expect(none.missing).toHaveLength(3);
  });

  it("a Passport with no skills is 'not checked', never 'qualified'", () => {
    const photographer = buildPassport({ role: "Photographer" });
    const m = matchListing(photographer, { title: "Photographer", description: "Must have Lightroom and Capture One." }, CTX);
    expect(m.include).toBe(true);
    expect(m.satisfied).toHaveLength(0);
    expect(m.missing).toHaveLength(0);
    expect(m.unverified.join(" ")).toMatch(/your Passport lists no skills yet/);
    expect(m.confidence).not.toBe("high");
  });

  it("checks years of experience against dated credits, and says when it cannot", () => {
    const junior = buildPassport({ role: "Software Engineer", skills: ["React"], experience_years: 1 });
    const unknown = buildPassport({ role: "Software Engineer", skills: ["React"] });
    const listing = { title: "React Developer", description: "Requirements: 6+ years of experience with React." };
    expect(matchListing(junior, listing, CTX).missing.join(" ")).toMatch(/6\+ years of experience \(your credits span 1\)/);
    expect(matchListing(unknown, listing, CTX).unverified.join(" ")).toMatch(/no dated credits/);
  });
});

describe("weak evidence stays weak", () => {
  it("a neighbouring field needs matching skills to be shown, and never reads as a strong match", () => {
    const designer = buildPassport({ role: "Graphic Designer", skills: ["Photoshop", "Illustrator", "Branding"] });
    const bare = matchListing(designer, { title: "UX Designer", description: "Join us." }, CTX);
    const backed = matchListing(designer, { title: "UX Designer", description: "You have experience with Photoshop, Illustrator and branding." }, CTX);
    expect(bare.score).toBeLessThan(60);
    expect(backed.relation).toBe("adjacent");
    expect(backed.score).toBeGreaterThanOrEqual(60);
    expect(backed.verdict).not.toBe("strong");
  });

  it("a role asked for in Scout's preferences is shown and said to be outside the Passport", () => {
    const m = matchListing(ENGINEER, { title: "Podcast Producer", description: "" }, { ...CTX, wantedRoles: ["Podcast Producer"] });
    expect(m.include).toBe(true);
    expect(m.why[0]).toMatch(/A role you asked Scout for/);
    expect(m.unverified.join(" ")).toMatch(/Your Passport does not show/);
  });

  it("saves and applications nudge the order inside a field; they never add a field", () => {
    const listing = { title: "Full-Stack Engineer", description: "" };
    const plain = matchListing(ENGINEER, listing, CTX);
    const liked = matchListing(ENGINEER, listing, { ...CTX, feedback: { engineering: { saved: 2 } } });
    expect(liked.score).toBeGreaterThan(plain.score);
    const clicks = matchListing(ENGINEER, { title: "UX Designer", description: "" }, { ...CTX, feedback: { "product-ux": { saved: 9, applied: 9 } } });
    expect(clicks.include).toBe(false);
  });

  it("the parts of the score add up to the score", () => {
    const m = matchListing(ENGINEER, { title: "Senior Full-Stack Engineer", description: "You have experience with React." }, CTX);
    const sum = Object.values(m.breakdown).reduce((a, b) => a + b, 0);
    expect(m.score).toBe(Math.min(97, sum));
  });
});
