import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

// Founding Circle referrals are documented by a reviewer, one person at a time. They must stay apart from the Talent Manager
// /join/CODE commission system: no shared tables, no shared codes, no links.
const FILES = [
  "supabase/migrations/20261209150000_founding_circle_referrals.sql",
  "src/components/founding-circle/admin/ReferralsPanel.tsx",
  "src/components/founding-circle/admin/ConsoleDialogs.tsx",
  "src/hooks/useFoundingCircleConsole.ts",
];
const FORBIDDEN = [/commission/i, /talent[_ -]?manager/i, /join_code/i, /referral_code/i, /referral_link_visits/i, /["'`]\/join\b/, /navigator\.clipboard/, /mailto:/];

describe("Founding Circle referrals stay separate from the Talent Manager commission system", () => {
  for (const f of FILES) {
    it(`${f} touches none of it`, () => {
      // Comments in the SQL may name the system to say it is kept apart, so only code lines are scanned there.
      const src = readFileSync(resolve(process.cwd(), f), "utf8").split("\n").filter((l) => !l.trim().startsWith("--")).join("\n");
      for (const re of FORBIDDEN) expect(src, `${f} must not match ${re}`).not.toMatch(re);
    });
  }

  it("creates no link or code: every referral row is manual and codeless", () => {
    const sql = readFileSync(resolve(process.cwd(), FILES[0]), "utf8");
    expect(sql).toMatch(/'manual'/);
    expect(sql).not.toMatch(/gen_random_uuid\(\)::text|substr\(md5\(random/i);
  });
});
