import { stageJoinPath as stageJoinPathBase, type StageLinkState } from "@/lib/stageLinkState";

// What the live area of /see-awards shows. The stage is the primary experience, YouTube the backup, and "starting soon" the calm
// default. "Ended" is said ONLY when the stage row itself says the host ended it: loading, signed-out (the stage list is readable by
// members only), errors and offline are all "unknown", and unknown never reads as ended.

export type StageState = StageLinkState | "unknown";

export type LiveView =
  | { kind: "stage_live" }
  | { kind: "youtube"; videoId: string }
  | { kind: "stage_ended" }
  | { kind: "starting_soon" };

export function seeAwardsLiveView(input: { stageState: StageState; youtubeId: string | null }): LiveView {
  if (input.stageState === "live") return { kind: "stage_live" };
  if (input.youtubeId) return { kind: "youtube", videoId: input.youtubeId };
  if (input.stageState === "ended") return { kind: "stage_ended" };
  return { kind: "starting_soon" };
}

export const youtubeEmbedUrl = (videoId: string) => `https://www.youtube-nocookie.com/embed/${videoId}?rel=0&modestbranding=1`;

/** Where "Join the SoundStage" goes: the existing deep link as a viewer; signed-out visitors sign in or up first and come back to it. */
export const stageJoinPath = (stageId: string) => stageJoinPathBase(stageId, true);
