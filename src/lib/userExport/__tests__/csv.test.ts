import { describe, expect, it } from "vitest";
import { csvCell, maskEmail, toCsv } from "../csv";
import { checkOutputPath } from "../output";

describe("csv", () => {
  it("neutralises a cell a spreadsheet would run as a formula", () => {
    for (const bad of ["=1+1", "+SUM(A1)", "-2", "@cmd", "\tx", "\rx", '=HYPERLINK("https://x.invalid","y")']) expect(csvCell(bad).replace(/^"/, "").startsWith("'"), bad).toBe(true);
    expect(csvCell("Ada")).toBe("Ada");
    expect(csvCell("a-b")).toBe("a-b");
  });
  it("quotes commas, quotes and line breaks, and keeps empty for unknown", () => {
    expect(csvCell("a,b")).toBe('"a,b"');
    expect(csvCell('say "hi"')).toBe('"say ""hi"""');
    expect(csvCell("l1\nl2")).toBe('"l1\nl2"');
    expect(csvCell(null)).toBe("");
    expect(csvCell(undefined)).toBe("");
    expect(csvCell(0)).toBe("0");
    expect(csvCell(false)).toBe("false");
  });
  it("starts with a byte-order mark and one header row", () => {
    const out = toCsv(["a", "b"], [["1", "2"]]);
    expect(out.startsWith("\uFEFFa,b\r\n1,2")).toBe(true);
  });
  it("masks an address for logs", () => {
    expect(maskEmail("ada@demo.invalid")).toBe("a***@d***.invalid");
    expect(maskEmail(null)).toBe("(none)");
    expect(maskEmail("nonsense")).toBe("(none)");
    expect(maskEmail("ada@demo.invalid")).not.toContain("ada");
  });
});

describe("output path", () => {
  const repo = "/work/repo";
  it("refuses anything inside the repository, however it is spelled", () => {
    for (const p of ["/work/repo/out.csv", "/work/repo/docs/out.csv", "/work/repo/../repo/x.csv", "/work/repo/node_modules/x.csv"]) expect(checkOutputPath(p, repo).ok, p).toBe(false);
  });
  it("accepts a csv outside the repository, including a sibling with the same prefix", () => {
    expect(checkOutputPath("/home/me/exports/users.csv", repo)).toEqual({ ok: true, path: "/home/me/exports/users.csv" });
    expect(checkOutputPath("/work/repo-exports/users.csv", repo).ok).toBe(true);
  });
  it("refuses a missing path, a blank one and a file that is not .csv", () => {
    expect(checkOutputPath(undefined, repo).ok).toBe(false);
    expect(checkOutputPath("  ", repo).ok).toBe(false);
    expect(checkOutputPath("/home/me/users.txt", repo).ok).toBe(false);
  });
});
