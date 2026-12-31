import type { KretopiaIconName } from "@/components/pricing/KretopiaIcon";

/** The arrangements a Flow can take. Pick by the shape of the story, not by looks. */
export type FlowLayout =
  | "alternating" /* 4 to 8 steps told along a central axis: the long "how it works" */
  | "horizontal" /* 3 to 5 steps in a row that stacks on a phone */
  | "vertical" /* any steps in one narrow column: phone first */
  | "loop" /* a hub and up to five spaces around it: things that feed each other, with no fixed order */
  | "matrix" /* many nodes in a grid: a site map or a set of pathways */
  | "columns" /* 2 to 4 steps as cards that carry their text */
  | "table" /* each step beside what the visitor does and what the page does */
  | "compact"; /* one slim row per step, with the access level (Public or Account) */

export type FlowAccess = "public" | "account";

export interface FlowStep {
  id: string;
  /** The official Kretopia set, mono. */
  icon: KretopiaIconName;
  title: string;
  /** One short line under the title. */
  summary: string;
  /** What the visitor does at this step. */
  action?: string;
  /** What the page does, or what comes out of the step. */
  outcome?: string;
  /** Used by the "compact" layout and shown in the detail. */
  access?: FlowAccess;
}
