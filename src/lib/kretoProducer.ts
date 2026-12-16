import { firstAction } from "@/lib/firstAction";
import { nextUsefulMove, passportUsable, type MoveInput } from "@/lib/passport/nextUsefulMove";
import type { PrimaryIntent } from "@/lib/intents";

/**
 * Kreto as Executive Producer, slice C2: what is waiting for this person, and the ONE next move that follows from it.
 *
 * Deterministic and model-free: a fixed order over real fields, each move a plain sentence filled from them, so it cannot invent a
 * deadline, an amount or a person. Every move names a destination where it can be reviewed; Kreto never acts on a move. A signal that
 * could not be read is `null` (unknown), and unknown is never treated as "none waiting" in the words: it simply offers nothing.
 */

export type ProducerKind = "cosign_to_answer" | "enquiry_to_answer" | "session_soon" | "passport_gap" | "intent_step" | "ask_cosign";

export interface ProducerSignals {
  /** Co-Sign requests other people sent this person and that wait for their answer, with the link that opens the first. */
  cosign: { waiting: number; openHref: string | null } | null;
  /** Booking enquiries nobody has answered yet. */
  enquiries: number | null;
  /** The next booking session, when there is one. */
  nextSession: { startAt: string; title: string } | null;
  passport: { profile: MoveInput["profile"]; creditCount: number; cosignStates: readonly string[] } | null;
  intents: readonly PrimaryIntent[] | null;
}

export interface ProducerMove {
  kind: ProducerKind;
  /** One sentence: what is true and what to do. */
  sentence: string;
  /** Where the person reviews and does it. */
  to: string;
  cta: string;
  /** When set, Kreto can draft it on request (a seed for the chat). The draft is theirs to edit; nothing is sent. */
  draftPrompt?: string;
}

/** A session this close is worth a look before it starts. */
export const SESSION_SOON_MS = 48 * 3_600_000;

const plural = (n: number, one: string, many: string) => (n === 1 ? one : many);

export function pickProducerMove(s: ProducerSignals, now: number = Date.now()): ProducerMove | null {
  // 1. Someone is waiting for the person's answer: another person's time comes first.
  if (s.cosign && s.cosign.waiting > 0 && s.cosign.openHref) {
    return {
      kind: "cosign_to_answer",
      sentence: s.cosign.waiting === 1
        ? "A collaborator asked you to confirm a credit. Read it and answer when you are ready."
        : `${s.cosign.waiting} collaborators asked you to confirm a credit. Read them and answer when you are ready.`,
      to: s.cosign.openHref,
      cta: "Open the request",
    };
  }
  // 2. A client is waiting for a reply.
  if (s.enquiries && s.enquiries > 0) {
    return {
      kind: "enquiry_to_answer",
      sentence: `${s.enquiries} booking ${plural(s.enquiries, "enquiry has", "enquiries have")} not been answered yet.`,
      to: "/manage/bookings",
      cta: "Open bookings",
      draftPrompt: "Draft a reply to my newest booking enquiry.",
    };
  }
  // 3. A session starts soon.
  if (s.nextSession) {
    const start = Date.parse(s.nextSession.startAt);
    if (Number.isFinite(start) && start > now && start - now <= SESSION_SOON_MS) {
      const day = new Date(start).toLocaleDateString(undefined, { weekday: "long" });
      const time = new Date(start).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });
      return { kind: "session_soon", sentence: `"${s.nextSession.title}" starts ${day} at ${time}. Check the details before then.`, to: "/manage/bookings", cta: "Open bookings" };
    }
  }
  // 4. The Passport basics, then proof, come before anything aspirational.
  if (s.passport) {
    const m = nextUsefulMove({ profile: s.passport.profile, creditCount: s.passport.creditCount, cosignStates: s.passport.cosignStates });
    if (m && (m.id === "finish_passport" || m.id === "add_proof")) {
      const noBio = !s.passport.profile?.bio?.trim();
      return {
        kind: "passport_gap",
        sentence: m.id === "finish_passport" ? "Your Passport is missing basics: a name, a role and a short bio make it usable." : "Your Passport has no credit yet. A credit is proof of work you did.",
        to: m.to,
        cta: m.cta,
        ...(m.id === "finish_passport" && noBio ? { draftPrompt: "Help me write a short bio for my Passport." } : {}),
      };
    }
    // 5. What the person said they are here for.
    if (s.intents && s.intents.length > 0 && passportUsable(s.passport.profile)) {
      const a = firstAction({ profile: s.passport.profile, creditCount: s.passport.creditCount, intents: s.intents });
      return { kind: "intent_step", sentence: a.why, to: a.to, cta: a.cta };
    }
    // 6. Otherwise the proof loop.
    if (m && m.id === "request_cosign") return { kind: "ask_cosign", sentence: "You have credits that nobody has confirmed yet. Ask a collaborator; you choose who, and nothing is sent until you do.", to: m.to, cta: m.cta };
  }
  return null;
}

/** "Not now" hides the move for a day, in this browser only; a hidden move is skipped, never replaced by a louder one. */
export const PRODUCER_HIDE_MS = 24 * 3_600_000;
export type HiddenProducer = Partial<Record<ProducerKind, number>>;
export const isHidden = (hidden: HiddenProducer, kind: ProducerKind, now: number = Date.now()): boolean => (hidden[kind] ?? 0) > now;
