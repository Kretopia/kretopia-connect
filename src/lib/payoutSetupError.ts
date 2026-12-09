export interface PayoutSetupProblem {
  /** What happened, in words a creator can act on. */
  message: string;
  /** What the server said, when it said something specific. Shown small, never as the headline. */
  detail?: string;
}

const asRecord = (value: unknown): Record<string, unknown> | null => (typeof value === "object" && value !== null ? (value as Record<string, unknown>) : null);
const clip = (text: string) => (text.length > 220 ? `${text.slice(0, 217)}…` : text);

/**
 * Turns whatever the payout-setup call failed with into one readable problem. The Supabase client reports a server answer such
 * as "Stripe not configured" only as "Edge Function returned a non-2xx status code": the real reason sits in the response body,
 * which is read here so the person sees it instead of a generic notification.
 */
export async function describePayoutError(error: unknown, data?: unknown): Promise<PayoutSetupProblem> {
  const err = asRecord(error);
  let serverMessage: string | undefined;

  const fromBody = asRecord(data);
  if (fromBody) serverMessage = [fromBody.message, fromBody.error].find((v): v is string => typeof v === "string");

  const context = err ? (err.context as { clone?: () => { json: () => Promise<unknown> }; json?: () => Promise<unknown>; status?: number } | undefined) : undefined;
  let status = typeof context?.status === "number" ? context.status : undefined;
  if (!serverMessage && context) {
    try {
      const body = asRecord(await (context.clone ? context.clone().json() : context.json?.()));
      if (body) serverMessage = [body.message, body.error].find((v): v is string => typeof v === "string");
    } catch {
      // The body was not JSON: the status and the error's own name still say what kind of failure it was.
    }
  }

  const name = typeof err?.name === "string" ? err.name : "";
  const text = (serverMessage ?? (typeof err?.message === "string" ? err.message : "")).toLowerCase();
  if (typeof err?.status === "number") status = err.status;

  if (name === "FunctionsFetchError" || /failed to fetch|networkerror|load failed/.test(text)) {
    return { message: "We couldn't reach the payout service. Check your connection and try again." };
  }
  if (status === 401 || /not authenticated|jwt|unauthori[sz]ed/.test(text)) {
    return { message: "Your session has expired. Sign in again, then retry.", detail: serverMessage ? clip(serverMessage) : undefined };
  }
  if (status === 404 || /not found|not deployed/.test(text)) {
    return { message: "Payout setup isn't available on this server yet. Nothing was changed on your account." };
  }
  if (/stripe not configured|secret_key|not set|invalid stripe key/.test(text)) {
    return { message: "Payout setup isn't switched on yet: the payment provider isn't configured on this server. Nothing was changed on your account.", detail: serverMessage ? clip(serverMessage) : undefined };
  }
  if (/signed up for connect|connect/.test(text) && /account/.test(text)) {
    return { message: "The payment provider hasn't enabled payouts for this platform yet. Nothing was changed on your account.", detail: serverMessage ? clip(serverMessage) : undefined };
  }
  return { message: "Payout setup couldn't start. Try again in a moment.", detail: serverMessage ? clip(serverMessage) : undefined };
}
