// The phrases Founding Circle copy must never use (the Bible v1.1 AVOID column, the retired v1.0 claims, scarcity and launch language).
// Shared by the copy lint and by the tests of every email prepared for the pilot, so one list governs all of them.

/** The Bible's AVOID column and the retired v1.0 claims, plus scarcity and launch language. */
export const BANNED: { name: string; re: RegExp }[] = [
  { name: "exclusive", re: /\bexclusive(ly)?\b/i },
  { name: "elite", re: /\belite\b/i },
  { name: "select circle", re: /\bselect circle\b/i },
  { name: "the first 500", re: /\bfirst 500\b/i },
  { name: "500 creators", re: /\b500 creators\b/i },
  { name: "direct access / direct line", re: /\bdirect (access|line)\b/i },
  { name: "priority opportunities", re: /\bpriority (opportunit|access|treatment)/i },
  { name: "early access", re: /\bearly access\b/i },
  { name: "guaranteed place / instant membership", re: /\b(guaranteed (place|spot|membership)|instant(ly)? member)/i },
  { name: "verified / certified / badge of quality", re: /\b(verified|certified|badge of quality|quality badge)\b/i },
  { name: "retired benefit tiers", re: /\b(active club|as available)\b/i },
  { name: "scarcity or urgency", re: /\b(hurry|last chance|don'?t miss|limited time|running out|filling up|selling fast|act now|only a few)\b/i },
  { name: "places left / remaining", re: /\b(\d+|few|only|last)\s+(places?|spots?|seats?|numbers?)\s+(left|remaining|available)\b/i },
  { name: "remaining counter", re: /\b(places?|spots?|seats?|numbers?)\s+(left|remaining)\b/i },
  { name: "live-programme or launch claims", re: /\b(now live|we'?re live|just launched|launching|officially open)\b/i },
  { name: "named partner or perk", re: /\b(thrivexchange|sponsor|discount code|free tickets?)\b/i },
  { name: "jobs promised", re: /\b(get hired|land (a )?(job|work)|guaranteed (job|work|income))\b/i },
];
