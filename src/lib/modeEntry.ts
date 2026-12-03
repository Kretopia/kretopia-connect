import { SCOUT_PATH } from "@/lib/opportunityRoutes";
import type { AccountTone } from "@/hooks/useAccountTone";

/**
 * The two doors into work on Kretopia, said once: a creator FINDS work (Scout), a company HIRES a creative (Talent finder, or posts a gig).
 * Every surface that names the mode or its entry point reads this, so the words cannot drift between the nav, Today and the account switch.
 */
export interface ModeEntry {
  /** The mode, as the member sees it. */
  modeLabel: "Creator mode" | "Company mode";
  /** What they are probably here for, as a question. */
  question: string;
  /** One line on what the door opens. */
  body: string;
  primary: { label: string; to: string };
  secondary?: { label: string; to: string };
  /** How to reach the other door: the switch, not a second dashboard. */
  switchHint: string;
}

export const MODE_ENTRY: Record<AccountTone, ModeEntry> = {
  creative: {
    modeLabel: "Creator mode",
    question: "Looking for work?",
    body: "Scout finds gigs that fit your Passport, from real job boards.",
    primary: { label: "Find work", to: SCOUT_PATH },
    secondary: { label: "Match with creatives", to: "/match" },
    switchHint: "To hire a creative instead, switch to Company / Brand in your menu.",
  },
  business: {
    modeLabel: "Company mode",
    question: "Need a creative?",
    body: "Search verified creatives, or post a gig and let the right people come to you.",
    primary: { label: "Hire talent", to: "/talent-finder" },
    secondary: { label: "Post a gig", to: "/post-opportunity" },
    switchHint: "To look for work yourself, switch to Personal Creator in your menu.",
  },
};
