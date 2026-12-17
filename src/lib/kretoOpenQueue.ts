/**
 * Every Kreto entry point (the mascot, Pitch, Scout, Passport, Studio...) asks the one assistant to open with
 * `window.dispatchEvent(new CustomEvent("thrive-copilot:open", { detail }))`. The assistant (ThriveAgentFab) is loaded lazily, so a request made
 * before it has mounted -- a click right after the page loads, or "Pitch" navigating and asking in the same breath -- found no listener and
 * was lost. This module listens from the moment the app starts, keeps the latest request, and hands it over exactly once when the assistant
 * mounts. A request the assistant already handled live is cleared, so it is never delivered twice.
 */
export interface KretoOpenDetail {
  prompt?: string;
  mode?: "plan" | "chat" | "voice";
  context?: Record<string, unknown>;
  /** Only the mascot sets this: a click on it while Kreto is open puts Kreto away. */
  toggle?: boolean;
}

const EVENT = "thrive-copilot:open";
/** A request older than this is stale: the person has moved on. */
export const PENDING_MAX_AGE_MS = 30_000;

let pending: { detail: KretoOpenDetail; at: number } | null = null;

if (typeof window !== "undefined") {
  window.addEventListener(EVENT, (e) => {
    pending = { detail: ((e as CustomEvent).detail ?? {}) as KretoOpenDetail, at: Date.now() };
  });
}

/** The assistant has dealt with the request(s) it was listening for. */
export function clearPendingKretoOpen(): void {
  pending = null;
}

/** The request made before the assistant was ready, once; null when there is none or it has gone stale. */
export function takePendingKretoOpen(now: number = Date.now()): KretoOpenDetail | null {
  const taken = pending;
  pending = null;
  return taken && now - taken.at <= PENDING_MAX_AGE_MS ? taken.detail : null;
}
