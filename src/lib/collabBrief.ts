/**
 * The brief a collaboration request must carry: what the project is, and why working with this person makes sense. Written by hand or
 * drafted by Kreto and then edited — both go through the same rules.
 *
 * The same rules run in the `send-project-invitation` function (supabase/functions/_shared/collabBrief.ts); a test keeps the two in step.
 */
export interface CollabBrief {
  /** What the project is. */
  summary: string;
  /** Why the collaboration makes sense. */
  reason: string;
}
export type BriefField = keyof CollabBrief;
export type BriefErrors = Partial<Record<BriefField, string>>;

export const BRIEF_MIN_CHARS = 40;
export const BRIEF_MIN_WORDS = 6;
/** Distinct words: "test test test test test test" is six words and says nothing. */
export const BRIEF_MIN_DISTINCT_WORDS = 4;
export const BRIEF_MAX_CHARS = 600;

/** The two fields as the form holds them while they are being written. */
export type BriefValue = Record<BriefField, string>;
export const EMPTY_BRIEF: BriefValue = { summary: "", reason: "" };

export const BRIEF_FIELD_LABEL: Record<BriefField, string> = {
  summary: "What the project is",
  reason: "Why this collaboration makes sense",
};

/** One paragraph: every run of whitespace (newlines included) becomes a single space. */
export function cleanBriefText(value: unknown): string {
  return typeof value === "string" ? value.replace(/\s+/g, " ").trim() : "";
}

const words = (text: string) => text.split(" ").filter(Boolean);
const letterCount = (text: string) => (text.match(/[\p{L}\p{N}]/gu) ?? []).length;

function fieldError(field: BriefField, text: string): string | null {
  const label = BRIEF_FIELD_LABEL[field];
  if (!text) return `${label}: required.`;
  const w = words(text);
  const distinct = new Set(w.map((x) => x.toLowerCase())).size;
  // Say which rule actually failed: "at least 40 characters (now 52)" for a text that fails the word rule reads as a bug.
  if (text.length < BRIEF_MIN_CHARS) return `${label}: ${BRIEF_MIN_CHARS - text.length} more character${BRIEF_MIN_CHARS - text.length === 1 ? "" : "s"} needed (at least ${BRIEF_MIN_CHARS}).`;
  if (w.length < BRIEF_MIN_WORDS) return `${label}: write at least ${BRIEF_MIN_WORDS} words (now ${w.length}).`;
  if (distinct < BRIEF_MIN_DISTINCT_WORDS || letterCount(text) < BRIEF_MIN_CHARS - 10) {
    return `${label}: say it in a real sentence with a few different words, not repeated or filler text.`;
  }
  if (text.length > BRIEF_MAX_CHARS) return `${label}: keep it under ${BRIEF_MAX_CHARS} characters (now ${text.length}).`;
  return null;
}

export type BriefValidation = { ok: true; brief: CollabBrief } | { ok: false; errors: BriefErrors };

export function validateCollabBrief(input: Partial<Record<BriefField, unknown>> | null | undefined): BriefValidation {
  const brief: CollabBrief = { summary: cleanBriefText(input?.summary), reason: cleanBriefText(input?.reason) };
  const errors: BriefErrors = {};
  for (const field of ["summary", "reason"] as const) {
    const message = fieldError(field, brief[field]);
    if (message) errors[field] = message;
  }
  return Object.keys(errors).length ? { ok: false, errors } : { ok: true, brief };
}

const SUMMARY_MARK = "\n\nThe project: ";
const REASON_MARK = "\n\nWhy this collaboration: ";

/**
 * The request's text as the recipient reads it (notification, email): the headline, then the two fields, each a single paragraph so the
 * markers cannot appear inside a field.
 */
export function composeBriefMessage(headline: string, brief: CollabBrief): string {
  return `${cleanBriefText(headline)}${SUMMARY_MARK}${cleanBriefText(brief.summary)}${REASON_MARK}${cleanBriefText(brief.reason)}`;
}

/** The brief inside a message written by composeBriefMessage, or null for any other text (older requests carry none). */
export function parseBriefMessage(message: string | null | undefined): CollabBrief | null {
  if (typeof message !== "string") return null;
  const start = message.indexOf(SUMMARY_MARK);
  const split = message.indexOf(REASON_MARK, start + 1);
  if (start < 0 || split < 0) return null;
  const summary = message.slice(start + SUMMARY_MARK.length, split).trim();
  const reason = message.slice(split + REASON_MARK.length).trim();
  return summary && reason ? { summary, reason } : null;
}

/** The two fields as one string, only to compare a draft with what the person ends up sending. It is never sent anywhere. */
export const briefText = (b: { summary: string; reason: string }) => `${b.summary}\n${b.reason}`;
