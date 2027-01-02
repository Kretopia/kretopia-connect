import { existsSync, readFileSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { matchRoutes } from "react-router-dom";
import ts from "typescript";
import { describe, expect, it } from "vitest";
import { LEGACY_ROUTE_PATTERNS, ROUTES, resolveLegacyPath } from "../routes";

/**
 * Every internal address written in a screen a person can reach must open a page. Each one is read from the code (link attributes, navigate(),
 * window.location, and link fields of objects) and matched against the routes App.tsx declares, with React Router's own matcher.
 */
const app = readFileSync("src/App.tsx", "utf8");
const constants: Record<string, string> = { SCOUT_PATH: "/scout", APP_URL: "", ...Object.fromEntries(Object.entries(ROUTES).map(([k, v]) => [`ROUTES.${k}`, v])) };
const declared = [...app.matchAll(/<Route\s+path=(?:"([^"]+)"|\{([\w.]+)\})/g)].map((m) => m[1] ?? constants[m[2]]);
/** /:username and * accept anything, so an address only they take is a dead link. */
const routes = [...declared, ...LEGACY_ROUTE_PATTERNS].filter((p) => p !== "*" && p !== "/:username").map((path) => ({ path }));

/** Buttons whose page does not exist yet: what they should open is a product decision. Remove the line with the fix. */
const WAITING_FOR_A_DECISION = [
  "src/components/desk/DeskCommandPalette.tsx /calendar",
  "src/components/desk/TodayStrip.tsx /calendar",
  "src/components/swipe/SwipeStack.tsx /invite",
  "src/components/thrivepay/TrustControlsCard.tsx /payment-history",
  "src/pages/ThrivePay.tsx /payment-history",
];

const ID = "3f2b8c1e-1111-4222-8333-444455556666";
const LINK_FIELD = /^(to|href|link|url|path|route|ctaTo|actionUrl|action_url)$/;

/** The addresses an expression can give: both sides of a condition, templates with an id in place of each value. */
function addresses(node: ts.Expression): string[] {
  if (ts.isStringLiteralLike(node)) return [node.text];
  if (ts.isParenthesizedExpression(node) || ts.isAsExpression(node)) return addresses(node.expression);
  if (ts.isConditionalExpression(node)) return [...addresses(node.whenTrue), ...addresses(node.whenFalse)];
  if (ts.isBinaryExpression(node)) return [...addresses(node.left), ...addresses(node.right)];
  if (!ts.isTemplateExpression(node)) return [];
  let out = node.head.text;
  for (const span of node.templateSpans) {
    const name = span.expression.getText();
    // a value right after "/" is a path segment; anywhere else it is a suffix such as `${query}`
    out += (name in constants ? constants[name] : out.endsWith("/") ? ID : out === "" ? "?" : "") + span.literal.text;
  }
  return [out];
}

function linksOf(file: string): string[] {
  const source = ts.createSourceFile(file, readFileSync(file, "utf8"), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const found: string[] = [];
  const visit = (node: ts.Node) => {
    if (ts.isJsxAttribute(node) && LINK_FIELD.test(node.name.getText()) && node.initializer) {
      const value = ts.isJsxExpression(node.initializer) ? node.initializer.expression : (node.initializer as ts.StringLiteral);
      if (value) found.push(...addresses(value));
    } else if (ts.isPropertyAssignment(node) && LINK_FIELD.test(node.name.getText().replace(/["']/g, ""))) found.push(...addresses(node.initializer));
    else if (ts.isCallExpression(node) && node.arguments[0] && /(^|\.)(navigate|go|assign|open|writeText)$/.test(node.expression.getText())) found.push(...addresses(node.arguments[0]));
    else if (ts.isBinaryExpression(node) && /location(\.href)?$/.test(node.left.getText())) found.push(...addresses(node.right));
    else if (ts.isVariableDeclaration(node) && node.initializer && /url|link|path/i.test(node.name.getText())) found.push(...addresses(node.initializer));
    ts.forEachChild(node, visit);
  };
  visit(source);
  return found;
}

const isFile = (p: string) => existsSync(p) && statSync(p).isFile();
/** Files reached by import from the app's entry: a link in any other file is never shown. */
function reachable(): string[] {
  const seen = new Set<string>();
  const queue = [resolve("src/main.tsx")];
  for (let file = queue.pop(); file; file = queue.pop()) {
    if (seen.has(file)) continue;
    seen.add(file);
    for (const m of readFileSync(file, "utf8").matchAll(/(?:from|import)\s*\(?\s*["']([^"']+)["']/g)) {
      const base = m[1].startsWith("@/") ? resolve("src", m[1].slice(2)) : m[1].startsWith(".") ? join(dirname(file), m[1]) : null;
      const next = base && [base, `${base}.tsx`, `${base}.ts`, join(base, "index.ts"), join(base, "index.tsx")].find(isFile);
      if (next && /\.tsx?$/.test(next)) queue.push(next);
    }
  }
  return [...seen].map((f) => f.slice(resolve(".").length + 1)).sort();
}

const opensAPage = (address: string): boolean => {
  const path = address.split(/[?#]/)[0] || "/";
  if (!matchRoutes(routes, path)) return false;
  const old = resolveLegacyPath(path);
  // a retired root that no rule covers is sent Home; a retired address must itself land on a page
  if (LEGACY_ROUTE_PATTERNS.some((p) => p.split("/")[1] === path.split("/")[1]) && !declared.some((p) => matchRoutes([{ path: p }], path) && p !== "*" && p !== "/:username")) return !!old;
  return true;
};

describe("every internal link opens a page", () => {
  const files = reachable();

  it("reads the whole app", () => {
    expect(files.length).toBeGreaterThan(800);
    expect(declared.length).toBeGreaterThan(150);
    expect(declared).not.toContain(undefined);
  });

  it("recognises a dead address", () => {
    for (const dead of ["/calendar", "/copilot-memory", "/invoice/x", "/credit/x", "/today"]) expect(opensAPage(dead), dead).toBe(false);
    for (const live of ["/", "/studio/new-room", `/messages/${ID}`, "/projects", "/u/ada", "/opportunity/x?from=y#top"]) expect(opensAPage(live), live).toBe(true);
  });

  it("finds none, apart from the buttons waiting for a decision", () => {
    const dead = new Set<string>();
    for (const file of files) {
      for (const link of linksOf(file)) {
        if (!/^\/(?![/*])[\w@/?#=&.%:+,-]*$/.test(link) || link.includes("/:") || link.startsWith("/@") || link.startsWith(`/${ID}`)) continue; // external, a pattern, or a member's own address
        const path = link.split(/[?#]/)[0];
        if (/\.\w{2,5}$/.test(path)) continue; // an asset
        if (!opensAPage(link)) dead.add(`${file} ${path.split(ID).join(":id")}`);
      }
    }
    expect([...dead].sort()).toEqual(WAITING_FOR_A_DECISION);
  });
});
