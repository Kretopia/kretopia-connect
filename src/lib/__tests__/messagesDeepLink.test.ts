import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { MESSAGES_OTHER_PARAMS, MESSAGES_PEER_PARAMS, peerIdFromSearch } from "../messagesDeepLink";

describe("peerIdFromSearch", () => {
  it("reads user, userId, with and to", () => {
    for (const k of MESSAGES_PEER_PARAMS) expect(peerIdFromSearch(new URLSearchParams(`${k}=abc`))).toBe("abc");
  });
  it("prefers user over the others and ignores blanks", () => {
    expect(peerIdFromSearch(new URLSearchParams("to=b&user=a"))).toBe("a");
    expect(peerIdFromSearch(new URLSearchParams("user=%20&to=b"))).toBe("b");
    expect(peerIdFromSearch(new URLSearchParams("tab=calls"))).toBeNull();
  });
});

function walk(dir: string, out: string[] = []): string[] {
  for (const f of readdirSync(dir)) {
    const p = join(dir, f);
    if (statSync(p).isDirectory()) { if (f !== "__tests__" && f !== "node_modules") walk(p, out); }
    else if (/\.(tsx?|jsx?)$/.test(f) && !/\.test\./.test(f)) out.push(p);
  }
  return out;
}

describe("every /messages?… link uses a parameter the page reads", () => {
  const allowed = new Set<string>([...MESSAGES_PEER_PARAMS, ...MESSAGES_OTHER_PARAMS]);
  it("has no producer with an unread key", () => {
    const bad: string[] = [];
    for (const file of walk("src")) {
      const text = readFileSync(file, "utf8");
      for (const m of text.matchAll(/\/messages\?([a-zA-Z]+)=/g)) if (!allowed.has(m[1])) bad.push(`${file}: ${m[0]}`);
    }
    expect(bad).toEqual([]);
  });
});
