import { useCallback } from "react";
import { BookingApiError, submitClaim, type GuestBooking } from "@/lib/booking/bookingPublicEndpoint";
import { attemptKey, forgetAttempt, readGuestToken } from "@/lib/booking/bookingSession";
import { readProof } from "@/lib/booking/claimFile";
import type { ClaimDraft } from "@/components/booking/BookingSummaryCard";

/** Sends a guest's "I have paid" with a stable idempotency key (a retry after a dropped connection is the same claim), then hands back the fresh booking. */
export function useClaimSubmit(handle: string, onBooking: (booking: GuestBooking) => void) {
  return useCallback(async (requestId: string, draft: ClaimDraft) => {
    const token = readGuestToken(handle);
    if (!token) throw new Error("Your session has ended. Please verify your email again.");
    const what = `claim:${requestId}:${draft.amountIdr}:${draft.reference}:${draft.file ? `${draft.file.name}:${draft.file.size}` : ""}`;
    try {
      const proof = draft.file ? await readProof(draft.file) : undefined;
      const booking = await submitClaim(handle, { token, requestId, amountIdr: draft.amountIdr, method: draft.method, reference: draft.reference || undefined, paidAtIso: draft.paidAtIso, proof, idempotencyKey: attemptKey(handle, what) });
      forgetAttempt(handle, what);
      onBooking(booking);
    } catch (e) {
      if (e instanceof BookingApiError) throw new Error(e.message);
      throw e;
    }
  }, [handle, onBooking]);
}
