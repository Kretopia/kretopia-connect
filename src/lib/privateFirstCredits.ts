/**
 * Private-first credits: the rules, with no screen and no database. Every function takes a work and returns a new one, so the same rules
 * can later sit behind real endpoints. Anything here that says "who may" or "what is visible" is a PROPOSAL until the backend enforces it.
 */
import type { EvidenceState } from "@/lib/creditEvidence";

export type WorkStatus = "finished" | "in_development";
export type Intent = "showcase_only" | "collaboration" | "licensing" | "acquisition";
export type Ownership = "own" | "worked" | "unsure";
export type EvidenceKind = "link" | "file" | "note" | "studio";
export type SharePurpose = "pitch" | "application" | "review";
export type ShareExpiry = "24h" | "7d" | "30d";
export type ConfirmerRole = "organization" | "studio";
export type Audience = "me" | "public" | "named";

export interface EvidenceItem { id: string; kind: EvidenceKind; label: string; addedOn: string }
export interface NamedShare { id: string; email: string; purpose: SharePurpose; version: number; expiry: ShareExpiry; createdOn: string; expiresOn: string; revoked: boolean }
export interface Confirmation { by: string; role: ConfirmerRole; on: string; withdrawn: boolean }
export interface Dispute { reason: string; openedOn: string }
export interface HistoryEvent { on: string; text: string }

export interface PrivateWork {
  id: string;
  title: string;
  role: string;
  status: WorkStatus | null;
  intents: Intent[];
  ownership: Ownership | null;
  evidence: EvidenceItem[];
  version: number;
  savedOn: string;
  coSignRequested: boolean;
  creditOffer: { who: string; role: string } | null;
  share: NamedShare | null;
  published: boolean;
  confirmations: Confirmation[];
  dispute: Dispute | null;
  history: HistoryEvent[];
}

export const STATUS_LABEL: Record<WorkStatus, string> = { finished: "Finished", in_development: "In development" };
export const INTENT_LABEL: Record<Intent, string> = {
  showcase_only: "Showcase only",
  collaboration: "Open to collaboration",
  licensing: "Licensing enquiries",
  acquisition: "Acquisition enquiries",
};
export const OWNERSHIP_LABEL: Record<Ownership, string> = {
  own: "I own or co-own it",
  worked: "I worked on it, I do not own it",
  unsure: "Not sure yet",
};
export const EVIDENCE_KIND_LABEL: Record<EvidenceKind, string> = { link: "Link", file: "File", note: "Dated note", studio: "Studio project record" };
export const PURPOSE_LABEL: Record<SharePurpose, string> = { pitch: "Pitch", application: "Application", review: "Review" };
export const EXPIRY_LABEL: Record<ShareExpiry, string> = { "24h": "24 hours", "7d": "7 days", "30d": "30 days" };
const EXPIRY_MS: Record<ShareExpiry, number> = { "24h": 86_400_000, "7d": 7 * 86_400_000, "30d": 30 * 86_400_000 };

export type Result<T> = { ok: true; work: T } | { ok: false; error: "title_required" | "email_required" | "email_invalid" | "who_required" | "not_shared" };

let counter = 0;
const uid = (prefix: string) => `${prefix}-${Date.now().toString(36)}-${(counter++).toString(36)}`;
const iso = (d: Date) => d.toISOString();
const log = (work: PrivateWork, text: string, now: Date): PrivateWork => ({ ...work, history: [...work.history, { on: iso(now), text }] });

export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** A new work is private: no share, not published, nobody is told. The link, if given, is the first piece of evidence. */
export function createWork(input: { title: string; role: string; link?: string }, now: Date): Result<PrivateWork> {
  const title = input.title.trim();
  if (!title) return { ok: false, error: "title_required" };
  const evidence: EvidenceItem[] = input.link?.trim() ? [{ id: uid("ev"), kind: "link", label: input.link.trim(), addedOn: iso(now) }] : [];
  const work: PrivateWork = {
    id: uid("work"), title, role: input.role.trim(), status: null, intents: [], ownership: null, evidence, version: 1, savedOn: iso(now),
    coSignRequested: false, creditOffer: null, share: null, published: false, confirmations: [], dispute: null, history: [],
  };
  return { ok: true, work: log(work, "Version 1 saved", now) };
}

export function addEvidence(work: PrivateWork, kind: EvidenceKind, label: string, now: Date): PrivateWork {
  return log({ ...work, evidence: [...work.evidence, { id: uid("ev"), kind, label: label.trim() || EVIDENCE_KIND_LABEL[kind], addedOn: iso(now) }] }, `Evidence added: ${EVIDENCE_KIND_LABEL[kind]}`, now);
}

/** "Showcase only" excludes the other intents, and choosing another intent clears it. */
export function toggleIntent(intents: Intent[], intent: Intent): Intent[] {
  if (intent === "showcase_only") return intents.includes(intent) ? [] : [intent];
  const rest = intents.filter((i) => i !== "showcase_only");
  return rest.includes(intent) ? rest.filter((i) => i !== intent) : [...rest, intent];
}

export function setDetails(work: PrivateWork, patch: Partial<Pick<PrivateWork, "status" | "intents" | "ownership">>): PrivateWork {
  return { ...work, ...patch };
}

export function requestCoSign(work: PrivateWork, now: Date): PrivateWork {
  return work.coSignRequested ? work : log({ ...work, coSignRequested: true }, "Co-Sign requested", now);
}

/** Giving credit is an offer: the other person confirms or corrects it, and nothing is public until they accept. */
export function offerCredit(work: PrivateWork, who: string, role: string, now: Date): Result<PrivateWork> {
  if (!who.trim()) return { ok: false, error: "who_required" };
  const offer = { who: who.trim(), role: role.trim() || "a role they confirm" };
  return { ok: true, work: log({ ...work, creditOffer: offer }, `Credit offered to ${offer.who}`, now) };
}

/** Saving a change makes the next version. Earlier versions are kept, and a share keeps pointing at the version it was made for. */
export function saveNewVersion(work: PrivateWork, now: Date): PrivateWork {
  const version = work.version + 1;
  return log({ ...work, version, savedOn: iso(now) }, `Version ${version} saved`, now);
}

export function shareVersion(work: PrivateWork, input: { email: string; purpose: SharePurpose; expiry: ShareExpiry }, now: Date): Result<PrivateWork> {
  const email = input.email.trim();
  if (!email) return { ok: false, error: "email_required" };
  if (!EMAIL_RE.test(email)) return { ok: false, error: "email_invalid" };
  const share: NamedShare = { id: uid("share"), email, purpose: input.purpose, version: work.version, expiry: input.expiry, createdOn: iso(now), expiresOn: iso(new Date(now.getTime() + EXPIRY_MS[input.expiry])), revoked: false };
  return { ok: true, work: log({ ...work, share }, `Shared with ${email} · version ${work.version}`, now) };
}

export function revokeShare(work: PrivateWork, now: Date): Result<PrivateWork> {
  if (!work.share || work.share.revoked) return { ok: false, error: "not_shared" };
  return { ok: true, work: log({ ...work, share: { ...work.share, revoked: true } }, "Access revoked", now) };
}

export function setPublished(work: PrivateWork, published: boolean, now: Date): PrivateWork {
  return work.published === published ? work : log({ ...work, published }, published ? "Credit published" : "Credit unpublished", now);
}

export const isShareLive = (share: NamedShare | null, now: Date): boolean => !!share && !share.revoked && Date.parse(share.expiresOn) > now.getTime();

export type Visibility = "private" | "shared" | "public";
export function visibilityOf(work: PrivateWork, now: Date): Visibility {
  return work.published ? "public" : isShareLive(work.share, now) ? "shared" : "private";
}

/** A recipient's answer. Confirming is not ownership, editing or licensing: it only adds a dated, named confirmation. */
export function confirmCredit(work: PrivateWork, by: string, role: ConfirmerRole, now: Date): PrivateWork {
  const active = work.confirmations.filter((c) => !(c.by === by && c.role === role));
  return log({ ...work, confirmations: [...active, { by, role, on: iso(now), withdrawn: false }] }, `${role === "organization" ? "Confirmed" : "Co-signed"} by ${by}`, now);
}

export function withdrawConfirmation(work: PrivateWork, by: string, now: Date): PrivateWork {
  return log({ ...work, confirmations: work.confirmations.map((c) => (c.by === by ? { ...c, withdrawn: true } : c)) }, `Confirmation withdrawn by ${by}`, now);
}

/** PROPOSAL: a flag keeps the credit visible but marks it while it is reviewed. */
export function flagCredit(work: PrivateWork, reason: string, now: Date): PrivateWork {
  return log({ ...work, dispute: { reason, openedOn: iso(now) } }, "Credit flagged", now);
}

/** The strongest honest state for the badge. A flag does not change it: the dispute is shown beside it. */
export function evidenceStateOf(work: PrivateWork): EvidenceState {
  const live = work.confirmations.filter((c) => !c.withdrawn);
  if (live.some((c) => c.role === "organization")) return "organization_confirmed";
  if (live.some((c) => c.role === "studio")) return "co_signed";
  if (work.evidence.some((e) => e.kind === "link" || e.kind === "studio")) return "evidence_backed";
  return "claimed";
}

export function tagsOf(work: PrivateWork): string[] {
  return [...(work.status ? [STATUS_LABEL[work.status]] : []), ...work.intents.map((i) => INTENT_LABEL[i])];
}

/** What each audience may see of a work. "named" sees only the shared version; the public sees title, role and badge only. */
export function audienceView(work: PrivateWork, audience: Audience, now: Date): { visible: boolean; hiddenNote: string } {
  if (audience === "me") return { visible: true, hiddenNote: "Only you see the receipt, the evidence and the details." };
  if (audience === "public") return { visible: work.published, hiddenNote: "Hidden from visitors: ownership details, receipt, evidence and everything else on your private record." };
  return { visible: isShareLive(work.share, now), hiddenNote: "Not included: receipt and other works. Only this version, for the purpose you gave." };
}

/** A sample work for previews and tests. Fictional. */
export function sampleWork(now: Date): PrivateWork {
  const day = (n: number) => iso(new Date(now.getTime() - n * 86_400_000));
  return {
    id: "sample-tide-lines", title: "Tide Lines", role: "Lead track producer", status: "finished", intents: ["collaboration", "licensing"], ownership: "own",
    evidence: [
      { id: "ev-1", kind: "link", label: "Release page", addedOn: day(70) },
      { id: "ev-2", kind: "file", label: "Session files · WAV stems, 4 files", addedOn: day(110) },
    ],
    version: 2, savedOn: day(50), coSignRequested: true, creditOffer: null, share: null, published: false,
    confirmations: [{ by: "Jon Park", role: "studio", on: day(40), withdrawn: false }], dispute: null,
    history: [{ on: day(110), text: "Version 1 saved" }, { on: day(50), text: "Version 2 saved" }],
  };
}
