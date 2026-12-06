import { useState } from "react";
import { Star } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { KretopiaSpinner } from "@/components/brand/KretopiaLoader";
import type { GuestCreditRequest, GuestReview } from "@/lib/booking/bookingPublicEndpoint";

export interface ReviewDraft { rating: number; body: string; consentToPublish: boolean }

/** Five stars as buttons: reachable by keyboard, announced as a group with the chosen value. */
export function StarRating({ value, onChange, label = "Rating" }: { value: number; onChange?: (n: number) => void; label?: string }) {
  return (
    <div role={onChange ? "radiogroup" : "img"} aria-label={onChange ? label : `${value} out of 5`} className="inline-flex gap-0.5">
      {[1, 2, 3, 4, 5].map((n) => {
        const on = n <= value;
        const star = <Star className={`h-6 w-6 ${on ? "fill-current text-foreground" : "text-muted-foreground"}`} aria-hidden="true" />;
        return onChange
          ? <button key={n} type="button" role="radio" aria-checked={value === n} aria-label={`${n} out of 5`} className="flex h-11 w-9 items-center justify-center rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" onClick={() => onChange(n)}>{star}</button>
          : <span key={n}>{star}</span>;
      })}
    </div>
  );
}

/** Asks for a review once the professional has invited one. What was sent is shown back, with whether it is public yet. */
export function ReviewPrompt({ review, projectId, ownerName, onReview }: { review: GuestReview; projectId: string; ownerName: string; onReview?: (projectId: string, draft: ReviewDraft) => Promise<void> }) {
  const [rating, setRating] = useState(0);
  const [body, setBody] = useState("");
  const [consent, setConsent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  if (review.submitted) {
    const s = review.submitted;
    return (
      <div role="status" className="space-y-1 rounded-md border border-border bg-secondary p-3 text-sm text-foreground">
        <div className="flex items-center gap-2"><StarRating value={s.rating} /><span className="font-medium">Thanks for your review.</span></div>
        <p className="text-muted-foreground">{s.status === "published" ? "It is shown on the Passport." : s.consent_to_publish ? `${ownerName} may choose to show it on their Passport.` : `It stays private. Only ${ownerName} can read it.`}</p>
      </div>
    );
  }
  if (!review.invited || !onReview) return null;
  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (rating < 1) { setError("Choose a rating from 1 to 5."); return; }
    setError(null); setBusy(true);
    try { await onReview(projectId, { rating, body: body.trim(), consentToPublish: consent }); }
    catch (e) { setError(e instanceof Error ? e.message : "Something went wrong. Please try again."); }
    finally { setBusy(false); }
  };
  const id = `review-${projectId}`;
  return (
    <form onSubmit={(e) => void submit(e)} className="space-y-3 rounded-md border border-border bg-secondary p-3" noValidate>
      <h4 className="text-sm font-semibold text-foreground">How was it with {ownerName}?</h4>
      <StarRating value={rating} onChange={setRating} />
      <div className="space-y-1.5"><Label htmlFor={`${id}-body`}>Your review (optional)</Label><Textarea id={`${id}-body`} rows={3} maxLength={2000} value={body} onChange={(e) => setBody(e.target.value)} /></div>
      <div className="flex items-start gap-2">
        <Checkbox id={`${id}-consent`} checked={consent} onCheckedChange={(v) => setConsent(v === true)} className="mt-0.5" />
        <Label htmlFor={`${id}-consent`} className="text-sm font-normal leading-snug text-foreground">{ownerName} may show my review on their Passport, with my first name and the first letter of my last name.</Label>
      </div>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <Button type="submit" variant="hero" className="min-h-11" disabled={busy}>{busy ? <><KretopiaSpinner className="h-4 w-4" /> Sending…</> : "Send review"}</Button>
    </form>
  );
}

/** A separate yes or no for being credited. Saying no withdraws the request. */
export function CreditPrompt({ request, ownerName, onChoose }: { request: GuestCreditRequest; ownerName: string; onChoose?: (draftId: string, allow: boolean) => Promise<void> }) {
  const [busy, setBusy] = useState<"yes" | "no" | null>(null);
  const [error, setError] = useState<string | null>(null);
  if (request.allowed) return <p role="status" className="rounded-md border border-border bg-secondary p-3 text-sm text-foreground">You allowed this credit: “{request.caption}”.</p>;
  if (!onChoose) return null;
  const choose = async (allow: boolean) => {
    setError(null); setBusy(allow ? "yes" : "no");
    try { await onChoose(request.id, allow); }
    catch (e) { setError(e instanceof Error ? e.message : "Something went wrong. Please try again."); }
    finally { setBusy(null); }
  };
  return (
    <div className="space-y-2 rounded-md border border-border bg-secondary p-3">
      <h4 className="text-sm font-semibold text-foreground">Credit on {ownerName}'s Passport?</h4>
      <p className="text-sm text-foreground">“{request.caption}”</p>
      <p className="text-xs text-muted-foreground">This is only about the credit line. Your review is a separate choice, and saying no changes nothing about your booking.</p>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <div className="flex gap-2">
        <Button type="button" variant="outline" className="min-h-11" disabled={busy !== null} onClick={() => void choose(true)}>{busy === "yes" ? <KretopiaSpinner className="h-4 w-4" /> : "Yes, credit me"}</Button>
        <Button type="button" variant="ghost" className="min-h-11" disabled={busy !== null} onClick={() => void choose(false)}>{busy === "no" ? <KretopiaSpinner className="h-4 w-4" /> : "No thanks"}</Button>
      </div>
    </div>
  );
}
