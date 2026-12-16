// The two emails prepared for existing accounts (Step 8). They are PREPARED, NOT SENT: this test holds the line on what they say and on there being
// no way to send them yet. Rendered with the react-email stand-ins (vitest.config.ts), enough to read the text and the links.
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { BANNED } from "../../../content/foundingCircleBanned";
import { CLIENT_TEMPLATES } from "../../../../supabase/functions/_shared/transactionalEmailPolicy";

const NAMES = ["fc-update-passport", "fc-request-cosign"] as const;
const load = async (name: (typeof NAMES)[number]) => (await import(`../../../../supabase/functions/_shared/transactional-email-templates/${name}.tsx`)).template;
const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/&#x27;|&#39;/g, "'").replace(/\s+/g, " ").trim();

describe.each(NAMES)("%s", (name) => {
  it("says nothing the Bible retired, and nothing about the Circle (the pilot is not announced)", async () => {
    const t = await load(name);
    const html = renderToStaticMarkup(<t.component name="Dee" unsubscribeUrl="https://example.test/unsub?token=x" />);
    const copy = [t.subject, t.displayName, text(html)].join(" ");
    for (const { name: banned, re } of BANNED) expect({ banned, hit: re.exec(copy)?.[0] }).toEqual({ banned, hit: undefined });
    expect(copy).not.toMatch(/founding circle|\bcircle\b|\bmember(ship)?\b|\bapply\b|cohort/i);
  });

  it("makes no claim of numbers, urgency or a deadline", async () => {
    const t = await load(name);
    const copy = `${t.subject} ${text(renderToStaticMarkup(<t.component name="Dee" />))}`;
    // The shared footer carries the copyright year; the copy itself carries no figure.
    expect(copy.replace(/©\s*\d{4}/g, "")).not.toMatch(/\d/);
    expect(copy).not.toMatch(/today|tonight|deadline|expires|by (monday|friday|the end)/i);
  });

  it("has one action, to the signed-in Passport, and an unsubscribe route when one is supplied", async () => {
    const t = await load(name);
    const html = renderToStaticMarkup(<t.component name="Dee" unsubscribeUrl="https://example.test/unsub?token=x" />);
    const hrefs = [...html.matchAll(/href="([^"]+)"/g)].map((m) => m[1]);
    expect(hrefs.filter((h) => h.startsWith("https://www.kretopia.com/profile"))).toHaveLength(1);
    expect(hrefs.some((h) => h.includes("unsub"))).toBe(true);
    expect(hrefs.filter((h) => !/^https:\/\/(www\.kretopia\.com|example\.test)(\/|$)/.test(h))).toEqual([]);
  });

  it("uses the person's first name when there is one, and reads fine without it", async () => {
    const t = await load(name);
    expect(text(renderToStaticMarkup(<t.component name="Dee" />))).toContain("Dee,");
    const bare = text(renderToStaticMarkup(<t.component name={null} />));
    expect(bare).not.toMatch(/null|undefined|,\s*,/);
  });

  it("is not a template the browser may ask for", () => {
    expect((CLIENT_TEMPLATES as readonly string[]).includes(name)).toBe(false);
  });
});

describe("nothing sends them except the one guarded command", () => {
  it("no edge function, hook or page names either template except the registry, the templates and the guarded command's decision module", () => {
    const roots = ["supabase/functions", "src"].map((r) => join(process.cwd(), r));
    const hits: string[] = [];
    for (const root of roots) {
      for (const f of readdirSync(root, { recursive: true, encoding: "utf8" })) {
        if (!/\.(ts|tsx)$/.test(f)) continue;
        const full = join(root, f);
        if (/transactional-email-templates\/(registry\.ts|fc-update-passport\.tsx|fc-request-cosign\.tsx)$/.test(full) || /foundingCircleEmails\.test\.tsx$/.test(full)) continue;
        // The one server-side command that may send them (service role only, off by default): see fcEmailCampaign.test.ts for what holds it shut.
        if (/_shared\/fcEmailCampaign\.ts$|__tests__\/edge\/fcEmailCampaign\.test\.ts$/.test(full)) continue;
        if (NAMES.some((n) => readFileSync(full, "utf8").includes(n))) hits.push(full.replace(process.cwd() + "/", ""));
      }
    }
    // The admin console may name them to run the read-only dry run; it must not call a send function.
    expect(hits.filter((h) => !/foundingCircle|FoundingCircle|founding-circle/.test(h))).toEqual([]);
  });
});
