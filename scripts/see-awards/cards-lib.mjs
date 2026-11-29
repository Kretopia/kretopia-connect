// SEE Events Bali Awards: the pure parts of the printed-card generator (no files, no network, no QR rendering). The CLI that reads a winner
// list and writes the outputs is make-cards.mjs; every output stays under the git-ignored /local/ folder. Nothing in this file holds a
// name, a contact or a code.
import { createHash, randomInt } from "node:crypto";

/** 32 symbols with no 0/O/1/I, so a code read off a printed card cannot be mistyped by look-alikes. 12 symbols = 60 bits. */
export const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export const CODE_LENGTH = 12;

export const normalizeCode = (input) => String(input ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "");
export const formatCode = (code) => (normalizeCode(code).match(/.{1,4}/g) ?? []).join("-");
/** Identical to the server: encode(digest(<normalised code>, 'sha256'), 'hex'). */
export const hashCode = (code) => createHash("sha256").update(normalizeCode(code), "utf8").digest("hex");

export function generateCode(rand = randomInt) {
  let out = "";
  for (let i = 0; i < CODE_LENGTH; i += 1) out += ALPHABET[rand(ALPHABET.length)];
  return out;
}

export function generateUniqueCodes(count, rand = randomInt) {
  const seen = new Set();
  while (seen.size < count) seen.add(generateCode(rand));
  return [...seen];
}

/** header-based CSV (name,category), quotes and CRLF and a BOM tolerated. Rows with no name are an error, not skipped silently. */
export function parseWinnersCsv(text) {
  const rows = [];
  let field = "", row = [], quoted = false;
  const src = String(text).replace(/^﻿/, "");
  const push = () => { row.push(field); field = ""; };
  for (let i = 0; i < src.length; i += 1) {
    const c = src[i];
    if (quoted) {
      if (c === '"' && src[i + 1] === '"') { field += '"'; i += 1; } else if (c === '"') quoted = false; else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ",") push();
    else if (c === "\n" || c === "\r") { if (c === "\r" && src[i + 1] === "\n") i += 1; push(); if (row.some((v) => v.trim() !== "")) rows.push(row); row = []; }
    else field += c;
  }
  push(); if (row.some((v) => v.trim() !== "")) rows.push(row);
  if (rows.length === 0) throw new Error("The winner list is empty.");
  const header = rows[0].map((h) => h.trim().toLowerCase());
  const ni = header.indexOf("name"), ci = header.indexOf("category");
  if (ni < 0 || ci < 0) throw new Error('The winner list needs a header row with "name" and "category".');
  return rows.slice(1).map((r, idx) => {
    const name = (r[ni] ?? "").trim(), category = (r[ci] ?? "").trim();
    if (!name) throw new Error(`Row ${idx + 2} has no name.`);
    if (!category) throw new Error(`Row ${idx + 2} has no category.`);
    if (name.length > 80 || category.length > 80) throw new Error(`Row ${idx + 2}: name and category must be 80 characters or fewer.`);
    return { name, category };
  });
}

export const escapeHtml = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
export const escapeSql = (s) => String(s).replace(/'/g, "''");
export const slugify = (s, i) => `${String(i + 1).padStart(3, "0")}-${String(s).toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "card"}`;
export const csvCell = (s) => `"${String(s).replace(/"/g, '""')}"`;

/** What the QR carries: the existing claim page with the code. */
export const claimUrl = (base, code) => `${String(base).replace(/\/+$/, "")}/see-awards/claim?code=${normalizeCode(code)}`;

/** The seed holds hashes and labels only: no names, no plaintext codes. For the CEO to read and run after approval. */
export function buildSeedSql({ entries, type, tier, days, expiresAt, maxUses }) {
  if (!["winner", "nominee"].includes(type)) throw new Error("type must be winner or nominee");
  if (!["pro", "creator_pro", "brand_pro", "brand_enterprise"].includes(tier)) throw new Error("unsupported tier");
  const values = entries.map((e) => `  ('${e.hash}', '${type}', '${tier}', ${Number(days)}, '${escapeSql(e.category)}', ${Number(maxUses)}, '${escapeSql(expiresAt)}')`).join(",\n");
  return [
    "-- SEE Events Bali Awards activation codes: HASHES ONLY (no names, no plaintext codes).",
    "-- REVIEW BEFORE RUNNING. Needs the migration 20261129100000_see_awards_activation_codes.sql to be applied first.",
    "BEGIN;",
    "INSERT INTO public.activation_codes (code_hash, code_type, tier, duration_days, category_label, max_uses, expires_at) VALUES",
    `${values};`,
    "COMMIT;",
    "",
  ].join("\n");
}

const nameSize = (name) => (name.length <= 18 ? "24pt" : name.length <= 28 ? "20pt" : "16pt");
const BRAND_GRADIENT = "linear-gradient(135deg,#4012F8 0%,#A516C5 38%,#F62489 70%,#FFA722 100%)";

/** One A6 card (105 x 148 mm) inside a page that adds a 3 mm bleed on every side. */
export function cardHtml({ name, category, code, qrSvg, eventLabel, planText, redeemBy, support, claimHost }) {
  return `<section class="page"><div class="card">
  <div class="top"><span class="mark">Kretopia</span><span class="event">${escapeHtml(eventLabel)}</span></div>
  <div class="winner"><p class="kicker">Winner</p><h1 style="font-size:${nameSize(name)}">${escapeHtml(name)}</h1><p class="cat">${escapeHtml(category)}</p></div>
  <p class="gift">${escapeHtml(planText)}</p>
  <div class="claim"><div class="qr">${qrSvg}</div>
    <ol class="steps"><li>Scan the QR code</li><li>Create your free Passport</li><li>Your gift is activated</li></ol></div>
  <p class="code"><span>Or enter this code at ${escapeHtml(claimHost)}</span><strong>${escapeHtml(formatCode(code))}</strong></p>
  <p class="fine">Single use. Redeem before ${escapeHtml(redeemBy)}. No payment, no automatic renewal.</p>
  <div class="foot"><span>Powered by Kretopia</span><span>${escapeHtml(support)}</span></div>
</div></section>`;
}

export function documentHtml(cards, title = "SEE Awards cards") {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${escapeHtml(title)}</title><meta name="viewport" content="width=device-width,initial-scale=1">
<style>
@page{size:111mm 154mm;margin:0}
*{box-sizing:border-box}
html,body{margin:0;background:#e8e8ef}
body{font-family:system-ui,-apple-system,"Segoe UI",Roboto,Helvetica,Arial,sans-serif;-webkit-print-color-adjust:exact;print-color-adjust:exact}
/* page = card + 3mm bleed; the background runs to the edge, text stays inside the 9mm safe margin */
.page{width:111mm;height:154mm;padding:3mm;background:${BRAND_GRADIENT};page-break-after:always;break-after:page;margin:8mm auto;overflow:hidden}
.card{width:105mm;height:148mm;padding:6mm;color:#fff;display:flex;flex-direction:column;justify-content:space-between;background:rgba(12,8,36,.82);border-radius:0}
.top{display:flex;justify-content:space-between;align-items:baseline}
.mark{font-weight:900;font-size:15pt;letter-spacing:.02em}.event{font-size:7pt;letter-spacing:.14em;text-transform:uppercase;opacity:.85;text-align:right}
.kicker{margin:0;font-size:7pt;letter-spacing:.18em;text-transform:uppercase;opacity:.8}
h1{margin:1mm 0 0;font-weight:900;line-height:1.1;word-break:break-word}
.cat{margin:1.5mm 0 0;font-size:10pt;opacity:.92}
.gift{margin:0;font-size:9pt;line-height:1.35}
.claim{display:flex;gap:5mm;align-items:center}
.qr{width:36mm;height:36mm;background:#fff;padding:2.5mm;border-radius:2mm;flex:none}.qr svg{display:block;width:100%;height:100%}
.steps{margin:0;padding-left:4mm;font-size:8.5pt;line-height:1.6}
.code{margin:0;font-size:7pt;opacity:.95}.code strong{display:block;font-family:ui-monospace,Menlo,Consolas,monospace;font-size:14pt;letter-spacing:.12em;margin-top:.8mm}
.fine{margin:0;font-size:6.5pt;opacity:.8}
.foot{display:flex;justify-content:space-between;font-size:6.5pt;opacity:.85;border-top:.2mm solid rgba(255,255,255,.35);padding-top:1.5mm}
@media print{html,body{background:none}.page{margin:0}}
</style></head><body>
${cards.join("\n")}
</body></html>`;
}
