// The things a person in a Stage is told about, in plain words: that they are in, and every change to the host or the Stage's details.
// Pure: the room reads the Stage's row, this decides what changed and what to say.

export interface StageDetails {
  hostUserId: string | null;
  title: string;
  vibeTag: string | null;
  mode: string | null;
  format: string | null;
}

export interface StageNotice { key: string; title: string; description: string }

const FORMAT_WORDS: Record<string, string> = { open_1to1: "a one-to-one Stage", open_group: "an open group Stage", audience: "an Audience Stage" };

export function welcomeNotice(input: { title: string; viewerOnly: boolean; isHost: boolean }): StageNotice {
  if (input.isHost) return { key: "welcome", title: "Your Stage is live", description: `“${input.title}” is open. People can walk on from the Stage list and from the link.` };
  if (input.viewerOnly) return { key: "welcome", title: "You're in. Enjoy the show", description: `Congratulations on joining “${input.title}”. You're watching live: sit back, the host and performers can be heard and seen. If the host records, a red REC badge shows while it is on.` };
  return { key: "welcome", title: "You're in!", description: `Congratulations on walking on to “${input.title}”. You start muted: raise your hand if you'd like to speak. If the host records, a red REC badge shows while it is on.` };
}

/** What changed between two reads of the Stage's row, one notice per change, host first. `hostName` is who the new host is, when known. */
export function detailNotices(prev: StageDetails, next: StageDetails, hostName?: string | null): StageNotice[] {
  const out: StageNotice[] = [];
  if (prev.hostUserId !== next.hostUserId && next.hostUserId) {
    out.push({ key: `host:${next.hostUserId}`, title: "New host", description: `${hostName?.trim() || "Someone new"} is now hosting “${next.title}”.` });
  }
  if (prev.title !== next.title) out.push({ key: `title:${next.title}`, title: "Stage renamed", description: `“${prev.title}” is now “${next.title}”.` });
  if (prev.mode !== next.mode && next.mode) {
    out.push({ key: `mode:${next.mode}`, title: next.mode === "video" ? "Video is on" : "Audio only", description: next.mode === "video" ? "This Stage now runs with video." : "This Stage is now audio only." });
  }
  if (prev.format !== next.format && next.format) {
    out.push({ key: `format:${next.format}`, title: "Stage format changed", description: `This is now ${FORMAT_WORDS[next.format] ?? "a different kind of Stage"}.` });
  }
  if ((prev.vibeTag ?? "") !== (next.vibeTag ?? "") && next.vibeTag) {
    out.push({ key: `vibe:${next.vibeTag}`, title: "Vibe updated", description: `The vibe is now “${next.vibeTag}”.` });
  }
  return out;
}
