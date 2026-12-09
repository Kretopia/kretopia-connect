import { INVITATION_DRAFT } from "@/content/foundingCircle";

const GENERIC = /^(new|test|user|creative|guest|anonymous|unknown)$/i;

/** The first word of a name, unless it is empty, a single letter or a placeholder such as "New". */
export function firstName(full: string | null | undefined): string | null {
  const first = (full ?? "").trim().split(/\s+/)[0] ?? "";
  return first.length > 1 && !GENERIC.test(first) ? first : null;
}

export interface DraftInput { name: string | null; hours: number; days: number; acceptBy: string | null; link: string }

const fmtUtc = (iso: string) => `${new Date(iso).toISOString().slice(0, 16).replace("T", " ")} UTC`;

/** Fills the invitation draft for one person. Pure: nothing is sent, stored or logged. */
export function renderInvitationDraft(v: DraftInput): { subject: string; body: string } {
  const fill = (s: string) => s
    .replace("{name}", firstName(v.name) ?? INVITATION_DRAFT.noName)
    .replace("{hours}", String(v.hours))
    .replace("{days}", String(v.days))
    .replace("{when}", v.acceptBy ? ` (by ${fmtUtc(v.acceptBy)})` : "")
    .replace("{link}", v.link);
  const body = [fill(INVITATION_DRAFT.greeting), ...INVITATION_DRAFT.paragraphs.map(fill), INVITATION_DRAFT.sign].join("\n\n");
  return { subject: INVITATION_DRAFT.subject, body };
}
