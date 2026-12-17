import { logKretoEvent, type KretoEventSurface } from "@/lib/kretoProducerEvents";

/**
 * Usefulness events for the drafts Kreto writes for the person to edit (docs/ux/PROPOSALS.md P9): drafted, edited, accepted.
 * Only enumerated values and one number leave the browser: whether the draft was changed and how much (0 = as drafted, 1 = rewritten).
 * The text is compared here and never sent. A text the person wrote by hand, with no Kreto draft behind it, records nothing.
 *
 * "Accepted" is the moment the person uses the draft: copies an application, or sends the collaboration request that carries the brief.
 * Everything is fire-and-forget: a missing function, a failed call or a refused one never reaches the screen.
 */
export type DraftKind = "application_draft" | "collab_brief_draft";

interface Snapshot { original: string; surface: KretoEventSurface; editedLogged: boolean }
const drafts = new Map<DraftKind, Snapshot>();
/** Test hook. */
export const resetDraftEvents = () => drafts.clear();

const words = (t: string) => t.trim().toLowerCase().split(/\s+/).filter(Boolean);

/** How much of the draft was rewritten: word-level edit distance over the longer text, 0 to 1. Capped input keeps it cheap. */
export function editRatio(original: string, current: string): number {
  const a = words(original).slice(0, 800);
  const b = words(current).slice(0, 800);
  if (a.length === 0 && b.length === 0) return 0;
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) row[j] = Math.min(prev[j] + 1, row[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = row;
  }
  return Math.min(1, prev[b.length] / Math.max(a.length, b.length));
}

/** Kreto produced a draft. A redraft replaces the earlier one. */
export function noteDrafted(kind: DraftKind, surface: KretoEventSurface, text: string): void {
  drafts.set(kind, { original: text, surface, editedLogged: false });
  void logKretoEvent(kind, "drafted", surface);
}

/** The person changed the draft: logged once per draft. */
export function noteEdited(kind: DraftKind, current: string): void {
  const d = drafts.get(kind);
  if (!d || d.editedLogged || current === d.original) return;
  d.editedLogged = true;
  void logKretoEvent(kind, "edited", d.surface, { draftChanged: true });
}

/** The person used the draft. Counted once, then the snapshot is spent. */
export function noteUsed(kind: DraftKind, current: string): void {
  const d = drafts.get(kind);
  if (!d || !current.trim()) return;
  drafts.delete(kind);
  const ratio = editRatio(d.original, current);
  void logKretoEvent(kind, "accepted", d.surface, { draftChanged: ratio > 0, editRatio: ratio });
}
