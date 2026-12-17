// The line shown under a scanned receipt's form: which fields Kreto could not read or was unsure about, so a filled-in
// default (today's date, a currency) is never mistaken for something it read. Nothing is shown when everything was read.
const LABEL: Record<string, string> = {
  vendor: "vendor",
  amount: "amount",
  currency: "currency",
  date: "date",
  line_items: "items",
};

export function receiptCheckLine(uncertain: unknown): string | null {
  if (!Array.isArray(uncertain)) return null;
  const names = uncertain.filter((f): f is string => typeof f === "string" && f in LABEL).map((f) => LABEL[f]);
  const unique = [...new Set(names)];
  return unique.length ? `Check before saving: ${unique.join(", ")}. Anything I couldn't read is left as it was, or filled with a default.` : null;
}
