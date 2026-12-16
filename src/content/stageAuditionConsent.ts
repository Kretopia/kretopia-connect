/**
 * The notice a candidate accepts before an audition stage records and reviews them.
 *
 * DRAFT WORDING pending Legal: the version string below is what gets stored with the candidate's consent, so any change to the
 * meaning of the text must bump it (v2, v3 …) and never edit v1 in place.
 */
export const AUDITION_CONSENT_VERSION = "recorded-and-reviewed.v1";

export const AUDITION_CONSENT_TITLE = "This stage is recorded and reviewed";

export const AUDITION_CONSENT_POINTS: readonly string[] = [
  "Your turn on stage is recorded, and the host listens back to it afterwards to choose who to follow up with.",
  "The host's ratings and notes are private to the host. There is no public ranking and you never see a score.",
  "You only hear back if the host chooses to share a result with you, and then only a short label such as \"Shortlisted\".",
];

export const AUDITION_CONSENT_CHECKBOX = "I understand this stage is recorded and reviewed, and I agree.";
