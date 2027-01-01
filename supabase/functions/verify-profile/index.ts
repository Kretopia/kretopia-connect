import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { corsFor } from '../_shared/guard.ts';

// Closed. This function asked an AI model to score a profile, then wrote "pending", "flagged" or "rejected" on it with no human involved.
// Identity is decided by an admin (admin_verify_profile_identity), on a request the member makes (request_profile_verification).
// It stays deployed so that an older open page gets an answer. It reads nothing, calls no model and writes nothing.
serve((req) => {
  const headers = corsFor(req);
  if (req.method === "OPTIONS") return new Response(null, { headers });
  return new Response(JSON.stringify({ error: "This check is closed." }), { status: 410, headers: { ...headers, "Content-Type": "application/json" } });
});
