import { ROUTES } from "@/lib/routes";

/**
 * Switching between the personal and the company account must never leave the previous account's private data on screen, and should not
 * throw the person out of where they were when that place exists in both modes.
 */

// Places that exist, with the same address, for a personal and a company account. Anything else falls back to Studio, which both have.
const SHARED_PREFIXES = [ROUTES.studio, "/opportunities", "/opportunity-dashboard", "/match", "/inbox", "/messages", "/settings", ROUTES.krepay, "/kreto"];

/** Where the person is after the switch: the same place when both modes have it, otherwise Studio. */
export function routeAfterAccountSwitch(pathname: string): string {
  if (pathname === "/") return "/";
  const shared = SHARED_PREFIXES.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`));
  // A page about one specific record (a project, a job) may not belong to the other mode: only the section's own page is kept.
  const isRecordPage = /\/[0-9a-f]{8}-[0-9a-f]{4}-/i.test(pathname);
  return shared && !isRecordPage ? pathname : ROUTES.studio;
}

// The account-mode query is published by the switch itself; dropping it would flash the old mode back.
const KEPT_QUERY_ROOTS = new Set(["account-tone"]);

/** True for cached data that belongs to the mode being left and must be fetched again for the new one. */
export function isModeScopedQuery(queryKey: readonly unknown[]): boolean {
  return !KEPT_QUERY_ROOTS.has(String(queryKey[0]));
}
