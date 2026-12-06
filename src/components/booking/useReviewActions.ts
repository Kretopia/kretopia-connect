import { useCallback } from "react";
import { BookingApiError, chooseCredit, submitReview, type GuestBooking } from "@/lib/booking/bookingPublicEndpoint";
import { readGuestToken } from "@/lib/booking/bookingSession";
import type { ReviewDraft } from "@/components/booking/ReviewPrompt";

const ENDED = "Your session has ended. Please verify your email again.";

/** The guest's review and credit answers. Each rejects with a sentence the guest can act on; a review is sent once (the database refuses a second). */
export function useReviewActions(handle: string, onBooking: (booking: GuestBooking) => void) {
  const review = useCallback(async (projectId: string, draft: ReviewDraft) => {
    const token = readGuestToken(handle);
    if (!token) throw new Error(ENDED);
    try { onBooking(await submitReview(handle, { token, projectId, rating: draft.rating, body: draft.body || undefined, consentToPublish: draft.consentToPublish })); }
    catch (e) { throw e instanceof BookingApiError ? new Error(e.message) : e; }
  }, [handle, onBooking]);
  const credit = useCallback(async (draftId: string, allow: boolean) => {
    const token = readGuestToken(handle);
    if (!token) throw new Error(ENDED);
    try { onBooking(await chooseCredit(handle, { token, draftId, allow })); }
    catch (e) { throw e instanceof BookingApiError ? new Error(e.message) : e; }
  }, [handle, onBooking]);
  return { review, credit };
}
