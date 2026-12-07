import { useEffect, useMemo, useState } from "react";
import { Copy, Check, Clock, CalendarClock } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { KretopiaSpinner } from "@/components/brand/KretopiaLoader";
import type { GuestBooking, GuestPaymentRequest, GuestQuote } from "@/lib/booking/bookingPublicEndpoint";
import { checkProofFile, paidAtToIso } from "@/lib/booking/claimFile";
import { differsFromVisitor, formatClock, formatCountdown, formatDayLong, visitorZone, zoneLabel } from "@/lib/booking/bookingTime";
import { formatIdr } from "@/components/booking/ServiceCard";
import { PaymentDisclaimer } from "@/components/booking/PaymentDisclaimer";
import { CreditPrompt, ReviewPrompt, type ReviewDraft } from "@/components/booking/ReviewPrompt";

export const STATUS_LABEL: Record<string, string> = {
  REQUESTED: "Request sent", QUOTED: "Quote ready", ACCEPTED: "Accepted", DEPOSIT_DUE: "Waiting for your deposit", CONFIRMED: "Confirmed",
  IN_PROGRESS: "In progress", DELIVERED: "Delivered", CLOSED: "Completed", CANCELLED: "Cancelled", DECLINED: "Declined", EXPIRED: "Expired",
};

function useNow(active: boolean): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    if (!active) return;
    const id = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(id);
  }, [active]);
  return now;
}

function CopyField({ label, value }: { label: string; value: string }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => { try { await navigator.clipboard.writeText(value); setCopied(true); window.setTimeout(() => setCopied(false), 1500); } catch { toast.error("Couldn't copy. Select the text instead."); } };
  return (
    <div className="flex items-center justify-between gap-2 py-1.5">
      <div className="min-w-0"><dt className="text-xs text-muted-foreground">{label}</dt><dd className="break-all text-sm font-medium text-foreground">{value}</dd></div>
      <Button type="button" variant="ghost" size="icon" className="h-9 w-9 shrink-0" aria-label={`Copy ${label}`} onClick={() => void copy()}>{copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}</Button>
    </div>
  );
}

function SlotTime({ iso, tz }: { iso: string; tz: string }) {
  const visitor = visitorZone();
  return (
    <span>
      <span className="font-medium text-foreground">{formatDayLong(iso, tz)}, {formatClock(iso, tz)}</span> <span className="text-muted-foreground">{zoneLabel(iso, tz)}</span>
      {differsFromVisitor(iso, tz, visitor) && <span className="block text-xs text-muted-foreground">{formatDayLong(iso, visitor)}, {formatClock(iso, visitor)} in your time</span>}
    </span>
  );
}

export interface ClaimDraft { amountIdr: number; method: "qris" | "bank_transfer"; reference: string; paidAtIso: string; file: File | null }

function toLocalInput(d: Date): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

/** "I have paid": the guest says what they sent. It is evidence for the professional to check; nothing is recorded as received until they confirm. */
function ClaimForm({ request, ownerName, hasQris, onClaim }: { request: GuestPaymentRequest; ownerName: string; hasQris: boolean; onClaim: (requestId: string, draft: ClaimDraft) => Promise<void> }) {
  const [open, setOpen] = useState(false);
  const [amount, setAmount] = useState(String(request.amount_idr));
  const [method, setMethod] = useState<"qris" | "bank_transfer">(hasQris ? "qris" : "bank_transfer");
  const [reference, setReference] = useState("");
  const [paidAt, setPaidAt] = useState(() => toLocalInput(new Date()));
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  if (!open) return <Button type="button" variant="outline" className="mt-3 min-h-11 w-full" onClick={() => setOpen(true)}>I have paid</Button>;
  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    const amountIdr = Number(amount.replace(/[^\d]/g, ""));
    const paidAtIso = paidAtToIso(paidAt);
    if (!Number.isInteger(amountIdr) || amountIdr < 1) { setError("Enter the amount you paid."); return; }
    if (!paidAtIso) { setError("Enter when you paid (not in the future)."); return; }
    if (!reference.trim() && !file) { setError("Add the payment reference or a screenshot of your payment."); return; }
    if (file) { const problem = checkProofFile(file); if (problem) { setError(problem); return; } }
    setError(null); setBusy(true);
    try { await onClaim(request.id, { amountIdr, method, reference: reference.trim(), paidAtIso, file }); setOpen(false); }
    catch (e) { setError(e instanceof Error ? e.message : "Something went wrong. Please try again."); }
    finally { setBusy(false); }
  };
  const id = `claim-${request.id}`;
  return (
    <form onSubmit={(e) => void submit(e)} className="mt-3 space-y-3 border-t border-border pt-3" noValidate>
      <p className="text-xs text-muted-foreground">Tell {ownerName} what you sent. They check their own account, then confirm. Nothing counts as paid until they do.</p>
      <div className="space-y-1.5"><Label htmlFor={`${id}-amount`}>Amount you paid (IDR)</Label><Input id={`${id}-amount`} className="h-11" inputMode="numeric" value={amount} onChange={(e) => setAmount(e.target.value)} /></div>
      <fieldset className="space-y-1.5"><legend className="text-sm font-medium text-foreground">How you paid</legend>
        <div className="grid grid-cols-2 gap-2">
          {(["qris", "bank_transfer"] as const).map((m) => <Button key={m} type="button" variant={method === m ? "default" : "outline"} aria-pressed={method === m} className="min-h-11" onClick={() => setMethod(m)}>{m === "qris" ? "QRIS" : "Bank transfer"}</Button>)}
        </div>
      </fieldset>
      <div className="space-y-1.5"><Label htmlFor={`${id}-ref`}>Payment reference</Label><Input id={`${id}-ref`} className="h-11" autoComplete="off" maxLength={64} value={reference} onChange={(e) => setReference(e.target.value)} aria-describedby={`${id}-ref-hint`} /><p id={`${id}-ref-hint`} className="text-xs text-muted-foreground">The transaction or reference number in your banking app. Or attach a screenshot instead.</p></div>
      <div className="space-y-1.5"><Label htmlFor={`${id}-when`}>When you paid</Label><Input id={`${id}-when`} className="h-11" type="datetime-local" value={paidAt} onChange={(e) => setPaidAt(e.target.value)} /></div>
      <div className="space-y-1.5"><Label htmlFor={`${id}-file`}>Screenshot (optional)</Label><Input id={`${id}-file`} className="h-11" type="file" accept="image/jpeg,image/png,image/webp" onChange={(e) => setFile(e.target.files?.[0] ?? null)} /></div>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <div className="flex gap-2">
        <Button type="submit" variant="hero" className="min-h-11" disabled={busy}>{busy ? <><KretopiaSpinner className="h-4 w-4" /> Sending…</> : "Send to " + ownerName}</Button>
        <Button type="button" variant="ghost" className="min-h-11" disabled={busy} onClick={() => setOpen(false)}>Cancel</Button>
      </div>
    </form>
  );
}

function PaymentBlock({ request, ownerName, onClaim }: { request: GuestPaymentRequest; ownerName: string; onClaim?: (requestId: string, draft: ClaimDraft) => Promise<void> }) {
  const d = request.destination;
  if (request.status === "MERCHANT_CONFIRMED") return <p className="flex items-center gap-2 text-sm text-foreground"><Check className="h-4 w-4" aria-hidden="true" />Your {request.kind} of {formatIdr(request.amount_idr)} is confirmed.</p>;
  if (!d) return null;
  const claim = request.claim ?? null;
  const pending = claim?.status === "PENDING_REVIEW";
  return (
    <div className="rounded-md border border-border bg-secondary p-3">
      <h4 className="text-sm font-semibold text-foreground">Pay {formatIdr(request.amount_idr)} {request.kind === "deposit" ? "deposit" : request.kind}</h4>
      <p className="mt-1 text-xs text-muted-foreground">Transfer exactly this amount to {d.merchant_name}. {ownerName} checks their own account, then confirms your booking.</p>
      <div className="mt-2"><PaymentDisclaimer variant="client" /></div>
      {d.qris_url && <img src={d.qris_url} alt={`QRIS code to pay ${d.merchant_name}`} className="mx-auto my-3 h-48 w-48 rounded-md bg-card object-contain p-2" />}
      <dl className="divide-y divide-border">
        {d.bank_name && <CopyField label="Bank" value={d.bank_name} />}
        {d.account_name && <CopyField label="Account name" value={d.account_name} />}
        {d.account_number && <CopyField label="Account number" value={d.account_number} />}
        <CopyField label="Amount" value={String(request.amount_idr)} />
      </dl>
      {pending && <p role="status" className="mt-3 rounded-md bg-card px-3 py-2 text-sm text-foreground">You said you paid {formatIdr(claim.claimed_idr)}. {ownerName} will check and confirm.</p>}
      {claim?.status === "REJECTED" && <p role="status" className="mt-3 rounded-md bg-card px-3 py-2 text-sm text-foreground">{ownerName} couldn't match this payment{claim.rejection_reason ? `: ${claim.rejection_reason}` : "."} You can send it again with the right details.</p>}
      {!pending && onClaim && <ClaimForm request={request} ownerName={ownerName} hasQris={Boolean(d.qris_url)} onClaim={onClaim} />}
    </div>
  );
}

function QuoteBlock({ quote, onAccept, busy }: { quote: GuestQuote; onAccept?: (quoteId: string) => void; busy?: boolean }) {
  const [agreed, setAgreed] = useState(false);
  return (
    <div className="space-y-3 rounded-md border border-border bg-secondary p-3">
      <h4 className="text-sm font-semibold text-foreground">Quote {quote.version}: {formatIdr(quote.amount_idr)}</h4>
      <p className="whitespace-pre-line text-sm text-foreground">{quote.scope_summary}</p>
      <p className="text-xs text-muted-foreground">{quote.deposit_idr > 0 ? `${formatIdr(quote.deposit_idr)} deposit is due after you accept. ` : "No deposit. "}Valid until {formatDayLong(quote.valid_until, visitorZone())}.</p>
      {quote.proposed_start_at && quote.time_zone && <p className="text-sm"><CalendarClock className="mr-1 inline h-4 w-4 text-muted-foreground" aria-hidden="true" />Proposed time: <SlotTime iso={quote.proposed_start_at} tz={quote.time_zone} /></p>}
      {quote.policy && <details className="text-xs text-muted-foreground"><summary className="cursor-pointer font-medium text-foreground">Cancellation terms</summary><p className="mt-1 whitespace-pre-line">{quote.policy}</p></details>}
      {onAccept && (
        <>
          <div className="flex items-start gap-2">
            <Checkbox id={`agree-${quote.id}`} checked={agreed} onCheckedChange={(v) => setAgreed(v === true)} className="mt-0.5" />
            <Label htmlFor={`agree-${quote.id}`} className="text-sm font-normal leading-snug text-foreground">I accept this quote and its cancellation terms.</Label>
          </div>
          <Button type="button" variant="hero" className="min-h-11 w-full" disabled={!agreed || busy} onClick={() => onAccept(quote.id)}>{busy ? <><KretopiaSpinner className="h-4 w-4" /> Accepting…</> : "Accept quote"}</Button>
        </>
      )}
    </div>
  );
}

interface Props {
  booking: GuestBooking;
  ownerName: string;
  onAcceptQuote?: (quoteId: string) => void;
  accepting?: boolean;
  /** Offered once the held time has run out. */
  onChooseNewTime?: (booking: GuestBooking) => void;
  /** "I have paid" for one payment request. Rejects with a sentence the guest can act on. */
  onClaim?: (requestId: string, draft: ClaimDraft) => Promise<void>;
  /** A review of finished work, once the professional has invited one. */
  onReview?: (projectId: string, draft: ReviewDraft) => Promise<void>;
  /** A yes or no to being credited on the professional's Passport. */
  onCreditChoice?: (draftId: string, allow: boolean) => Promise<void>;
}

export function BookingSummaryCard({ booking, ownerName, onAcceptQuote, accepting, onChooseNewTime, onClaim, onReview, onCreditChoice }: Props) {
  const holding = Boolean(booking.hold_expires_at);
  const now = useNow(holding);
  const holdLeft = booking.hold_expires_at ? Date.parse(booking.hold_expires_at) - now.getTime() : 0;
  const holdEnded = holding && holdLeft <= 0;
  const activeSession = booking.sessions.find((s) => s.status === "HELD" || s.status === "CONFIRMED");
  const needsTime = booking.kind === "fixed" && ["ACCEPTED", "DEPOSIT_DUE"].includes(booking.status) && !activeSession;
  const openRequests = useMemo(() => booking.payment_requests.filter((r) => r.status !== "CANCELLED"), [booking.payment_requests]);
  return (
    <Card className="space-y-3 p-4">
      <div className="flex items-start justify-between gap-2">
        <h3 className="min-w-0 break-words text-base font-semibold text-foreground">{booking.title}</h3>
        <Badge variant="outline" className="shrink-0">{STATUS_LABEL[booking.status] ?? booking.status}</Badge>
      </div>
      {booking.sessions.filter((s) => s.status !== "CANCELLED").map((s) => <p key={s.id} className="text-sm"><SlotTime iso={s.start_at} tz={s.time_zone} /></p>)}
      {holding && !holdEnded && <p role="timer" aria-live="off" className="flex items-center gap-2 rounded-md bg-secondary px-3 py-2 text-sm text-foreground"><Clock className="h-4 w-4" aria-hidden="true" />Your time is held for <span className="font-semibold tabular-nums">{formatCountdown(holdLeft)}</span></p>}
      {(holdEnded || needsTime) && (
        <div role="status" className="space-y-2 rounded-md border border-border bg-secondary p-3 text-sm text-foreground">
          <p>{holdEnded ? "The hold on your time has ended." : "This booking needs a time."} Your details are kept; choose another time and carry on.</p>
          {onChooseNewTime && <Button type="button" variant="outline" className="min-h-11" onClick={() => onChooseNewTime(booking)}>Choose another time</Button>}
        </div>
      )}
      {booking.open_quote && <QuoteBlock quote={booking.open_quote} onAccept={onAcceptQuote} busy={accepting} />}
      {!holdEnded && openRequests.map((r) => <PaymentBlock key={r.id} request={r} ownerName={ownerName} onClaim={onClaim} />)}
      {booking.review && <ReviewPrompt review={booking.review} projectId={booking.project_id} ownerName={ownerName} onReview={onReview} />}
      {(booking.credit_requests ?? []).map((c) => <CreditPrompt key={c.id} request={c} ownerName={ownerName} onChoose={onCreditChoice} />)}
      {booking.kind === "quote" && booking.status === "REQUESTED" && <p className="text-sm text-muted-foreground">{ownerName} will reply with a quote. Nothing is charged until you accept it.</p>}
    </Card>
  );
}
