// The three trust labels: "Identity verified" beside a person, "Co-Signed" and "Self-declared" beside a credit.
//
// OFF BY DEFAULT: while this is off every surface keeps the words it has today. Turning it on is a decision for a pull request, once the
// wording is approved (see docs/product/TRUST_LABELS.md).

/** The value of the published site. A published build receives no build variables, so the switch lives HERE and changes by a pull request. */
export const TRUST_LABELS_PUBLISHED = {
  enabled: false,
};

/** True when the three labels are drawn: the published setting above, or VITE_FEATURE_TRUST_LABELS=true in a local or preview build. */
export const trustLabelsEnabled = (): boolean => TRUST_LABELS_PUBLISHED.enabled || import.meta.env.VITE_FEATURE_TRUST_LABELS === "true";
