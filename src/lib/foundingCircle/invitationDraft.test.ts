import { describe, expect, it } from "vitest";
import { firstName, renderInvitationDraft } from "./invitationDraft";
import { BANNED } from "@/content/foundingCircleBanned";

const base = { name: "Alice Wong", hours: 72, days: 30, acceptBy: "2026-12-12T09:00:00Z", link: "https://www.kretopia.com/founding-circle/invitation" };

describe("the personal invitation draft", () => {
  it("fills every placeholder for one person and leaves none behind", () => {
    const { subject, body } = renderInvitationDraft(base);
    expect(subject).toBe("Your reserved place in the Kretopia Founding Circle");
    expect(body).toContain("Hi Alice,");
    expect(body).toContain("within 72 hours (by 2026-12-12 09:00 UTC)");
    expect(body).toContain("30-day challenge");
    expect(body).toContain("https://www.kretopia.com/founding-circle/invitation");
    expect(body).not.toMatch(/[{}]/);
  });

  it("reads fine without a usable name or a deadline", () => {
    const { body } = renderInvitationDraft({ ...base, name: "New User", acceptBy: null });
    expect(body).toContain("Hi there,");
    expect(body).toContain("within 72 hours. Accepting");
    expect(firstName("A")).toBeNull();
    expect(firstName("  ")).toBeNull();
    expect(firstName(null)).toBeNull();
    expect(firstName("Mo Gray")).toBe("Mo");
  });

  it("says the four facts' substance, promises nothing and creates no pressure", () => {
    const { subject, body } = renderInvitationDraft(base);
    expect(body).toMatch(/free and optional/);
    expect(body).toMatch(/earned by contribution/i);
    expect(body).toMatch(/you do not need to do anything/);
    for (const { name, re } of BANNED) expect({ name, hit: re.exec(`${subject} ${body}`)?.[0] }).toEqual({ name, hit: undefined });
  });

  it("is one message for one person: no recipient list, no send", () => {
    expect(Object.keys(renderInvitationDraft(base)).sort()).toEqual(["body", "subject"]);
  });
});
