// "Add this award to your Passport": a DRAFT credit prefilled from the activation card. Nothing is saved until the member confirms it in the
// existing credit form, and it is not "verified" or "Co-signed" until a real confirmation arrives through the existing Co-Sign request.

export const SEE_AWARDS_CREDIT_TITLE = "SEE Events Bali Awards 2026";
export const SEE_AWARDS_ISSUER = "SEE Events Bali";
export const SEE_AWARDS_DATE = "2026-12-02";

/** The category label as the card carries it: short, single-line, no control characters. */
export const cleanAwardCategory = (value: string | null | undefined): string =>
  Array.from(value ?? "", (ch) => (ch.charCodeAt(0) < 32 || ch.charCodeAt(0) === 127 ? " " : ch)).join("").replace(/\s+/g, " ").trim().slice(0, 80);

export interface AwardCreditDraft {
  project_name: string;
  project_type: string;
  role: string;
  client_brand: string;
  start_date: string;
  description: string;
}

export function seeAwardCreditDraft(category: string): AwardCreditDraft {
  const label = cleanAwardCategory(category);
  return {
    project_name: label ? `${SEE_AWARDS_CREDIT_TITLE} — ${label}` : SEE_AWARDS_CREDIT_TITLE,
    project_type: "awards_show",
    role: "Winner",
    client_brand: SEE_AWARDS_ISSUER,
    start_date: SEE_AWARDS_DATE,
    description: "",
  };
}

/** The existing Add credit entry (`/profile?add=credit`) with the award's category. */
export const seeAwardCreditHref = (category: string): string => `/profile?add=credit&award=${encodeURIComponent(cleanAwardCategory(category))}`;

/** `award` present (even empty) means this came from a SEE card; null means an ordinary Add credit. */
export function readAwardParam(params: URLSearchParams): string | null {
  return params.has("award") ? cleanAwardCategory(params.get("award")) : null;
}
