import { describe, expect, it } from "vitest";
import { isHidden, pickProducerMove, SESSION_SOON_MS, type ProducerSignals } from "@/lib/kretoProducer";

const NOW = Date.parse("2026-12-16T10:00:00Z");
const usable = { full_name: "Jane Doe", role: "Sound designer", bio: "Designs sound for film." };
const base: ProducerSignals = { cosign: null, enquiries: null, nextSession: null, passport: null, intents: null };
const withPassport = (over: Partial<NonNullable<ProducerSignals["passport"]>> = {}) => ({ profile: usable, creditCount: 2, cosignStates: [] as string[], ...over });

describe("pickProducerMove", () => {
  it("offers nothing when nothing is known, and when everything known is quiet", () => {
    expect(pickProducerMove(base, NOW)).toBeNull();
    expect(pickProducerMove({ ...base, cosign: { waiting: 0, openHref: null }, enquiries: 0, passport: withPassport({ cosignStates: ["pending"] }), intents: [] }, NOW)).toBeNull();
  });

  it("follows a fixed order: a person waiting beats a client, a client beats a session, a session beats the Passport", () => {
    const all: ProducerSignals = {
      cosign: { waiting: 1, openHref: "/credit-verify?token=abc" },
      enquiries: 2,
      nextSession: { startAt: new Date(NOW + 3_600_000).toISOString(), title: "Mix review" },
      passport: withPassport({ profile: { full_name: "Jane", role: "", bio: "" } }),
      intents: ["gigs"],
    };
    expect(pickProducerMove(all, NOW)?.kind).toBe("cosign_to_answer");
    expect(pickProducerMove({ ...all, cosign: null }, NOW)?.kind).toBe("enquiry_to_answer");
    expect(pickProducerMove({ ...all, cosign: null, enquiries: 0 }, NOW)?.kind).toBe("session_soon");
    expect(pickProducerMove({ ...all, cosign: null, enquiries: null, nextSession: null }, NOW)?.kind).toBe("passport_gap");
  });

  it("a Co-Sign that cannot be opened is not offered: every move leads to a place to review it", () => {
    expect(pickProducerMove({ ...base, cosign: { waiting: 2, openHref: null } }, NOW)).toBeNull();
    const m = pickProducerMove({ ...base, cosign: { waiting: 2, openHref: "/credit-verify?token=t" } }, NOW)!;
    expect(m.to).toBe("/credit-verify?token=t");
    expect(m.sentence).toMatch(/^2 collaborators asked you to confirm a credit/);
  });

  it("an enquiry can be drafted on request; a Co-Sign answer is the person's own and cannot", () => {
    const e = pickProducerMove({ ...base, enquiries: 1 }, NOW)!;
    expect(e.sentence).toBe("1 booking enquiry has not been answered yet.");
    expect(e.draftPrompt).toMatch(/Draft a reply/);
    expect(pickProducerMove({ ...base, cosign: { waiting: 1, openHref: "/x" } }, NOW)!.draftPrompt).toBeUndefined();
    expect(pickProducerMove({ ...base, enquiries: 3 }, NOW)!.sentence).toBe("3 booking enquiries have not been answered yet.");
  });

  it("a session only counts when it is ahead and within 48 hours", () => {
    const at = (ms: number) => ({ ...base, nextSession: { startAt: new Date(NOW + ms).toISOString(), title: "Mix review" } });
    expect(pickProducerMove(at(SESSION_SOON_MS), NOW)?.kind).toBe("session_soon");
    expect(pickProducerMove(at(SESSION_SOON_MS + 60_000), NOW)).toBeNull();
    expect(pickProducerMove(at(-60_000), NOW)).toBeNull();
    expect(pickProducerMove({ ...base, nextSession: { startAt: "not a date", title: "x" } }, NOW)).toBeNull();
  });

  it("Passport basics and first proof come before the person's goal; the goal comes before asking for a confirmation", () => {
    expect(pickProducerMove({ ...base, passport: withPassport({ profile: { full_name: "Jane", role: "Editor", bio: "" } }), intents: ["gigs"] }, NOW)).toMatchObject({ kind: "passport_gap", to: "/profile?edit=true", draftPrompt: "Help me write a short bio for my Passport." });
    expect(pickProducerMove({ ...base, passport: withPassport({ creditCount: 0 }), intents: ["gigs"] }, NOW)).toMatchObject({ kind: "passport_gap", to: "/profile?add=credit" });
    expect(pickProducerMove({ ...base, passport: withPassport(), intents: ["gigs"] }, NOW)).toMatchObject({ kind: "intent_step", to: "/scout" });
    expect(pickProducerMove({ ...base, passport: withPassport(), intents: [] }, NOW)).toMatchObject({ kind: "ask_cosign", to: "/credits?action=co_sign" });
  });

  it("a Passport with a pending or accepted confirmation and no goal has nothing to ask", () => {
    expect(pickProducerMove({ ...base, passport: withPassport({ cosignStates: ["pending"] }), intents: [] }, NOW)).toBeNull();
    expect(pickProducerMove({ ...base, passport: withPassport({ cosignStates: ["accepted"] }), intents: [] }, NOW)).toBeNull();
  });

  it("says nothing it cannot back: no verification, score, guarantee or amount", () => {
    const sentences: string[] = [];
    const sig: ProducerSignals[] = [
      { ...base, cosign: { waiting: 1, openHref: "/x" } }, { ...base, enquiries: 2 },
      { ...base, nextSession: { startAt: new Date(NOW + 3_600_000).toISOString(), title: "Mix review" } },
      { ...base, passport: withPassport({ creditCount: 0 }) }, { ...base, passport: withPassport({ profile: { full_name: "", role: "", bio: "" } }) },
      { ...base, passport: withPassport(), intents: ["hire"] }, { ...base, passport: withPassport() },
    ];
    for (const s of sig) { const m = pickProducerMove(s, NOW)!; sentences.push(`${m.sentence} ${m.cta}`); expect(m.to).toMatch(/^\//); }
    expect(sentences.join(" ")).not.toMatch(/verified|guarantee|score|\$|€|£|best match|you will get/i);
  });
});

describe("isHidden", () => {
  it("hides a kind until its time, and only that kind", () => {
    expect(isHidden({ passport_gap: NOW + 1000 }, "passport_gap", NOW)).toBe(true);
    expect(isHidden({ passport_gap: NOW - 1 }, "passport_gap", NOW)).toBe(false);
    expect(isHidden({ passport_gap: NOW + 1000 }, "intent_step", NOW)).toBe(false);
  });
});
