import { useCallback, useEffect, useRef, useState } from "react";
import { BookingApiError, startVerification, verifyCode } from "@/lib/booking/bookingPublicEndpoint";
import { maskEmail, storeGuestToken } from "@/lib/booking/bookingSession";

export type VerificationPhase = "idle" | "sending" | "code" | "verifying";
const RESEND_AFTER_SECONDS = 30;

/** Proving an email address to one professional: ask for a code, then confirm it. The session token is stored for the next visit. */
export function useGuestVerification(handle: string) {
  const [phase, setPhase] = useState<VerificationPhase>("idle");
  const [error, setError] = useState<string | null>(null);
  const [email, setEmail] = useState("");
  const [cooldown, setCooldown] = useState(0);
  const challenge = useRef<string | null>(null);
  const lastName = useRef("");

  useEffect(() => {
    if (cooldown <= 0) return;
    const id = window.setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => window.clearTimeout(id);
  }, [cooldown]);

  const start = useCallback(async (name: string, address: string): Promise<boolean> => {
    setError(null); setPhase("sending");
    try {
      const r = await startVerification(handle, address, name);
      challenge.current = r.challenge_id; lastName.current = name; setEmail(address.trim().toLowerCase());
      setCooldown(RESEND_AFTER_SECONDS); setPhase("code");
      return true;
    } catch (e) {
      setError(e instanceof BookingApiError ? e.message : "Something went wrong. Please try again.");
      setPhase("idle");
      return false;
    }
  }, [handle]);

  const submit = useCallback(async (code: string): Promise<string | null> => {
    if (!challenge.current) return null;
    setError(null); setPhase("verifying");
    try {
      const r = await verifyCode(handle, challenge.current, code);
      storeGuestToken(handle, r.token, r.expires_at, maskEmail(email));
      setPhase("idle");
      return r.token;
    } catch (e) {
      setError(e instanceof BookingApiError ? e.message : "Something went wrong. Please try again.");
      setPhase("code");
      return null;
    }
  }, [handle, email]);

  const resend = useCallback(() => (cooldown > 0 ? Promise.resolve(false) : start(lastName.current, email)), [cooldown, email, start]);
  const reset = useCallback(() => { challenge.current = null; setPhase("idle"); setError(null); setCooldown(0); }, []);

  return { phase, error, email, cooldown, start, submit, resend, reset };
}
