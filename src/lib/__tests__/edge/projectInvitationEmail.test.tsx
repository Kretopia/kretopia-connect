// The project invitation as send-transactional-email renders it, with stand-ins for the react-email components (vitest.config.ts aliases),
// and the rules for what it may quote from a member's text.
import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { WORKSPACE_CONFIGS } from "@/lib/workspaceConfigs";
import { INVITE_BRIEF_MAX, inviteBrief, inviteDeadline, inviteRole, plainLine, PROJECT_TYPE_LABELS } from "../../../../supabase/functions/_shared/projectBrief";

const load = async () => (await import("../../../../supabase/functions/_shared/transactional-email-templates/project-invitation.tsx")).template;
const data = {
  inviterName: "Ana Lima", projectTitle: "Night Shoot", role: "creative" as const, brief: "A short film at sea", teamCount: 3,
  studioUrl: "https://auth.example/magic?token=abc", signsIn: true, fallbackUrl: "https://www.kretopia.com/accept-invite/p1",
};
const render = async (over: Record<string, unknown> = {}) => { const t = await load(); return renderToStaticMarkup(<t.component {...data} {...over} />); };

describe("project invitation email", () => {
  it("says who invites, to what and as what, with both links", async () => {
    const html = await render();
    expect((await load()).subject(data)).toBe("Ana Lima invited you to Night Shoot");
    for (const text of ["Ana Lima", "invited you as a creative", "A short film at sea", "3 people inside", 'href="https://auth.example/magic?token=abc"', 'href="https://www.kretopia.com/accept-invite/p1"']) expect(html).toContain(text);
    expect(html).not.toContain("Why working together");
  });

  it("speaks to a client as a client, without promising a credit", async () => {
    const html = await render({ role: "client" });
    expect((await load()).subject({ ...data, role: "client" })).toBe("Ana Lima opened a Studio for you: Night Shoot");
    expect(html).toContain("invited you as the client");
    expect(html).not.toContain("Keep the credit");
  });

  it("promises a sign-in only when the link signs the person in", async () => {
    expect(await render()).toContain("No password needed");
    const html = await render({ signsIn: false });
    expect(html).not.toContain("No password needed");
    expect(html).not.toContain("Button expired?");
  });

  it("shows the reason of a written request; text typed by a member never becomes markup", async () => {
    const html = await render({ projectTitle: "<img src=x onerror=alert(1)>", reason: "<b>You</b> know boats" });
    expect(html).toContain("Why working together");
    expect(html).toContain("&lt;b&gt;You&lt;/b&gt; know boats");
    expect(html).not.toContain("<img src=x");
  });

  it("is registered under the name send-project-invitation sends", () => {
    expect(readFileSync("supabase/functions/_shared/transactional-email-templates/registry.ts", "utf8")).toMatch(/'project-invitation': projectInvitation/);
    expect(readFileSync("supabase/functions/send-project-invitation/index.ts", "utf8")).toContain('templateName: "project-invitation"');
  });
});

describe("what the invitation may quote", () => {
  it.each(["https://evil.example/login", "www.evil.example", "evil.com", "evil.fr/login", "evil.co.uk", "evil.studio", "boss@evil.example"])("never %s", (link) => {
    expect(plainLine(`Meet us ${link} tonight`, 200)).toBe("Meet us tonight");
  });

  it("leaves ordinary text alone", () => {
    for (const text of ["Shoot at 7 p.m. in St. Barts, no. 12", "Q&A shoot", "Vol. 2: Harbour, e.g. the docks..."]) expect(plainLine(text, 200)).toBe(text);
  });

  it("leaves out sentences that state an amount, and markdown signs", () => {
    expect(inviteBrief("**A live film** in Bali, after dark. The fee is 500 USD. We need an editor.")).toBe("A live film in Bali, after dark. We need an editor.");
  });

  it("stays short, and shows nothing when there is no real brief", () => {
    expect(inviteBrief("word ".repeat(400))!.length).toBeLessThanOrEqual(INVITE_BRIEF_MAX);
    expect(inviteBrief("word ".repeat(100), null, 600)!.length).toBe(499);
    for (const empty of [null, "", "short", "Project created from opportunity: Video editor"]) expect(inviteBrief(empty)).toBeNull();
    expect(inviteBrief("The Harbour Documentary", "the harbour documentary")).toBeNull();
  });

  it("shows only a deadline still ahead, and the role that was picked", () => {
    const now = Date.parse("2026-12-28T12:00:00Z");
    expect(inviteDeadline("2027-03-29", now)).toBe("29 Mar 2027");
    for (const none of ["2026-12-01", "soon", null]) expect(inviteDeadline(none, now)).toBeNull();
    expect([inviteRole({ role: "member", agent_role: "creative" }), inviteRole({ role: "client" }), inviteRole({ role: "member" })]).toEqual(["creative", "client", "collaborator"]);
  });

  it("names project types as the app does", () => {
    const app = Object.fromEntries(Object.values(WORKSPACE_CONFIGS).filter((c) => c.id !== "general").map((c) => [c.id, c.label.toLowerCase()]));
    expect(Object.fromEntries(Object.entries(PROJECT_TYPE_LABELS).map(([id, label]) => [id, label.toLowerCase()]))).toEqual(app);
  });
});
