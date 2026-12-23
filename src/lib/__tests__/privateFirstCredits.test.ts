import { describe, expect, it } from "vitest";
import {
  addEvidence, audienceView, confirmCredit, createWork, evidenceStateOf, flagCredit, isShareLive, offerCredit, requestCoSign, revokeShare, saveNewVersion, shareVersion, tagsOf, toggleIntent, visibilityOf, withdrawConfirmation,
  type PrivateWork,
} from "../privateFirstCredits";

const NOW = new Date("2026-12-23T00:00:00Z");
const made = (): PrivateWork => { const r = createWork({ title: "Tide Lines", role: "Lead track producer", link: "https://x.example/tide" }, NOW); if (!r.ok) throw new Error("setup"); return r.work; };

describe("createWork", () => {
  it("refuses an empty title", () => {
    expect(createWork({ title: "   ", role: "x" }, NOW)).toEqual({ ok: false, error: "title_required" });
  });
  it("starts private, unpublished, unshared and claimed or evidence-backed, never confirmed", () => {
    const w = made();
    expect(visibilityOf(w, NOW)).toBe("private");
    expect(w.published).toBe(false);
    expect(w.share).toBeNull();
    expect(w.version).toBe(1);
    expect(evidenceStateOf(w)).toBe("evidence_backed");
    const bare = createWork({ title: "No link", role: "" }, NOW);
    expect(bare.ok && evidenceStateOf(bare.work)).toBe("claimed");
  });
});

describe("intents", () => {
  it("showcase only excludes the others, and another intent clears it", () => {
    expect(toggleIntent(["collaboration", "licensing"], "showcase_only")).toEqual(["showcase_only"]);
    expect(toggleIntent(["showcase_only"], "licensing")).toEqual(["licensing"]);
    expect(toggleIntent(["licensing"], "licensing")).toEqual([]);
  });
  it("tags list status then intents", () => {
    const w = { ...made(), status: "finished" as const, intents: ["collaboration" as const] };
    expect(tagsOf(w)).toEqual(["Finished", "Open to collaboration"]);
  });
});

describe("evidence and versions", () => {
  it("keeps several kinds of evidence and dates each", () => {
    const w = addEvidence(addEvidence(made(), "file", "session.wav", NOW), "note", "", NOW);
    expect(w.evidence.map((e) => e.kind)).toEqual(["link", "file", "note"]);
    expect(w.evidence[2].label).toBe("Dated note");
  });
  it("a new version keeps the share on the version it was made for", () => {
    const shared = shareVersion(made(), { email: "dana@example.com", purpose: "pitch", expiry: "7d" }, NOW);
    if (!shared.ok) throw new Error("setup");
    const next = saveNewVersion(shared.work, NOW);
    expect(next.version).toBe(2);
    expect(next.share?.version).toBe(1);
    expect(next.history.map((h) => h.text)).toContain("Version 2 saved");
  });
});

describe("sharing", () => {
  it("needs a valid email", () => {
    expect(shareVersion(made(), { email: "", purpose: "pitch", expiry: "7d" }, NOW)).toEqual({ ok: false, error: "email_required" });
    expect(shareVersion(made(), { email: "nope", purpose: "pitch", expiry: "7d" }, NOW)).toEqual({ ok: false, error: "email_invalid" });
  });
  it("expires and can be revoked", () => {
    const shared = shareVersion(made(), { email: "dana@example.com", purpose: "review", expiry: "24h" }, NOW);
    if (!shared.ok) throw new Error("setup");
    expect(isShareLive(shared.work.share, NOW)).toBe(true);
    expect(isShareLive(shared.work.share, new Date(NOW.getTime() + 25 * 3_600_000))).toBe(false);
    const revoked = revokeShare(shared.work, NOW);
    expect(revoked.ok && visibilityOf(revoked.work, NOW)).toBe("private");
    expect(revokeShare(made(), NOW)).toEqual({ ok: false, error: "not_shared" });
  });
  it("shows each audience only what it should", () => {
    const w = made();
    expect(audienceView(w, "me", NOW).visible).toBe(true);
    expect(audienceView(w, "public", NOW).visible).toBe(false);
    expect(audienceView(w, "named", NOW).visible).toBe(false);
  });
});

describe("credit offers and co-sign requests", () => {
  it("giving credit needs a name and is only an offer", () => {
    expect(offerCredit(made(), " ", "mix", NOW)).toEqual({ ok: false, error: "who_required" });
    const r = offerCredit(made(), "Sam", "", NOW);
    expect(r.ok && r.work.creditOffer).toEqual({ who: "Sam", role: "a role they confirm" });
    expect(r.ok && evidenceStateOf(r.work)).toBe("evidence_backed");
  });
  it("requesting a co-sign twice logs it once", () => {
    const once = requestCoSign(made(), NOW);
    expect(requestCoSign(once, NOW).history.length).toBe(once.history.length);
  });
});

describe("confirmations and disputes", () => {
  it("an organization confirmation outranks a co-sign, and a withdrawn one stops counting", () => {
    const co = confirmCredit(made(), "Jon", "studio", NOW);
    expect(evidenceStateOf(co)).toBe("co_signed");
    const org = confirmCredit(co, "Label", "organization", NOW);
    expect(evidenceStateOf(org)).toBe("organization_confirmed");
    const withdrawn = withdrawConfirmation(withdrawConfirmation(org, "Label", NOW), "Jon", NOW);
    expect(evidenceStateOf(withdrawn)).toBe("evidence_backed");
  });
  it("a flag keeps the credit and its state, and records the reason", () => {
    const w = flagCredit(confirmCredit(made(), "Jon", "studio", NOW), "Wrong role", NOW);
    expect(w.dispute?.reason).toBe("Wrong role");
    expect(evidenceStateOf(w)).toBe("co_signed");
  });
});
