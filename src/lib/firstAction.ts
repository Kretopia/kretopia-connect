// The one action offered right after onboarding saves a Passport (docs/product/ONBOARDING_V2.md, slice 4; V2.1 step 08).
// Deterministic, from real state only: no model, no score, no invented match. A destination is opened, never performed:
// each one has its own gates (applying follows the opportunity's rules, funding and hiring have their own flows).
//
// Order: a Passport that is not yet usable comes first; then the person's own stated goal, if they gave one (the first of
// their intents); without a goal, the first credit, then asking a collaborator to confirm it. A return destination carried
// through sign-up (a Co-Sign request, an invitation, an opportunity) is handled before this card ever shows.

import { ROUTES } from "@/lib/routes";
import { passportUsable } from "@/lib/passport/nextUsefulMove";
import type { PrimaryIntent } from "@/lib/intents";

export type FirstActionId = "finish_passport" | "browse_scout" | "find_people" | "post_opportunity" | "explore_fund" | "open_studio" | "add_credit" | "ask_cosign";

export interface FirstAction {
  id: FirstActionId;
  why: string;
  to: string;
  cta: string;
}

export interface FirstActionInput {
  profile: { full_name?: string | null; role?: string | null; bio?: string | null } | null;
  creditCount: number;
  intents: readonly PrimaryIntent[];
}

const BY_INTENT: Record<PrimaryIntent, FirstAction> = {
  gigs: { id: "browse_scout", why: "Scout lists opportunities that fit your role. Applying follows each opportunity's own rules, and you can apply without any credit yet.", to: ROUTES.scout, cta: "Browse opportunities" },
  collaborate: { id: "find_people", why: "See who is on Kretopia and connect with the people you would like to work with.", to: "/discover", cta: "Find people" },
  hire: { id: "post_opportunity", why: "Describe what you need. You review it before it is posted.", to: "/post-opportunity", cta: "Post an opportunity" },
  fund: { id: "explore_fund", why: "See how a campaign works before you start one.", to: "/fund", cta: "See how funding works" },
  manage: { id: "open_studio", why: "Studio is where projects, files and invoices live. Start one when you are ready.", to: ROUTES.studio, cta: "Open Studio" },
};

export function firstAction(input: FirstActionInput): FirstAction {
  if (!passportUsable(input.profile)) {
    return { id: "finish_passport", why: "Your name, role and a short bio make your Passport something other people can understand.", to: "/profile?edit=true", cta: "Finish your basics" };
  }
  const goal = input.intents[0];
  if (goal && BY_INTENT[goal]) return BY_INTENT[goal];
  if (input.creditCount === 0) {
    return { id: "add_credit", why: "A credit is a piece of work you did. Add it by hand or from a link. It is marked as yours until someone confirms it.", to: "/profile?add=credit", cta: "Add your first credit" };
  }
  return { id: "ask_cosign", why: "Someone who worked with you can confirm a credit. You choose who, and nothing is sent until you do.", to: "/credits?action=co_sign", cta: "Choose a credit" };
}
