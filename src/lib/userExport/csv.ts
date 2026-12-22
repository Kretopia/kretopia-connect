// CSV that opens safely in a spreadsheet. A cell that starts with = + - @ (or a tab or carriage return) is read as a formula by Excel and Sheets, and a
// name is free text typed by a stranger, so such a cell is prefixed with an apostrophe. Quotes, commas and line breaks are quoted.
const FORMULA_START = /^[=+\-@\t\r]/;

export function csvCell(value: string | number | boolean | null | undefined): string {
  if (value === null || value === undefined) return "";
  let s = String(value);
  if (FORMULA_START.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** One header row and the rows, with a UTF-8 byte-order mark so accented names open correctly in Excel. */
export function toCsv(header: string[], rows: Array<Array<string | number | boolean | null | undefined>>): string {
  return "\uFEFF" + [header, ...rows].map((r) => r.map(csvCell).join(",")).join("\r\n") + "\r\n";
}

/** For the terminal and logs only: "d***@e***.invalid". Never print an address in full. */
export function maskEmail(email: string | null | undefined): string {
  if (!email || !email.includes("@")) return "(none)";
  const [local, domain] = email.split("@");
  const tld = domain.includes(".") ? domain.slice(domain.lastIndexOf(".")) : "";
  return `${local.slice(0, 1)}***@${domain.slice(0, 1)}***${tld}`;
}
