// Two unsubscribe pages exist: /unsubscribe (per-category preferences, token from notification_preferences) and /email-unsubscribe (whole address,
// token from email_unsubscribe_tokens). App emails link to /unsubscribe with the address token, so a token the category page does not know must be
// handed over to the other page rather than reported as an invalid link.

/** True when the category function answered "no such token" (HTTP 404), the only answer that means "try the address page". Other failures stay errors. */
export function shouldTryAddressUnsubscribe(err: unknown): boolean {
  const status = (err as { context?: { status?: unknown } } | null)?.context?.status;
  return status === 404;
}
