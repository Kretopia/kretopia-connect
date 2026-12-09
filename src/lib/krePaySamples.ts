/**
 * Worked examples for KrePay's flow list: one payment in (a client pays Kretopia) and one payment out (Kretopia pays a client).
 * They exist only so a new person can see what a real line looks like. They are never saved, never counted in a total,
 * and every one is labelled "Example" where it is shown.
 */
export interface SampleFlow {
  id: string;
  direction: "in" | "out";
  from: string;
  to: string;
  title: string;
  detail: string;
  amount: number;
  currency: "EUR";
  daysAgo: number;
  status: "Paid" | "Sent";
}

export const KREPAY_SAMPLES: SampleFlow[] = [
  { id: "sample-in", direction: "in", from: "Client", to: "Kretopia", title: "Invoice paid", detail: "KRE-0001 · Brand film, final delivery", amount: 1800, currency: "EUR", daysAgo: 2, status: "Paid" },
  { id: "sample-out", direction: "out", from: "Kretopia", to: "Client", title: "Payment sent", detail: "Creator payout · Spring campaign", amount: 650, currency: "EUR", daysAgo: 5, status: "Sent" },
];

export type ExamplesPref = "show" | "hide" | null;

const prefKey = (userId: string | undefined) => `kretopia-krepay-examples:${userId ?? "guest"}`;

/** What the person chose about the examples, or null when they have not chosen yet. Storage may be blocked: then null. */
export function readExamplesPref(userId: string | undefined): ExamplesPref {
  try {
    const value = localStorage.getItem(prefKey(userId));
    return value === "show" || value === "hide" ? value : null;
  } catch {
    return null;
  }
}

export function writeExamplesPref(userId: string | undefined, value: Exclude<ExamplesPref, null>) {
  try {
    localStorage.setItem(prefKey(userId), value);
  } catch {
    // The choice then lasts until the page is closed.
  }
}

/** Examples are on by default only while there is nothing real to show; a stored choice always wins. */
export const examplesVisible = (pref: ExamplesPref, realRows: number) => (pref ? pref === "show" : realRows === 0);
