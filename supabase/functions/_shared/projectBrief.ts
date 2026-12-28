// What a project invitation e-mail may say about the project. Pure, no dependency: imported by edge functions
// (Deno) and by tests (Vite).
//
// The mail leaves before the invitee has accepted, from our own domain, with text a member typed. So:
// links and addresses are removed (nobody can use the brief to send people elsewhere), sentences that state an
// amount are left out (money is discussed inside the Studio), and the text is short.

export const INVITE_BRIEF_MAX = 320;
const INVITE_BRIEF_MIN = 20;

// Any two-letter country ending counts as a site: a mail app turns "example.fr" into a link by itself.
const LINKS = /(?:https?:\/\/|www\.)\S+|[^\s@]+@[^\s@]+\.[^\s@]+|\b(?:[a-z0-9-]+\.)+(?:[a-z]{2}|com|net|org|app|dev|info|biz|xyz|link|site|online|shop|store|top|live|studio|agency|page|click|cloud|tech|art|film|music|pro|vip|website|space)\b(?:[/?#]\S*)?/gi;
const AMOUNT = /[$€£¥₹]\s?\d|\d[\d.,]*\s?(?:k\s)?[$€£¥₹]|\b(?:usd|eur|gbp|ttd|idr|rp)\s?\d|\d[\d.,]*\s?k?\s?(?:usd|eur|gbp|ttd|idr|dollars?|euros?|pounds?|rupiah)\b/i;
/** Text the app writes itself when a project is created; it says nothing about the work. */
const AUTOMATIC = /^project created from\b/i;

/** One line of member-typed text without links, addresses or control characters; null when nothing is left. */
export function plainLine(raw: unknown, max: number): string | null {
  if (typeof raw !== "string") return null;
  const text = raw
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001f\u007f\u200b-\u200f\u2028-\u202e\u2060-\u2069\ufeff]+/g, " ")
    .replace(LINKS, " ")
    .replace(/\s+([.,;:!?])/g, "$1")
    .replace(/\s+/g, " ")
    .trim();
  if (!text) return null;
  return text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text;
}

/** The brief as the invitation shows it, or null when there is nothing worth showing. */
export function inviteBrief(description: unknown, title?: string | null, max = INVITE_BRIEF_MAX): string | null {
  if (typeof description !== "string") return null;
  const unmarked = description
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/^[ \t]*(?:#{1,6}|[-*•>]|\d+[.)])[ \t]+/gm, "")
    .replace(/[*_`~]{1,3}/g, "");
  const text = unmarked
    .split(/\n+|(?<=[.!?])\s+/)
    .filter((sentence) => !AMOUNT.test(sentence))
    .map((sentence) => plainLine(sentence, 2000))
    .filter((sentence): sentence is string => !!sentence && /[\p{L}\p{N}]/u.test(sentence))
    .join(" ");
  if (text.length < INVITE_BRIEF_MIN || AUTOMATIC.test(text)) return null;
  if (title && text.toLowerCase() === title.trim().toLowerCase()) return null;
  if (text.length <= max) return text;
  const cut = text.slice(0, max - 1);
  const sentenceEnd = Math.max(cut.lastIndexOf(". "), cut.lastIndexOf("! "), cut.lastIndexOf("? "));
  if (sentenceEnd >= max / 2) return cut.slice(0, sentenceEnd + 1);
  const space = cut.lastIndexOf(" ");
  return `${cut.slice(0, space > 0 ? space : cut.length).replace(/[\s,;:]+$/, "")}…`;
}

/** "29 Mar 2027" for a deadline still ahead, else null. */
export function inviteDeadline(raw: unknown, now = Date.now()): string | null {
  if (typeof raw !== "string") return null;
  const date = new Date(raw);
  if (Number.isNaN(date.getTime()) || date.getTime() <= now) return null;
  return date.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
}

export type InviteRole = "client" | "creative" | "collaborator";
export function inviteRole(row: { role?: string | null; agent_role?: string | null }): InviteRole {
  const role = row.agent_role || row.role;
  return role === "client" || role === "creative" ? role : "collaborator";
}

/** Same names as src/lib/workspaceConfigs.ts; "general" says nothing, so it is left out. */
export const PROJECT_TYPE_LABELS: Record<string, string> = {
  photo_shoot: "Photo shoot",
  video_shoot: "Video / film shoot",
  music_project: "Music project",
  fashion_show: "Fashion show",
  event_production: "Event production",
  commissioned_art: "Commissioned art",
  brand_collab: "Brand collab",
  dj_live_gig: "DJ / live gig",
  edit_job: "Editing job",
  content_series: "Content series",
};
