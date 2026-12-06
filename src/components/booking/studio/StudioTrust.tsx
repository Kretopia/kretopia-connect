import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { KretopiaLoader, KretopiaSpinner } from "@/components/brand/KretopiaLoader";
import { StarRating } from "@/components/booking/ReviewPrompt";
import { addCreditDraft, describeStudioError, fetchTrust, inviteReview, publishCredit, setReviewStatus, type FinishedWork, type TrustCredit, type TrustReview } from "@/lib/booking/bookingStudioApi";

const REVIEW_STATE: Record<TrustReview["status"], string> = { submitted: "Waiting for you", published: "Shown on your Passport", hidden: "Hidden" };

function ReviewRow({ review, ownerId, onChanged }: { review: TrustReview; ownerId: string; onChanged: () => void }) {
  const change = useMutation({
    mutationFn: (status: "published" | "hidden") => setReviewStatus(ownerId, review.id, status),
    onSuccess: (_d, status) => { toast.success(status === "published" ? "Review is now shown." : "Review hidden."); onChanged(); },
    onError: (e) => toast.error(describeStudioError(e)),
  });
  return (
    <li className="space-y-2 rounded-md border border-border bg-card p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2"><StarRating value={review.rating} /><span className="text-sm font-medium text-foreground">{review.client_name ?? "A client"}</span></div>
        <Badge variant="outline">{REVIEW_STATE[review.status]}</Badge>
      </div>
      <p className="text-xs text-muted-foreground">{review.title}</p>
      {review.body && <p className="whitespace-pre-line break-words text-sm text-foreground">{review.body}</p>}
      {!review.consent_to_publish && <p className="text-xs text-muted-foreground">This client didn't allow their review to be shown, so it stays private.</p>}
      <div className="flex gap-2">
        {review.status !== "published" && review.consent_to_publish && <Button type="button" variant="outline" className="min-h-11" disabled={change.isPending} onClick={() => change.mutate("published")}>{change.isPending ? <KretopiaSpinner className="h-4 w-4" /> : "Show on my Passport"}</Button>}
        {review.status === "published" && <Button type="button" variant="ghost" className="min-h-11" disabled={change.isPending} onClick={() => change.mutate("hidden")}>{change.isPending ? <KretopiaSpinner className="h-4 w-4" /> : "Hide"}</Button>}
      </div>
    </li>
  );
}

function FinishedRow({ work, ownerId, onChanged }: { work: FinishedWork; ownerId: string; onChanged: () => void }) {
  const [caption, setCaption] = useState("");
  const [asking, setAsking] = useState(false);
  const invite = useMutation({ mutationFn: () => inviteReview(ownerId, work.project_id), onSuccess: () => { toast.success("Your client can now leave a review."); onChanged(); }, onError: (e) => toast.error(describeStudioError(e)) });
  const credit = useMutation({
    mutationFn: () => addCreditDraft(ownerId, work.project_id, caption.trim()),
    onSuccess: () => { toast.success("Credit request sent to your client."); setAsking(false); setCaption(""); onChanged(); },
    onError: (e) => toast.error(describeStudioError(e)),
  });
  const id = `credit-${work.project_id}`;
  return (
    <li className="space-y-2 rounded-md border border-border bg-card p-3">
      <div><p className="text-sm font-medium text-foreground">{work.title}</p><p className="text-xs text-muted-foreground">{work.client_name ?? "Client"}</p></div>
      <div className="flex flex-wrap gap-2">
        {work.has_review ? <Badge variant="outline">Review received</Badge> : work.review_invited ? <Badge variant="outline">Review requested</Badge>
          : <Button type="button" variant="outline" className="min-h-11" disabled={invite.isPending} onClick={() => invite.mutate()}>{invite.isPending ? <KretopiaSpinner className="h-4 w-4" /> : "Ask for a review"}</Button>}
        {work.has_credit ? <Badge variant="outline">Credit requested</Badge> : !asking && <Button type="button" variant="ghost" className="min-h-11" onClick={() => setAsking(true)}>Ask to credit this work</Button>}
      </div>
      {asking && (
        <form className="space-y-2 border-t border-border pt-2" onSubmit={(e) => { e.preventDefault(); if (caption.trim()) credit.mutate(); }}>
          <Label htmlFor={id}>Credit line your client will see</Label>
          <Input id={id} className="h-11" maxLength={200} placeholder="Small piece, made at my studio" value={caption} onChange={(e) => setCaption(e.target.value)} />
          <p className="text-xs text-muted-foreground">Nothing is shown until your client says yes.</p>
          <div className="flex gap-2">
            <Button type="submit" variant="hero" className="min-h-11" disabled={!caption.trim() || credit.isPending}>{credit.isPending ? <KretopiaSpinner className="h-4 w-4" /> : "Send request"}</Button>
            <Button type="button" variant="ghost" className="min-h-11" onClick={() => setAsking(false)}>Cancel</Button>
          </div>
        </form>
      )}
    </li>
  );
}

function CreditRow({ credit, ownerId, onChanged }: { credit: TrustCredit; ownerId: string; onChanged: () => void }) {
  const publish = useMutation({ mutationFn: () => publishCredit(ownerId, credit.id), onSuccess: () => { toast.success("Credit published."); onChanged(); }, onError: (e) => toast.error(describeStudioError(e)) });
  const state = credit.status === "published" ? "Published" : credit.status === "withdrawn" ? "Declined" : credit.allowed ? "Allowed by your client" : "Waiting for your client";
  return (
    <li className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border bg-card p-3">
      <div className="min-w-0"><p className="break-words text-sm text-foreground">“{credit.caption}”</p><p className="text-xs text-muted-foreground">{credit.client_name ?? "Client"} · {credit.title}</p></div>
      <div className="flex items-center gap-2">
        <Badge variant="outline">{state}</Badge>
        {credit.allowed && credit.status === "draft" && <Button type="button" variant="outline" className="min-h-11" disabled={publish.isPending} onClick={() => publish.mutate()}>{publish.isPending ? <KretopiaSpinner className="h-4 w-4" /> : "Publish"}</Button>}
      </div>
    </li>
  );
}

/** Reviews and credits. Clients write them; nothing is public until they allow it and you choose to show it. */
export function StudioTrust({ ownerId }: { ownerId: string }) {
  const queryClient = useQueryClient();
  const key = ["booking-studio", "trust", ownerId];
  const trust = useQuery({ queryKey: key, queryFn: () => fetchTrust(ownerId) });
  const changed = () => { void queryClient.invalidateQueries({ queryKey: key }); void queryClient.invalidateQueries({ queryKey: ["booking-reviews"] }); };
  if (trust.isPending) return <KretopiaLoader label="Loading reviews" />;
  if (trust.isError) return <p role="alert" className="text-sm text-destructive">We couldn't load your reviews. <button type="button" className="underline" onClick={() => void trust.refetch()}>Try again</button></p>;
  const { reviews, credits, finished } = trust.data;
  const open = finished.filter((f) => !f.has_review || !f.has_credit);
  return (
    <div className="space-y-6">
      <section className="space-y-2" aria-labelledby="trust-reviews">
        <h2 id="trust-reviews" className="text-base font-semibold text-foreground">Reviews</h2>
        {reviews.length === 0 ? <p className="text-sm text-muted-foreground">No reviews yet. Once work is delivered, you can ask your client for one.</p> : <ul className="space-y-2">{reviews.map((r) => <ReviewRow key={r.id} review={r} ownerId={ownerId} onChanged={changed} />)}</ul>}
      </section>
      <section className="space-y-2" aria-labelledby="trust-finished">
        <h2 id="trust-finished" className="text-base font-semibold text-foreground">Finished work</h2>
        {open.length === 0 ? <p className="text-sm text-muted-foreground">Delivered work will appear here so you can ask for a review or a credit.</p> : <ul className="space-y-2">{open.map((f) => <FinishedRow key={f.project_id} work={f} ownerId={ownerId} onChanged={changed} />)}</ul>}
      </section>
      {credits.length > 0 && (
        <section className="space-y-2" aria-labelledby="trust-credits">
          <h2 id="trust-credits" className="text-base font-semibold text-foreground">Credits</h2>
          <ul className="space-y-2">{credits.map((c) => <CreditRow key={c.id} credit={c} ownerId={ownerId} onChanged={changed} />)}</ul>
        </section>
      )}
      <Card className="p-3 text-xs text-muted-foreground">A review is only ever shown with your client's tick and your own choice. A credit is only shown after your client says yes to that exact line.</Card>
    </div>
  );
}
