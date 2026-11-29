import { describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { join } from "node:path";
import * as lib from "../../../scripts/see-awards/cards-lib.mjs";

const { ALPHABET, CODE_LENGTH, normalizeCode, formatCode, hashCode, generateUniqueCodes, parseWinnersCsv, escapeHtml, buildSeedSql, claimUrl, cardHtml, slugify } = lib;
// Synthetic data only: the real winner list never enters the repo.
const FAKE = [{ name: "Test Winner One", category: "Best Venue" }, { name: "O'Brien <b>&Co", category: 'Best "Collab"' }];

describe("codes", () => {
  it("are 12 symbols from an alphabet with no look-alikes, and unique within a batch", () => {
    const codes = generateUniqueCodes(500);
    expect(new Set(codes).size).toBe(500);
    for (const c of codes) { expect(c).toHaveLength(CODE_LENGTH); expect([...c].every((ch) => ALPHABET.includes(ch))).toBe(true); }
    expect(ALPHABET).not.toMatch(/[01IO]/);
    expect(ALPHABET).toHaveLength(32);
  });
  it("hash exactly like the server: sha256 of the normalised code, however it was typed", () => {
    expect(normalizeCode("ab12-cd34 ef56")).toBe("AB12CD34EF56");
    expect(formatCode("ab12cd34ef56")).toBe("AB12-CD34-EF56");
    expect(hashCode("ab12-cd34-ef56")).toBe(createHash("sha256").update("AB12CD34EF56").digest("hex"));
    expect(hashCode("AB12CD34EF56")).toBe(hashCode("ab12 cd34 ef56"));
  });
  it("use an injectable source of randomness (the real one is crypto.randomInt)", () => {
    let n = 0;
    expect(generateUniqueCodes(1, () => (n++) % 32)[0]).toBe([...Array(12)].map((_, i) => ALPHABET[i % 32]).join(""));
  });
});

describe("winner list", () => {
  it("reads quoted fields, commas, CRLF and a BOM", () => {
    const rows = parseWinnersCsv('﻿name,category\r\n"Doe, Jane",Best Venue\r\nJohn,"Best ""Collab"""\r\n');
    expect(rows).toEqual([{ name: "Doe, Jane", category: "Best Venue" }, { name: "John", category: 'Best "Collab"' }]);
  });
  it("refuses a list it cannot trust instead of skipping rows", () => {
    expect(() => parseWinnersCsv("")).toThrow();
    expect(() => parseWinnersCsv("a,b\n1,2")).toThrow(/header/);
    expect(() => parseWinnersCsv("name,category\n,Best Venue")).toThrow(/no name/);
    expect(() => parseWinnersCsv(`name,category\n${"x".repeat(81)},y`)).toThrow(/80/);
  });
});

describe("outputs", () => {
  it("the seed holds hashes and labels only: no names, no plaintext codes; quotes are escaped", () => {
    const codes = generateUniqueCodes(2);
    const sql = buildSeedSql({ entries: FAKE.map((f, i) => ({ hash: hashCode(codes[i]), category: f.category })), type: "winner", tier: "pro", days: 365, expiresAt: "2027-03-31T23:59:59+08:00", maxUses: 1 });
    for (const f of FAKE) expect(sql).not.toContain(f.name);
    for (const c of codes) expect(sql).not.toContain(c);
    for (const c of codes) expect(sql).toContain(hashCode(c));
    expect(sql).toContain("'Best \"Collab\"'");
    expect(sql).toContain("BEGIN;");
    expect(() => buildSeedSql({ entries: [], type: "winner", tier: "enterprise", days: 1, expiresAt: "x", maxUses: 1 })).toThrow(/tier/);
    expect(() => buildSeedSql({ entries: [], type: "vip", tier: "pro", days: 1, expiresAt: "x", maxUses: 1 })).toThrow(/type/);
  });
  it("the QR carries the existing claim page with the bare code", () => {
    expect(claimUrl("https://www.kretopia.com/", "ab12-cd34-ef56")).toBe("https://www.kretopia.com/see-awards/claim?code=AB12CD34EF56");
  });
  it("a card escapes names, shows the print code in groups and the required lines, and is A6 sized in the page CSS", () => {
    const html = cardHtml({ name: FAKE[1].name, category: FAKE[1].category, code: "AB12CD34EF56", qrSvg: "<svg></svg>", eventLabel: "SEE Events Bali Awards 2026", planText: "A gift from Kretopia: 1 year of Kretopia Creator.", redeemBy: "31 March 2027", support: "help@example.invalid", claimHost: "www.kretopia.com/see-awards/claim" });
    expect(html).not.toContain("<b>");
    expect(html).toContain(escapeHtml(FAKE[1].name));
    for (const s of ["AB12-CD34-EF56", "Powered by Kretopia", "SEE Events Bali Awards 2026", "Winner", "help@example.invalid", "no automatic renewal", "Scan the QR code"]) expect(html).toContain(s);
    expect(lib.documentHtml([html])).toContain("size:111mm 154mm");
  });
  it("file names are ordered, ASCII and short", () => {
    expect(slugify("Élodie Très Long Nom", 0)).toBe("001-elodie-tres-long-nom");
    expect(slugify("%%%", 11)).toBe("012-card");
  });
});

describe("local outputs never reach git", () => {
  it("/local/ is git-ignored", () => {
    expect(() => execFileSync("git", ["check-ignore", "-q", join("local", "see-awards", "out", "master.csv")], { cwd: join(__dirname, "..", "..", "..") })).not.toThrow();
  });
});
