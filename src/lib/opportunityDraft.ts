// The "Post an opportunity" form restores its fields from a session draft. Anything that wants to open the form pre-filled
// (a brief from Talent Finder, "Duplicate" on a posted gig) writes that draft first. Navigation state and `?edit=` ids were
// never read by the form, so those hand-offs silently opened a blank page.
export const OPPORTUNITY_DRAFT_KEY = "thrivein_draft_opportunity";

/** The fields the form knows. Anything else is ignored so a duplicate can never carry ids, owners or timestamps. */
const FIELDS = [
  "title", "description", "type", "compensation", "skills", "requirements", "deliverables",
  "location", "location_city", "location_country", "image_url", "logo_url", "company_name",
] as const;

export type OpportunityDraftInput = Partial<Record<(typeof FIELDS)[number], unknown>>;

export function stashOpportunityDraft(input: OpportunityDraftInput, storage: Pick<Storage, "setItem"> = sessionStorage): boolean {
  const draft: Record<string, unknown> = { typeChosen: true };
  for (const k of FIELDS) {
    const v = input[k];
    if (v === undefined || v === null || v === "") continue;
    if (k === "skills") { if (Array.isArray(v) && v.every((s) => typeof s === "string")) draft.skills = v; continue; }
    if (typeof v === "string") draft[k] = v;
  }
  try {
    storage.setItem(OPPORTUNITY_DRAFT_KEY, JSON.stringify(draft));
    return true;
  } catch {
    return false;
  }
}
