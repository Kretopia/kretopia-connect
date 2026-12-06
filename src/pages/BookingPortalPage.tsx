// /@handle/bookings — a guest's bookings with one professional, opened with the same email code (no account).
import { useCallback, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, CalendarCheck, LogOut } from "lucide-react";
import { toast } from "sonner";
import { SEO } from "@/components/SEO";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { KretopiaLoader, KretopiaSpinner } from "@/components/brand/KretopiaLoader";
import { BookingSummaryCard } from "@/components/booking/BookingSummaryCard";
import { useClaimSubmit } from "@/components/booking/useClaimSubmit";
import { useReviewActions } from "@/components/booking/useReviewActions";
import { GuestCodeStep } from "@/components/booking/GuestCodeStep";
import { SlotPicker } from "@/components/booking/SlotPicker";
import { useGuestVerification } from "@/components/booking/useGuestVerification";
import { BookingApiError, acceptQuote, chooseNewSlot, fetchPortal, signOutGuest, type GuestBooking } from "@/lib/booking/bookingPublicEndpoint";
import { clearGuestToken, readGuestHint, readGuestToken } from "@/lib/booking/bookingSession";
import type { PublicSlot } from "@/lib/booking/bookingTime";

export default function BookingPortalPage() {
  const { handle: rawHandle } = useParams();
  const handle = (rawHandle ?? "").replace(/^@/, "").toLowerCase();
  const queryClient = useQueryClient();
  const [token, setToken] = useState<string | null>(() => readGuestToken(handle));
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [codeStep, setCodeStep] = useState(false);
  const [rescheduling, setRescheduling] = useState<GuestBooking | null>(null);
  const [slot, setSlot] = useState<PublicSlot | null>(null);
  const verification = useGuestVerification(handle);
  const hint = readGuestHint(handle);

  const portal = useQuery({
    queryKey: ["booking-portal", handle, token],
    queryFn: () => fetchPortal(handle, token as string),
    enabled: Boolean(token),
    retry: false,
  });
  const ended = portal.error instanceof BookingApiError && portal.error.sessionEnded;
  const ownerName = portal.data?.owner.name || `@${handle}`;

  const refresh = useCallback(() => queryClient.invalidateQueries({ queryKey: ["booking-portal", handle] }), [queryClient, handle]);
  const claim = useClaimSubmit(handle, () => { toast.success("Sent. We'll let you know once it's checked."); void refresh(); });
  const trust = useReviewActions(handle, () => { void refresh(); });
  const accept = useMutation({
    mutationFn: (quoteId: string) => acceptQuote(handle, { token: token as string, quoteId }),
    onSuccess: () => { toast.success("Quote accepted."); void refresh(); },
    onError: (e) => toast.error(e instanceof BookingApiError ? e.message : "Something went wrong. Please try again."),
  });
  const reschedule = useMutation({
    mutationFn: () => chooseNewSlot(handle, { token: token as string, projectId: (rescheduling as GuestBooking).project_id, resourceId: (slot as PublicSlot).resource_id, startIso: (slot as PublicSlot).start_at }),
    onSuccess: () => { toast.success("Your time is held."); setRescheduling(null); setSlot(null); void refresh(); },
    onError: (e) => { toast.error(e instanceof BookingApiError ? e.message : "Something went wrong. Please try again."); setSlot(null); },
  });

  const signOut = async () => {
    const current = token;
    clearGuestToken(handle); setToken(null); setCodeStep(false); verification.reset();
    if (current) { try { await signOutGuest(handle, current); } catch { /* the token is already forgotten here; the server drops it when it expires */ } }
  };

  const shell = (children: React.ReactNode) => (
    <div className="min-h-screen bg-background pb-24">
      <SEO title="My bookings — Kretopia" description="Your bookings with this professional." noindex />
      <main className="mx-auto max-w-xl space-y-5 px-4 pt-6">
        <Link to={`/@${handle}`} className="inline-flex min-h-11 items-center gap-1 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="h-4 w-4" aria-hidden="true" />{ownerName}'s Passport</Link>
        <h1 className="text-xl font-bold text-foreground">My bookings</h1>
        {children}
      </main>
    </div>
  );

  if (!token || ended) {
    return shell(
      codeStep ? (
        <Card className="p-4"><GuestCodeStep verification={verification} onBack={() => { verification.reset(); setCodeStep(false); }} onVerified={(t) => { setToken(t); setCodeStep(false); }} /></Card>
      ) : (
        <form className="space-y-4" noValidate onSubmit={async (e) => { e.preventDefault(); if (await verification.start(name.trim(), email.trim())) setCodeStep(true); }}>
          {ended && <p role="status" className="rounded-md border border-border bg-secondary p-3 text-sm text-foreground">Your session ended. Enter your email to open your bookings again.</p>}
          <p className="text-sm text-muted-foreground">Use the email you booked with. We'll send you a 6-digit code. No account needed.</p>
          <div className="space-y-1.5"><Label htmlFor="portal-name">Your name</Label><Input id="portal-name" className="h-11" autoComplete="name" maxLength={120} value={name} onChange={(e) => setName(e.target.value)} /></div>
          <div className="space-y-1.5"><Label htmlFor="portal-email">Email</Label><Input id="portal-email" className="h-11" type="email" inputMode="email" autoComplete="email" maxLength={254} value={email} onChange={(e) => setEmail(e.target.value)} /></div>
          <Button type="submit" variant="hero" className="min-h-12 w-full" disabled={!name.trim() || !/^\S+@\S+\.\S+$/.test(email.trim()) || verification.phase === "sending"}>
            {verification.phase === "sending" ? <><KretopiaSpinner className="h-4 w-4" /> Sending code…</> : "Email me a code"}
          </Button>
          {verification.error && <p role="alert" className="text-sm text-destructive">{verification.error}</p>}
        </form>
      ),
    );
  }

  if (portal.isPending) return <div className="min-h-screen bg-background"><KretopiaLoader label="Loading" fullscreen /></div>;
  if (portal.isError) {
    return shell(<EmptyState icon={CalendarCheck} title="We couldn't open your bookings" description="Check your connection and try again." action={{ label: "Try again", onClick: () => { void portal.refetch(); } }} />);
  }

  const projects = portal.data.portal.projects;
  return shell(
    <>
      <p className="flex flex-wrap items-center justify-between gap-2 text-sm text-muted-foreground">
        <span>Signed in{hint ? ` as ${hint}` : ""}</span>
        <Button type="button" variant="ghost" size="sm" className="min-h-11" onClick={() => void signOut()}><LogOut className="mr-1 h-4 w-4" aria-hidden="true" />Sign out</Button>
      </p>
      {rescheduling && rescheduling.service_slug ? (
        <Card className="space-y-3 p-4">
          <h2 className="text-base font-semibold text-foreground">Choose another time for {rescheduling.title}</h2>
          <SlotPicker handle={handle} slug={rescheduling.service_slug} selected={slot} onSelect={setSlot} />
          <div className="flex gap-2">
            <Button type="button" variant="hero" className="min-h-11" disabled={!slot || reschedule.isPending} onClick={() => reschedule.mutate()}>{reschedule.isPending ? <><KretopiaSpinner className="h-4 w-4" /> Holding…</> : "Hold this time"}</Button>
            <Button type="button" variant="ghost" className="min-h-11" onClick={() => { setRescheduling(null); setSlot(null); }}>Cancel</Button>
          </div>
        </Card>
      ) : projects.length === 0 ? (
        <EmptyState icon={CalendarCheck} title="No bookings yet" description={`Bookings you make with ${ownerName} will show up here.`} />
      ) : (
        <ul className="space-y-3">
          {projects.map((b) => (
            <li key={b.project_id}>
              <BookingSummaryCard booking={b} ownerName={ownerName} onAcceptQuote={(id) => accept.mutate(id)} accepting={accept.isPending} onChooseNewTime={b.service_slug ? setRescheduling : undefined} onClaim={claim} onReview={trust.review} onCreditChoice={trust.credit} />
            </li>
          ))}
        </ul>
      )}
    </>,
  );
}
