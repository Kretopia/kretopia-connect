#!/usr/bin/env node
// SEE Events Bali Awards: printable activation cards. LOCAL ONLY. Reads a git-ignored CSV (name,category), generates one unique code per
// winner, and writes (all under a git-ignored folder, never to commit):
//   seed.sql      hashes + category labels only, for the CEO to read and run after approval
//   master.csv    name, category, code, card file (the CEO's sheet: the only place a code and a name meet)
//   cards.html    every card, one A6 page each with 3 mm bleed (print this)  and  cards/<n>-<name>.html, one file per winner
//   --pdf         also cards.pdf and one PDF per winner, when Playwright is installed
// Usage:
//   node scripts/see-awards/make-cards.mjs --input local/see-awards/winners.csv --claim-base https://www.kretopia.com \
//     --support help@example.com --tier pro --days 365 --expires 2027-03-31 [--out local/see-awards/out] [--plan-label Creator] [--type winner] [--pdf]
// The tier, duration and last redeem date are the CEO's decisions: they have no default except --days 365 / --type winner.
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync, existsSync, statSync } from "node:fs";
import { dirname, join, resolve, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { QRCodeSVG } from "qrcode.react";
import { buildSeedSql, cardHtml, claimUrl, csvCell, documentHtml, generateUniqueCodes, hashCode, parseWinnersCsv, slugify } from "./cards-lib.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const PLAN_LABELS = { pro: "Creator", creator_pro: "Creator +", brand_pro: "Brand Pro", brand_enterprise: "Brand Enterprise" };

function args(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i += 1) {
    if (!argv[i].startsWith("--")) continue;
    const key = argv[i].slice(2);
    const next = argv[i + 1];
    if (next === undefined || next.startsWith("--")) out[key] = true; else { out[key] = next; i += 1; }
  }
  return out;
}
const fail = (m) => { console.error(`Error: ${m}`); process.exit(1); };

const a = args(process.argv.slice(2));
for (const k of ["input", "claim-base", "support", "tier", "expires"]) if (!a[k] || a[k] === true) fail(`--${k} is required (see the header of this file).`);
if (!PLAN_LABELS[a.tier]) fail(`--tier must be one of ${Object.keys(PLAN_LABELS).join(", ")}`);
if (!/^\d{4}-\d{2}-\d{2}$/.test(a.expires)) fail("--expires must be YYYY-MM-DD (the last day a code can be redeemed, Bali time).");
const days = Number(a.days ?? 365);
if (!Number.isInteger(days) || days < 1 || days > 800) fail("--days must be a whole number between 1 and 800.");
const type = a.type ?? "winner";
const maxUses = type === "nominee" ? Number(a["max-uses"] ?? 1) : 1;
if (!Number.isInteger(maxUses) || maxUses < 1) fail("--max-uses must be a whole number of at least 1.");
if (!/^https:\/\/[a-z0-9.-]+$/i.test(String(a["claim-base"]).replace(/\/+$/, ""))) fail("--claim-base must be an https origin such as https://www.kretopia.com");

const outDir = resolve(ROOT, a.out ?? "local/see-awards/out");
mkdirSync(outDir, { recursive: true });
try { execFileSync("git", ["check-ignore", "-q", outDir], { cwd: ROOT }); }
catch { fail(`${relative(ROOT, outDir)} is not git-ignored. Outputs hold names and codes: use a folder under /local/.`); }

const inputPath = resolve(ROOT, a.input);
if (!existsSync(inputPath) || !statSync(inputPath).isFile()) fail("the --input file does not exist.");
const winners = parseWinnersCsv(readFileSync(inputPath, "utf8"));
const codes = generateUniqueCodes(winners.length);
const planLabel = a["plan-label"] && a["plan-label"] !== true ? String(a["plan-label"]) : PLAN_LABELS[a.tier];
const duration = days >= 360 && days <= 370 ? "1 year" : days >= 88 && days <= 92 ? "3 months" : `${days} days`;
const planText = `A gift from Kretopia: ${duration} of Kretopia ${planLabel}.`;
const fmt = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Makassar" });
const redeemBy = fmt.format(new Date(`${a.expires}T12:00:00+08:00`));
const claimHost = String(a["claim-base"]).replace(/^https:\/\//, "").replace(/\/+$/, "") + "/see-awards/claim";
const eventLabel = "SEE Events Bali Awards 2026";

const cards = winners.map((w, i) => ({
  ...w, code: codes[i], file: `cards/${slugify(w.name, i)}.html`,
  qr: renderToStaticMarkup(createElement(QRCodeSVG, { value: claimUrl(a["claim-base"], codes[i]), size: 256, level: "M", marginSize: 0, bgColor: "#FFFFFF", fgColor: "#000000", title: "Scan to activate" })),
}));
const html = cards.map((c) => cardHtml({ name: c.name, category: c.category, code: c.code, qrSvg: c.qr, eventLabel, planText, redeemBy, support: String(a.support), claimHost }));

mkdirSync(join(outDir, "cards"), { recursive: true });
writeFileSync(join(outDir, "cards.html"), documentHtml(html));
cards.forEach((c, i) => writeFileSync(join(outDir, c.file), documentHtml([html[i]], `Card ${i + 1}`)));
writeFileSync(join(outDir, "seed.sql"), buildSeedSql({
  entries: cards.map((c) => ({ hash: hashCode(c.code), category: c.category })),
  type, tier: a.tier, days, maxUses, expiresAt: `${a.expires}T23:59:59+08:00`,
}));
writeFileSync(join(outDir, "master.csv"), ["name,category,code,card_file", ...cards.map((c) => [c.name, c.category, c.code, c.file].map(csvCell).join(","))].join("\n") + "\n");

if (a.pdf) {
  let chromium;
  try { ({ chromium } = createRequire(import.meta.url)("playwright")); } catch { console.error("Playwright is not installed: open cards.html in a browser and print to PDF (A6 page, no margins, background graphics on)."); }
  if (chromium) {
    const browser = await chromium.launch();
    const page = await browser.newPage();
    const pdf = (file, path) => page.goto(`file://${join(outDir, file)}`).then(() => page.pdf({ path, width: "111mm", height: "154mm", printBackground: true, preferCSSPageSize: true }));
    await pdf("cards.html", join(outDir, "cards.pdf"));
    for (const c of cards) await pdf(c.file, join(outDir, c.file.replace(/\.html$/, ".pdf")));
    await browser.close();
  }
}
// Counts only: no names, no codes on the terminal.
console.log(`${cards.length} cards written to ${relative(ROOT, outDir)} (seed.sql has hashes only; master.csv is the name-to-code sheet). Keep these files out of git.`);
