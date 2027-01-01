import { supabase } from "@/integrations/supabase/client";

/** Where the signed-in member's own request stands. The server decides it (my_verification_request); asking never grants anything. */
export type VerificationRequest =
  | { state: "none" | "approved" }
  | { state: "requested"; requestedAt: string | null }
  | { state: "declined"; reason: string | null };

const text = (value: unknown): string | null => (typeof value === "string" && value.trim() ? value.trim() : null);

/** An answer this version does not know is an error, never a state shown to the member. */
export function readVerificationRequest(answer: unknown): VerificationRequest {
  const row = (answer && typeof answer === "object" ? answer : {}) as Record<string, unknown>;
  switch (row.state) {
    case "none":
    case "approved":
      return { state: row.state };
    case "requested":
      return { state: "requested", requestedAt: text(row.requested_at) };
    case "declined":
      return { state: "declined", reason: text(row.reason) };
    default:
      throw new Error("Unexpected verification answer");
  }
}

async function call(name: "my_verification_request" | "request_profile_verification"): Promise<VerificationRequest> {
  const { data, error } = await supabase.rpc(name);
  if (error) throw error;
  return readVerificationRequest(data);
}

export const fetchVerificationRequest = () => call("my_verification_request");

/** Files the request, or returns the one already open. */
export const sendVerificationRequest = () => call("request_profile_verification");
