// /@handle/services/:slug — a professional's service, bookable without an account.
//   fixed price:  time -> your details + terms -> email code -> time held, deposit instructions
//   custom work:  your brief + references + preferred dates -> email code -> enquiry sent (nothing is charged before a quote is accepted)
// Every rule is enforced by the database behind the `booking-public` endpoint; this page chooses and explains.
import { useCallback, useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, CalendarCheck, Clock, Info, ShieldCheck } from "lucide-react";
import { SEO } from "@/components/SEO";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { KretopiaLoader, KretopiaSpinner } from "@/components/brand/KretopiaLoader";
import { SlotPicker } from "@/components/booking/SlotPicker";
import { GuestCodeStep } from "@/components/booking/GuestCodeStep";
import { useGuestVerification } from "@/components/booking/useGuestVerification";
import { BookingSummaryCard } from "@/components/booking/BookingSummaryCard";
import { useClaimSubmit } from "@/components/booking/useClaimSubmit";
import { depositLine, formatDuration, priceLine } from "@/components/booking/ServiceCard";
import { BookingApiError, bookFixed, collectAttribution, fetchServices, hasAttributionToShare, sendEnquiry, type GuestBooking, type PublicService } from "@/lib/booking/bookingPublicEndpoint";
import { attemptKey, clearGuestToken, forgetAttempt, readGuestHint, readGuestToken } from "@/lib/booking/bookingSession";
import { BALI_TZ, differsFromVisitor, formatClock, formatDayLong, todayKey, visitorZone, zoneLabel, type PublicSlot } from "@/lib/booking/bookingTime";

interface Question { key: string; label: string; type: "text" | "textarea" | "select"; options?: string[]; required?: boolean; placeholder?: string }

/** The questions come from the service's template (configuration, not a fork per trade). A vertical with none gets a plain brief. */
const DEFAULT_QUESTIONS: Question[] = [
  { key: "idea", label: "Describe what you have in mind", type: "textarea", required: true, placeholder: "Subject, mood, anything that matters to you" },
  { key: "placement", label: "Where on your body or where will it go?", type: "text", required: true },
  { key: "size", label: "Approximate size", type: "text", placeholder: "For example 10 cm" },
  { key: "style", label: "Style", type: "text", placeholder: "For example fine-line, botanical" },
];

export function questionsFor(service: PublicService): Question[] {
  const raw = (service.template as { questions?: unknown })?.questions;
  if (!Array.isArray(raw)) return DEFAULT_QUESTIONS;
  const out: Question[] = [];
  for (const q of raw.slice(0, 12)) {
    const item = q as Partial<Question>;
    if (typeof item?.key !== "string" || !/^[a-z][a-z0-9_]{0,39}$/.test(item.key) || typeof item.label !== "string" || !item.label.trim()) continue;
    out.push({ key: item.key, label: item.label.slice(0, 120), type: item.type === "textarea" || item.type === "select" ? item.type : "text", options: Array.isArray(item.options) ? item.options.filter((o): o is string => typeof o === "string").slice(0, 12) : undefined, required: item.required === true, placeholder: typeof item.placeholder === "string" ? item.placeholder.slice(0, 120) : undefined });
  }
  return out.length ? out : DEFAULT_QUESTIONS;
}

type Step = { k: "time" } | { k: "details" } | { k: "code" } | { k: "working" } | { k: "done"; booking: GuestBooking };

export default function ServiceBookingPage() {
  const { handle: rawHandle, slug = "" } = useParams();
  const handle = (rawHandle ?? "").replace(/^@/, "").toLowerCase();
  const servicesQuery = useQuery({ queryKey: ["booking-services", handle], queryFn: () => fetchServices(handle), staleTime: 30_000, retry: 1 });
  const service = servicesQuery.data?.services.find((s) => s.slug === slug);
  const owner = servicesQuery.data?.owner;
  const ownerName = owner?.name || `@${handle}`;

  const [step, setStep] = useState<Step>({ k: "time" });
  const [slot, setSlot] = useState<PublicSlot | null>(null);
  const [refresh, setRefresh] = useState(0);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [note, setNote] = useState("");
  const [agreed, setAgreed] = useState(false);
  const [shareSource, setShareSource] = useState(false);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [referencesText, setReferencesText] = useState("");
  const [dates, setDates] = useState<string[]>(["", "", ""]);
  const [message, setMessage] = useState<string | null>(null);
  const [, bumpSession] = useState(0);
  const verification = useGuestVerification(handle);
  const claim = useClaimSubmit(handle, (booking) => setStep({ k: "done", booking }));
  const hint = readGuestHint(handle);
  const hasToken = Boolean(readGuestToken(handle));
  const questions = useMemo(() => (service ? questionsFor(service) : []), [service]);

  const back = <Link to={`/@${handle}`} className="inline-flex min-h-11 items-center gap-1 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="h-4 w-4" aria-hidden="true" />{ownerName}'s Passport</Link>;

  const finish = useCallback(async (token: string) => {
    if (!service) return;
    setStep({ k: "working" }); setMessage(null);
    const attribution = collectAttribution(shareSource);
    try {
      let booking: GuestBooking;
      if (service.kind === "fixed") {
        if (!slot) { setStep({ k: "time" }); return; }
        const what = `${slug}:${slot.start_at}:${slot.resource_id}`;
        booking = await bookFixed(handle, { token, slug, resourceId: slot.resource_id, startIso: slot.start_at, idempotencyKey: attemptKey(handle, what), note: note.trim() || undefined, attribution });
        forgetAttempt(handle, what);
      } else {
        const refs = referencesText.split(/\s+/).map((r) => r.trim()).filter(Boolean);
        const cleaned: Record<string, string> = {};
        for (const q of questions) { const v = (answers[q.key] ?? "").trim(); if (v) cleaned[q.key] = v; }
        const what = `${slug}:enquiry`;
        booking = await sendEnquiry(handle, { token, slug, answers: cleaned, references: refs, preferredDates: dates.filter(Boolean), idempotencyKey: attemptKey(handle, what), attribution });
        forgetAttempt(handle, what);
      }
      setStep({ k: "done", booking });
    } catch (e) {
      const err = e instanceof BookingApiError ? e : null;
      if (err?.slotGone) { setSlot(null); setRefresh((n) => n + 1); setStep({ k: "time" }); setMessage(err.message); return; }
      if (err?.sessionEnded) { clearGuestToken(handle); setStep({ k: "details" }); setMessage(err.message); return; }
      setStep({ k: "details" }); setMessage(err?.message ?? "Something went wrong. Please try again.");
    }
  }, [service, slot, slug, handle, note, shareSource, referencesText, answers, dates, questions]);

  const detailsReady = (hasToken || (name.trim().length > 0 && /^\S+@\S+\.\S+$/.test(email.trim())))
    && (service?.kind === "quote" ? questions.every((q) => !q.required || (answers[q.key] ?? "").trim()) : Boolean(slot) && agreed);

  const submitDetails = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!detailsReady) return;
    setMessage(null);
    const token = readGuestToken(handle);
    if (token) { await finish(token); return; }
    if (await verification.start(name.trim(), email.trim())) setStep({ k: "code" });
  };

  if (servicesQuery.isPending) return <div className="min-h-screen bg-background"><KretopiaLoader label="Loading" fullscreen /></div>;
  if (servicesQuery.isError || !service || !owner) {
    return (
      <div className="min-h-screen bg-background px-4 py-10">
        <SEO title="Service not found — Kretopia" description="This service isn't available." noindex />
        <div className="mx-auto max-w-md">{back}<EmptyState icon={CalendarCheck} title="This service isn't available" description="It may have been unpublished, or the link is out of date." action={{ label: "Open the Passport", onClick: () => { window.location.assign(`/@${handle}`); } }} /></div>
      </div>
    );
  }

  const deposit = depositLine(service);
  const visitorTz = visitorZone();

  return (
    <div className="min-h-screen bg-background pb-24">
      <SEO title={`${service.title} with ${ownerName} — Kretopia`} description={service.description?.slice(0, 150) || `${service.title}: ${priceLine(service)}, ${formatDuration(service.duration_minutes)}.`} />
      <main className="mx-auto max-w-xl space-y-5 px-4 pt-6">
        {back}
        <header className="flex items-center gap-3">
          <Avatar className="h-12 w-12"><AvatarImage src={owner.avatar_url ?? undefined} alt="" /><AvatarFallback>{ownerName.slice(0, 2).toUpperCase()}</AvatarFallback></Avatar>
          <div className="min-w-0"><h1 className="break-words text-xl font-bold text-foreground">{service.title}</h1><p className="text-sm text-muted-foreground">with {ownerName}</p></div>
        </header>

        <Card className="space-y-3 p-4">
          {service.description && <p className="whitespace-pre-line text-sm text-foreground">{service.description}</p>}
          <dl className="grid grid-cols-2 gap-3 text-sm">
            <div><dt className="text-xs text-muted-foreground">Price</dt><dd className="font-semibold text-foreground">{priceLine(service)}</dd></div>
            <div><dt className="text-xs text-muted-foreground">Duration</dt><dd className="flex items-center gap-1 font-semibold text-foreground"><Clock className="h-3.5 w-3.5" aria-hidden="true" />{formatDuration(service.duration_minutes)}</dd></div>
          </dl>
          {deposit && <p className="flex items-center gap-1.5 text-sm text-muted-foreground"><ShieldCheck className="h-4 w-4" aria-hidden="true" />{deposit}</p>}
          {service.cancellation_policy && <details className="text-sm"><summary className="min-h-11 cursor-pointer py-2 font-medium text-foreground">Cancellation terms</summary><p className="whitespace-pre-line text-muted-foreground">{service.cancellation_policy}</p></details>}
        </Card>

        {!service.bookable && step.k !== "done" ? (
          <EmptyState icon={Info} title="Not open for online booking yet" description={`${ownerName} hasn't opened this service for online booking. You can still message them from their Passport.`} />
        ) : step.k === "working" ? (
          <div role="status" className="flex items-center justify-center gap-2 py-10 text-sm text-muted-foreground"><KretopiaSpinner className="h-5 w-5" />{service.kind === "fixed" ? "Holding your time…" : "Sending your enquiry…"}</div>
        ) : step.k === "done" ? (
          <div className="space-y-3" aria-live="polite">
            <h2 className="text-lg font-semibold text-foreground">{service.kind === "fixed" ? "Your time is held" : "Enquiry sent"}</h2>
            <BookingSummaryCard booking={step.booking} ownerName={ownerName} onClaim={claim} />
            <p className="text-sm text-muted-foreground">You can come back to this booking any time with your email. <Link className="underline" to={`/@${handle}/bookings`}>Open my bookings</Link></p>
          </div>
        ) : step.k === "code" ? (
          <Card className="p-4"><GuestCodeStep verification={verification} onBack={() => { verification.reset(); setStep({ k: "details" }); }} onVerified={(token) => void finish(token)} /></Card>
        ) : (
          <form onSubmit={(e) => void submitDetails(e)} className="space-y-5" noValidate>
            {message && <p role="alert" className="rounded-md border border-border bg-secondary p-3 text-sm text-foreground">{message}</p>}

            {service.kind === "fixed" && <h2 className="text-sm font-semibold text-foreground">Choose a time</h2>}
            {service.kind === "fixed" && <SlotPicker handle={handle} slug={slug} selected={slot} refreshKey={refresh} onSelect={(s) => { setSlot(s); setStep({ k: "details" }); setMessage(null); }} />}
            {service.kind === "fixed" && slot && (
              <p className="rounded-md bg-secondary px-3 py-2 text-sm text-foreground" aria-live="polite">
                <CalendarCheck className="mr-1 inline h-4 w-4" aria-hidden="true" />{formatDayLong(slot.start_at, BALI_TZ)}, {formatClock(slot.start_at, BALI_TZ)} <span className="text-muted-foreground">{zoneLabel(slot.start_at, BALI_TZ)}</span>
                {differsFromVisitor(slot.start_at, BALI_TZ, visitorTz) && <span className="block text-xs text-muted-foreground">{formatDayLong(slot.start_at, visitorTz)}, {formatClock(slot.start_at, visitorTz)} in your time</span>}
              </p>
            )}

            {(service.kind === "quote" || slot) && (
              <fieldset className="space-y-4">
                <legend className="mb-1 text-sm font-semibold text-foreground">{service.kind === "quote" ? "Tell us about your idea" : "Your details"}</legend>
                {service.kind === "quote" && questions.map((q) => (
                  <div key={q.key} className="space-y-1.5">
                    <Label htmlFor={`q-${q.key}`}>{q.label}{q.required ? "" : " (optional)"}</Label>
                    {q.type === "textarea" ? <Textarea id={`q-${q.key}`} rows={4} maxLength={1000} value={answers[q.key] ?? ""} placeholder={q.placeholder} onChange={(e) => setAnswers({ ...answers, [q.key]: e.target.value })} />
                      : q.type === "select" && q.options?.length ? (
                        <Select value={answers[q.key] ?? ""} onValueChange={(v) => setAnswers({ ...answers, [q.key]: v })}><SelectTrigger id={`q-${q.key}`} className="min-h-11"><SelectValue placeholder="Choose" /></SelectTrigger><SelectContent>{q.options.map((o) => <SelectItem key={o} value={o}>{o}</SelectItem>)}</SelectContent></Select>
                      ) : <Input id={`q-${q.key}`} className="h-11" maxLength={1000} value={answers[q.key] ?? ""} placeholder={q.placeholder} onChange={(e) => setAnswers({ ...answers, [q.key]: e.target.value })} />}
                  </div>
                ))}
                {service.kind === "quote" && (
                  <>
                    <div className="space-y-1.5">
                      <Label htmlFor="refs">Reference links (optional)</Label>
                      <Textarea id="refs" rows={3} value={referencesText} placeholder="One link per line, up to 5, starting with https://" onChange={(e) => setReferencesText(e.target.value)} />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="date-0">Preferred dates (optional, up to 3)</Label>
                      <div className="grid grid-cols-3 gap-2">
                        {dates.map((d, i) => <Input key={i} id={`date-${i}`} type="date" aria-label={`Preferred date ${i + 1}`} className="h-11" min={todayKey(BALI_TZ)} max={todayKey(BALI_TZ, 365)} value={d} onChange={(e) => setDates(dates.map((x, j) => (j === i ? e.target.value : x)))} />)}
                      </div>
                    </div>
                  </>
                )}
                {hasToken ? (
                  <p className="text-sm text-muted-foreground">Verified{hint ? ` as ${hint}` : ""}. <button type="button" className="underline" onClick={() => { clearGuestToken(handle); setMessage(null); bumpSession((n) => n + 1); }}>Not you?</button></p>
                ) : (
                  <>
                    <div className="space-y-1.5"><Label htmlFor="guest-name">Your name</Label><Input id="guest-name" className="h-11" autoComplete="name" maxLength={120} value={name} onChange={(e) => setName(e.target.value)} /></div>
                    <div className="space-y-1.5"><Label htmlFor="guest-email">Email</Label><Input id="guest-email" className="h-11" type="email" inputMode="email" autoComplete="email" maxLength={254} value={email} onChange={(e) => setEmail(e.target.value)} aria-describedby="guest-email-hint" /><p id="guest-email-hint" className="text-xs text-muted-foreground">We'll email you a 6-digit code to confirm it's you. No account needed.</p></div>
                  </>
                )}
                {service.kind === "fixed" && <div className="space-y-1.5"><Label htmlFor="note">Anything {ownerName} should know? (optional)</Label><Textarea id="note" rows={3} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} /></div>}
                {service.kind === "fixed" ? (
                  <div className="flex items-start gap-2"><Checkbox id="terms" checked={agreed} onCheckedChange={(v) => setAgreed(v === true)} className="mt-0.5" /><Label htmlFor="terms" className="text-sm font-normal leading-snug text-foreground">I accept the cancellation terms{service.deposit_idr > 0 ? ` and will pay the ${depositLine(service)?.split(" deposit")[0]} deposit to keep this time` : ""}.</Label></div>
                ) : <p className="text-sm text-muted-foreground">Sending an enquiry is free and commits you to nothing. {ownerName} replies with a quote you can accept or ignore.</p>}
                {hasAttributionToShare() && <div className="flex items-start gap-2"><Checkbox id="share-source" checked={shareSource} onCheckedChange={(v) => setShareSource(v === true)} className="mt-0.5" /><Label htmlFor="share-source" className="text-sm font-normal leading-snug text-muted-foreground">Optional: tell {ownerName} how you found this page.</Label></div>}
                <Button type="submit" variant="hero" className="min-h-12 w-full" disabled={!detailsReady || verification.phase === "sending"}>
                  {verification.phase === "sending" ? <><KretopiaSpinner className="h-4 w-4" /> Sending code…</> : hasToken ? (service.kind === "fixed" ? "Hold this time" : "Send enquiry") : "Email me a code"}
                </Button>
                {verification.error && <p role="alert" className="text-sm text-destructive">{verification.error}</p>}
              </fieldset>
            )}
          </form>
        )}
      </main>
    </div>
  );
}
