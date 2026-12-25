import { readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Everything in public/ is served to anyone, as is. Data exports belong outside the repository.
const DATA_FILE = /\.(csv|tsv|xlsx?|ods|numbers|sql|dump|bak|db|sqlite3?|zip|docx?)$/i;

describe("public folder", () => {
  it("ships no spreadsheet, database export or archive", () => {
    const files = readdirSync("public", { recursive: true, encoding: "utf8" });
    expect(files.length).toBeGreaterThan(0);
    expect(files.filter((file) => DATA_FILE.test(file))).toEqual([]);
  });
});
