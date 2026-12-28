// The project invitation as send-transactional-email renders it, with stand-ins for the react-email components (vitest.config.ts aliases).
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

const load = async () => (await import("../../../../supabase/functions/_shared/transactional-email-templates/project-invitation.tsx")).template;
const data = { inviterName: "Ana Lima", projectTitle: "Night Shoot", projectUrl: "https://auth.example/magic?token=abc", signsIn: true };

describe("project invitation email", () => {
  it("says who invites, to what, and carries the link", async () => {
    const t = await load();
    const html = renderToStaticMarkup(<t.component {...data} />);
    expect(t.subject(data)).toBe('Ana Lima invited you to "Night Shoot" on Kretopia');
    expect(html).toContain("Ana Lima invited you to a workspace");
    expect(html).toContain('href="https://auth.example/magic?token=abc"');
    expect(html).toContain("This link signs you in for 24 hours.");
    expect(html).not.toContain("The project<");
  });

  it("does not promise a sign-in when the link is not one", async () => {
    const t = await load();
    expect(renderToStaticMarkup(<t.component {...data} signsIn={false} />)).not.toContain("signs you in for 24 hours");
  });

  it("shows the brief, and text typed by a member never becomes markup", async () => {
    const t = await load();
    const html = renderToStaticMarkup(<t.component {...data} projectTitle={'<img src=x onerror=alert(1)>'} brief={{ summary: "A short film at sea", reason: "<b>You</b> know boats" }} />);
    expect(html).toContain("A short film at sea");
    expect(html).toContain("&lt;b&gt;You&lt;/b&gt; know boats");
    expect(html).not.toContain("<img src=x");
  });

  it("is registered under the name send-project-invitation sends", async () => {
    const { readFileSync } = await import("node:fs");
    expect(readFileSync("supabase/functions/_shared/transactional-email-templates/registry.ts", "utf8")).toMatch(/'project-invitation': projectInvitation/);
    expect(readFileSync("supabase/functions/send-project-invitation/index.ts", "utf8")).toContain('templateName: "project-invitation"');
  });
});
