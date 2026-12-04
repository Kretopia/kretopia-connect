/**
 * What to tell someone whose post was refused. The database states its two posting limits in plain words meant for the member
 * ("Monthly opportunity posting limit reached (3/3). Upgrade to post more this month."); anything else stays generic so no internal
 * detail reaches the screen.
 */
export const GENERIC_POST_FAILURE = "Something went wrong. Please try again.";

export function postFailureMessage(error: unknown): string {
  const message = typeof error === "object" && error !== null && "message" in error ? (error as { message: unknown }).message : null;
  return typeof message === "string" && /^(monthly|active) opportunity (posting )?limit reached/i.test(message.trim()) ? message.trim() : GENERIC_POST_FAILURE;
}
