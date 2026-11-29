#!/usr/bin/env node
// Checks a generated batch (local only, needs Playwright): every QR decodes to its own claim URL, codes are unique, seed.sql holds the
// matching hashes and no plaintext code or name, no card overflows its A6 area, and the PDF is A6 plus 3 mm bleed (111 x 154 mm) with one
// page per card. Usage: node scripts/see-awards/verify-cards.mjs --claim-base https://www.kretopia.com [--out local/see-awards/out]
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { PDFDocument } from "pdf-lib";
import { createRequire } from "node:module";
import { claimUrl, hashCode } from "./cards-lib.mjs";

// CommonJS require honours NODE_PATH, so a globally installed Playwright is found too.
const { chromium } = createRequire(import.meta.url)("playwright");
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const argv = process.argv.slice(2);
const opt = (key, fallback) => { const i = argv.indexOf(`--${key}`); return i >= 0 ? argv[i + 1] : fallback; };
const out = resolve(ROOT, opt("out", "local/see-awards/out"));
const base = opt("claim-base");
if (!base) { console.error("--claim-base is required"); process.exit(1); }
const problems = [];
const check = (ok, message) => { if (!ok) problems.push(message); };

// master.csv: name, category, code, card_file. The code and the file are the last two (always quoted) cells.
const lines = readFileSync(join(out, "master.csv"), "utf8").trim().split("\n").slice(1);
const entries = lines.map((line) => {
  const m = line.match(/^"((?:[^"]|"")*)",.*,"([A-Z2-9]{12})","(cards\/[^"]+)"$/);
  return m ? { name: m[1].replace(/""/g, '"'), code: m[2], file: m[3] } : null;
});
check(entries.length > 0 && entries.every(Boolean), "master.csv has a row that does not read as name, category, code, file");
const rows = entries.filter(Boolean);
check(new Set(rows.map((r) => r.code)).size === rows.length, "codes are not unique");

const seed = readFileSync(join(out, "seed.sql"), "utf8");
for (const r of rows) {
  check(seed.includes(hashCode(r.code)), "a code's hash is missing from seed.sql");
  check(!seed.includes(r.code), "a plaintext code is in seed.sql");
  check(!seed.includes(r.name), "a name is in seed.sql");
}

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 700, height: 900 }, deviceScaleFactor: 4 });
await page.goto(`file://${join(out, "cards.html")}`);
await page.addScriptTag({ path: join(ROOT, "node_modules/html5-qrcode/html5-qrcode.min.js") });
const qrs = await page.$$(".qr");
check(qrs.length === rows.length, `found ${qrs.length} QR codes for ${rows.length} cards`);
for (let i = 0; i < qrs.length; i += 1) {
  const png = (await qrs[i].screenshot({ type: "png" })).toString("base64");
  const decoded = await page.evaluate(async (b64) => {
    const blob = await (await fetch(`data:image/png;base64,${b64}`)).blob();
    const holder = document.createElement("div");
    holder.id = "qr-holder";
    holder.style.display = "none";
    document.body.appendChild(holder);
    try { return await new window.Html5Qrcode("qr-holder").scanFile(new File([blob], "q.png", { type: "image/png" }), false); }
    catch (e) { return `ERR ${e}`; }
    finally { holder.remove(); }
  }, png);
  check(decoded === claimUrl(base, rows[i].code), `QR ${i + 1} does not decode to its own claim URL`);
}
const overflow = await page.evaluate(() => [...document.querySelectorAll(".card")].map((c) => c.scrollHeight > c.clientHeight + 1 || c.scrollWidth > c.clientWidth + 1));
check(overflow.every((o) => !o), `card content overflows its A6 area (card ${overflow.map((o, i) => (o ? i + 1 : 0)).filter(Boolean).join(", ")})`);

await page.pdf({ path: join(out, "cards.pdf"), width: "111mm", height: "154mm", printBackground: true, preferCSSPageSize: true });
await browser.close();
const pdf = await PDFDocument.load(readFileSync(join(out, "cards.pdf")));
const mm = (pt) => (pt * 25.4) / 72;
check(pdf.getPageCount() === rows.length, `the PDF has ${pdf.getPageCount()} pages for ${rows.length} cards`);
for (const p of pdf.getPages()) {
  const { width, height } = p.getSize();
  check(Math.abs(mm(width) - 111) < 0.6 && Math.abs(mm(height) - 154) < 0.6, `a PDF page is ${mm(width).toFixed(1)} x ${mm(height).toFixed(1)} mm, not 111 x 154`);
}

if (problems.length) { console.error(`FAILED:\n- ${problems.join("\n- ")}`); process.exit(1); }
console.log(`OK: ${rows.length} cards, every QR decodes to its claim URL, codes unique, seed holds hashes only, PDF 111 x 154 mm with ${pdf.getPageCount()} pages, no overflow.`);
