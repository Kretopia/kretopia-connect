// Private-first credits: a person adds a work privately, backs it with evidence, and shares ONE version with ONE named person.
// The recipient can confirm, co-sign, enquire or flag a problem. See docs/product/PRIVATE_FIRST_CREDITS.md.
//
// DORMANT BY DEFAULT. The screens run on sample data only: nothing here reads or writes the database, and the routes
// (/private-work, /shared-work) are not registered while this switch is off. Turning it on is a decision for a pull request, after the
// backend and the wording have been reviewed (see the "Before it goes live" list in the document).

/** The values of the published site. A published build receives no build variables, so the switch lives HERE and changes by a pull request. */
export const PRIVATE_FIRST_CREDITS_PUBLISHED = {
  enabled: false,
};

/** True when the private-first credit pages are on: the published setting above, or VITE_FEATURE_PRIVATE_FIRST_CREDITS=true in a local or preview build. */
export const privateFirstCreditsEnabled = (): boolean =>
  PRIVATE_FIRST_CREDITS_PUBLISHED.enabled || import.meta.env.VITE_FEATURE_PRIVATE_FIRST_CREDITS === "true";
