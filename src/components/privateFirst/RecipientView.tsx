import { useState } from "react";
import { Check, Clock, X } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { SegmentedToggle } from "@/components/ui/segmented-toggle";
import { CHOICE_CHIP, CHOICE_CHIP_OFF, CHOICE_CHIP_ON } from "@/components/ui/choice-chip";
import { EvidenceStateBadge } from "@/components/credits/EvidenceStateBadge";
import { cn } from "@/lib/utils";
import { EMAIL_RE, EVIDENCE_KIND_LABEL, confirmCredit, evidenceStateOf, flagCredit, sampleWork, tagsOf, type PrivateWork } from "@/lib/privateFirstCredits";
import { DisputedBadge, Eyebrow, PreviewShell, TagRow, TextAction } from "./parts";

type Viewer = "organization" | "studio" | "buyer";
type View = "gate" | "open" | "confirm" | "confirmed" | "enquiry" | "enquirySent" | "flag" | "flagSent";

const ENQUIRY_TYPES = ["Licensing", "Acquisition", "Collaboration", "Question"] as const;
const FLAG_REASONS = ["Wrong role", "I did not work on this", "Evidence does not match", "Something else"] as const;
const OWNER = "Maya";

/** What each kind of recipient is offered. Only people who worked on it can confirm; a buyer can only reach out. */
const COPY: Record<Viewer, { title: string; body: string; primary: string; secondary: string; confirmTitle: string; says: string; confirms: boolean; primaryEnquiry: string; secondaryEnquiry: string }> = {
  organization: { title: "You can confirm this credit", body: `If ${OWNER} worked with your organization on this, confirm it.`, primary: "Confirm this credit", secondary: "Send an enquiry", confirmTitle: `Confirm ${OWNER}’s credit for your organization?`, says: `Confirming says your organization worked with ${OWNER} on this work in this role.`, confirms: true, primaryEnquiry: "Collaboration", secondaryEnquiry: "Collaboration" },
  studio: { title: "You can co-sign this credit", body: `If you worked on it with ${OWNER}, co-sign her role.`, primary: "Co-sign this credit", secondary: "Propose a collaboration", confirmTitle: `Co-sign ${OWNER}’s credit?`, says: `Co-signing says you worked on this with ${OWNER}, in the role she claimed.`, confirms: true, primaryEnquiry: "Collaboration", secondaryEnquiry: "Collaboration" },
  buyer: { title: "What you can do", body: "Read the credit and its evidence, or reach out. Only people who worked on it can confirm it.", primary: "Send a licensing enquiry", secondary: "Ask for more evidence", confirmTitle: "", says: "", confirms: false, primaryEnquiry: "Licensing", secondaryEnquiry: "Question" },
};

function Chip({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return <button type="button" aria-pressed={on} onClick={onClick} className={cn(CHOICE_CHIP, on ? CHOICE_CHIP_ON : CHOICE_CHIP_OFF)}>{children}</button>;
}

export function RecipientView({ initialWork, now = () => new Date() }: { initialWork?: PrivateWork; now?: () => Date }) {
  const [work, setWork] = useState<PrivateWork>(() => initialWork ?? sampleWork(now()));
  const [view, setView] = useState<View>("gate");
  const [viewer, setViewer] = useState<Viewer>("organization");
  const [code, setCode] = useState("");
  const [codeErr, setCodeErr] = useState(false);
  const [codeNote, setCodeNote] = useState("");
  const [etype, setEtype] = useState<string>("Licensing");
  const [email, setEmail] = useState("");
  const [emailErr, setEmailErr] = useState(false);
  const [reason, setReason] = useState<string>(FLAG_REASONS[0]);
  const [last, setLast] = useState<"confirmed" | "enquiry" | "flag" | null>(null);

  const c = COPY[viewer];
  const state = evidenceStateOf(work);
  const toEnquiry = (type: string) => { setEtype(type); setEmailErr(false); setView("enquiry"); };
  const tags = tagsOf(work);

  return (
    <PreviewShell>
      {(view === "gate" || view === "open") && (
        <div className="flex flex-col items-center gap-1">
          <p className="text-xs text-muted-foreground">Preview only · preview as</p>
          <SegmentedToggle label="Preview as (preview only)" value={viewer} onChange={(id) => setViewer(id as Viewer)} options={[{ id: "organization", label: "Organization" }, { id: "studio", label: "Studio" }, { id: "buyer", label: "Buyer" }]} />
        </div>
      )}

      {view === "gate" && (
        <section className="flex flex-col gap-4" aria-labelledby="pf-gate">
          <h1 id="pf-gate" className="text-3xl font-black tracking-tight">{OWNER} shared a work with you</h1>
          <p className="text-sm text-muted-foreground">We sent a 6-digit code to d•••@example.com. Enter it to open the link. You do not need an account to read it.</p>
          <div className="flex flex-col gap-2"><Label htmlFor="pf-code">Code</Label>
            <Input id="pf-code" inputMode="numeric" placeholder="6 digits" value={code} aria-invalid={codeErr} onChange={(e) => { setCode(e.target.value); setCodeErr(false); }} />
            {codeErr && <p className="text-xs font-medium text-destructive">Enter the code from the email.</p>}
            <p className="text-xs text-muted-foreground" role="status" aria-live="polite">{codeNote}</p></div>
          <TextAction onClick={() => setCodeNote("A new code was sent.")}>Send a new code</TextAction>
          <p className="text-xs text-muted-foreground">Preview: any code works.</p>
          <Button type="button" className="w-full" onClick={() => { if (!code.trim()) { setCodeErr(true); return; } setView("open"); }}>Open</Button>
        </section>
      )}

      {view === "open" && (
        <section className="flex flex-col gap-4" aria-label="Shared work">
          <Eyebrow>Shared with you by {OWNER}</Eyebrow>
          <p className="flex items-center gap-2 text-xs text-muted-foreground"><Clock className="h-4 w-4" aria-hidden />Link expires in 7 days · only what {OWNER} shared</p>
          <Card><CardContent className="flex flex-col gap-3 p-4">
            <p className="text-2xl font-black tracking-tight">{work.title}</p>
            <p className="text-sm text-muted-foreground">{OWNER} · {work.role}</p>
            <TagRow tags={tags} />
            <div className="flex flex-wrap items-center gap-2"><EvidenceStateBadge state={state} size="md" />{work.dispute && <DisputedBadge />}</div>
          </CardContent></Card>
          <Card><CardContent className="flex flex-col gap-1 p-4">
            <p className="text-sm font-bold">{c.title}</p>
            <p className="text-sm text-muted-foreground">{c.body}</p>
            <div className="flex flex-wrap gap-5"><TextAction onClick={() => toEnquiry(c.secondaryEnquiry)}>{c.secondary}</TextAction><TextAction onClick={() => setView("flag")}>Flag a problem</TextAction></div>
            <p className="text-xs text-muted-foreground">Not shown: private notes, {OWNER}’s other works and her contact details.</p>
          </CardContent></Card>
          <Card><CardContent className="flex flex-col gap-3 p-4">
            <Eyebrow>Evidence · {work.evidence.length + work.confirmations.filter((x) => !x.withdrawn).length} items</Eyebrow>
            {work.evidence.map((e) => <div key={e.id} className="border-t border-border pt-3"><p className="text-sm font-bold">{e.label}</p><p className="text-xs text-muted-foreground">{EVIDENCE_KIND_LABEL[e.kind]} · added by {OWNER}, {new Date(e.addedOn).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}</p></div>)}
            {work.confirmations.filter((x) => !x.withdrawn).map((x) => <div key={x.by + x.on} className="border-t border-border pt-3"><p className="text-sm font-bold">{x.role === "organization" ? "Confirmation" : "Co-sign"}</p><p className="text-xs text-muted-foreground">{x.by} · {new Date(x.on).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}</p></div>)}
            <p className="border-t border-border pt-3 text-xs text-muted-foreground">Version {work.version} of {work.version}. The earlier versions are kept.</p>
          </CardContent></Card>
          <Button type="button" className="w-full" onClick={() => (c.confirms ? setView("confirm") : toEnquiry(c.primaryEnquiry))}>{c.primary}</Button>
        </section>
      )}

      {view === "confirm" && (
        <section className="flex flex-col gap-4" aria-labelledby="pf-confirm">
          <h1 id="pf-confirm" className="text-3xl font-black tracking-tight">{c.confirmTitle}</h1>
          <Card><CardContent className="flex flex-col gap-3 p-4 text-sm">
            <p className="flex gap-2"><Check className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />{c.says}</p>
            <p className="flex gap-2"><Check className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />It appears on {OWNER}’s credit with your name and today’s date. You can withdraw it later.</p>
            <p className="flex gap-2 text-muted-foreground"><X className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />It gives no ownership, editing or licensing rights.</p>
          </CardContent></Card>
          <p className="text-xs text-muted-foreground">You need a free Kretopia account so the confirmation is tied to you. Your name and organization come from it, and {OWNER} cannot edit them. A confirmation by someone who was not involved can be disputed. Reading and enquiring never need an account.</p>
          <Button type="button" className="w-full" onClick={() => { setWork((w) => confirmCredit(w, "You", viewer === "organization" ? "organization" : "studio", now())); setLast("confirmed"); setView("confirmed"); }}>Sign in to confirm</Button>
          <Button type="button" variant="ghost" className="w-full" onClick={() => setView("open")}>Back</Button>
        </section>
      )}

      {view === "confirmed" && (
        <section className="flex flex-col gap-4" aria-label="Confirmed">
          <Alert role="status"><AlertDescription><b>Confirmed.</b> {OWNER} was told.</AlertDescription></Alert>
          <p className="text-sm text-muted-foreground">Her credit now shows:</p>
          <div><EvidenceStateBadge state={state} size="md" /></div>
          <p className="text-sm text-muted-foreground">You can withdraw it later. The history is kept.</p>
        </section>
      )}

      {view === "enquiry" && (
        <section className="flex flex-col gap-4" aria-labelledby="pf-enq">
          <h1 id="pf-enq" className="text-3xl font-black tracking-tight">Send an enquiry to {OWNER}</h1>
          <div role="group" aria-label="What is it about?" className="flex flex-col gap-2"><Label>What is it about?</Label>
            <div className="flex flex-wrap gap-2">{ENQUIRY_TYPES.map((t) => <Chip key={t} on={etype === t} onClick={() => setEtype(t)}>{t}</Chip>)}</div></div>
          <div className="flex flex-col gap-2"><Label htmlFor="pf-msg">Your message</Label><Textarea id="pf-msg" rows={4} placeholder="Who you are, and what you would like to discuss" /></div>
          <div className="flex flex-col gap-2"><Label htmlFor="pf-mail">Your email</Label>
            <Input id="pf-mail" type="email" placeholder="name@company.com" value={email} aria-invalid={emailErr} onChange={(e) => { setEmail(e.target.value); setEmailErr(false); }} />
            {emailErr && <p className="text-xs font-medium text-destructive">Add an email so {OWNER} can reply.</p>}
            <p className="text-xs text-muted-foreground">{OWNER} sees your name, organization and this email. Nothing else.</p></div>
          <Button type="button" className="w-full" onClick={() => { if (!EMAIL_RE.test(email.trim())) { setEmailErr(true); return; } setLast("enquiry"); setView("enquirySent"); }}>Send enquiry</Button>
          <Button type="button" variant="ghost" className="w-full" onClick={() => setView("open")}>Back</Button>
        </section>
      )}

      {view === "enquirySent" && (
        <section className="flex flex-col gap-4" aria-label="Enquiry sent">
          <Alert role="status"><AlertDescription><b>Enquiry sent.</b></AlertDescription></Alert>
          <p className="text-sm text-muted-foreground">{OWNER} decides whether to reply. Replies reach the email you gave. She chose to be open to the kinds of message in the tags above, so this is expected.</p>
        </section>
      )}

      {view === "flag" && (
        <section className="flex flex-col gap-4" aria-labelledby="pf-flag">
          <h1 id="pf-flag" className="text-3xl font-black tracking-tight">What looks wrong?</h1>
          <div role="group" aria-label="Choose one" className="flex flex-col gap-2"><Label>Choose one</Label>
            <div className="flex flex-wrap gap-2">{FLAG_REASONS.map((r) => <Chip key={r} on={reason === r} onClick={() => setReason(r)}>{r}</Chip>)}</div></div>
          <div className="flex flex-col gap-2"><Label htmlFor="pf-note">Details <span className="font-normal text-muted-foreground">(optional)</span></Label><Textarea id="pf-note" rows={3} />
            <p className="text-xs text-muted-foreground">Proposed: {OWNER} is told, and the credit shows “Disputed” while Kretopia reviews it.</p></div>
          <Button type="button" className="w-full" onClick={() => { setWork((w) => flagCredit(w, reason, now())); setLast("flag"); setView("flagSent"); }}>Send flag</Button>
          <Button type="button" variant="ghost" className="w-full" onClick={() => setView("open")}>Back</Button>
        </section>
      )}

      {view === "flagSent" && (
        <section className="flex flex-col gap-4" aria-label="Flag sent">
          <Alert role="status"><AlertDescription><b>Flag sent.</b></AlertDescription></Alert>
          <div className="flex flex-wrap gap-2"><DisputedBadge /></div>
          <p className="text-sm text-muted-foreground">The credit shows “Disputed · under review” (proposed). {OWNER} is told, and can correct it or answer. Every step is kept in its history.</p>
        </section>
      )}

      {(view === "confirmed" || view === "enquirySent" || view === "flagSent") && (
        <div className="flex flex-col gap-2" data-last={last}>
          <Button type="button" variant="outline" className="w-full" onClick={() => setView("open")}>Back to the credit</Button>
          <Button type="button" variant="ghost" className="w-full" onClick={() => { setWork(initialWork ?? sampleWork(now())); setView("gate"); setCode(""); setEmail(""); setLast(null); setCodeNote(""); }}>Start over (preview)</Button>
        </div>
      )}
    </PreviewShell>
  );
}

export default RecipientView;
