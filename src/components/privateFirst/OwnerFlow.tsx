import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowLeft, Eye, FileText, Link2, Lock, Share2, ShieldCheck, UserPlus } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SegmentedToggle } from "@/components/ui/segmented-toggle";
import { CHOICE_CHIP, CHOICE_CHIP_OFF, CHOICE_CHIP_ON } from "@/components/ui/choice-chip";
import { EvidenceStateBadge } from "@/components/credits/EvidenceStateBadge";
import { cn } from "@/lib/utils";
import {
  EVIDENCE_KIND_LABEL, EXPIRY_LABEL, INTENT_LABEL, OWNERSHIP_LABEL, PURPOSE_LABEL, STATUS_LABEL,
  addEvidence, audienceView, createWork, evidenceStateOf, isShareLive, offerCredit, requestCoSign, revokeShare, saveNewVersion, setDetails, setPublished, shareVersion, tagsOf, toggleIntent, visibilityOf,
  type Audience, type EvidenceKind, type Intent, type Ownership, type PrivateWork, type ShareExpiry, type SharePurpose, type WorkStatus,
} from "@/lib/privateFirstCredits";
import { ActionRow, DisputedBadge, Eyebrow, PreviewShell, TagRow, TextAction } from "./parts";

type Step = "add" | "saved" | "visibility" | "share" | "shared" | "give";
const STEP_ORDER: Step[] = ["add", "saved", "visibility", "share"];
const STEP_NAME = ["Add", "Check", "Visibility", "Share"];
const EVIDENCE_CHOICES: EvidenceKind[] = ["link", "file", "note"];
const SAMPLE_EVIDENCE: Record<EvidenceKind, string> = { link: "Release page", file: "session-export.wav", note: "Session on 3 Sep", studio: "Studio project record" };

/** Chips are radio-like buttons with the app's shared chip classes. */
function Chip({ on, onClick, children, radio = false }: { on?: boolean; onClick: () => void; children: React.ReactNode; radio?: boolean }) {
  return (
    <button type="button" onClick={onClick} {...(radio ? { role: "radio", "aria-checked": !!on } : { "aria-pressed": on === undefined ? undefined : !!on })} className={cn(CHOICE_CHIP, on ? CHOICE_CHIP_ON : CHOICE_CHIP_OFF)}>
      {children}
    </button>
  );
}

export function OwnerFlow({ now = () => new Date() }: { now?: () => Date }) {
  const [step, setStep] = useState<Step>("add");
  const [work, setWork] = useState<PrivateWork | null>(null);
  const [draft, setDraft] = useState({ title: "Tide Lines", role: "Lead track producer", link: "" });
  const [titleErr, setTitleErr] = useState(false);
  const [studioHidden, setStudioHidden] = useState(false);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [evidenceOpen, setEvidenceOpen] = useState(false);
  const [audience, setAudience] = useState<Audience>("me");
  const [shareDraft, setShareDraft] = useState<{ email: string; purpose: SharePurpose; expiry: ShareExpiry }>({ email: "dana@example.com", purpose: "pitch", expiry: "7d" });
  const [emailErr, setEmailErr] = useState<string | null>(null);
  const [give, setGive] = useState({ who: "", role: "" });
  const [giveErr, setGiveErr] = useState(false);
  const [note, setNote] = useState("");

  const t = now();
  const visibility = work ? visibilityOf(work, t) : "private";
  const stepIndex = STEP_ORDER.indexOf(step);
  const update = (fn: (w: PrivateWork) => PrivateWork) => setWork((w) => (w ? fn(w) : w));

  const back: Partial<Record<Step, Step>> = { saved: "add", visibility: "saved", share: "visibility", shared: "saved", give: "saved" };
  const visLabel = visibility === "public" ? "Public credit" : visibility === "shared" ? "Shared with 1" : "Only you";

  const save = () => {
    const res = createWork(draft, t);
    if (!res.ok) { setTitleErr(true); return; }
    setTitleErr(false);
    setWork(res.work);
    setStep("saved");
  };

  const useStudio = () => {
    const res = createWork({ title: "Night Bus", role: "Mixing engineer" }, t);
    if (!res.ok) return;
    setDraft({ title: "Night Bus", role: "Mixing engineer", link: "" });
    setStudioHidden(true);
  };

  const evidenceState = work ? evidenceStateOf(work) : "claimed";
  const view = work ? audienceView(work, audience, t) : null;

  const footer = useMemo(() => {
    if (step === "add") return { label: "Save privately", onClick: save };
    if (step === "saved") return { label: "Choose who sees it", onClick: () => setStep("visibility") };
    if (step === "visibility") return { label: "Share a version", onClick: () => setStep("share") };
    if (step === "share") return { label: `Send version ${work?.version ?? 1}`, onClick: () => {
      if (!work) return;
      const res = shareVersion(work, shareDraft, t);
      if (res.ok === false) { setEmailErr(res.error === "email_required" ? "Add their email so we can send the code." : "That email does not look right."); return; }
      setEmailErr(null); setWork(res.work); setStep("shared");
    } };
    if (step === "give") return { label: "Send credit offer", onClick: () => {
      if (!work) return;
      const res = offerCredit(work, give.who, give.role, t);
      if (!res.ok) { setGiveErr(true); return; }
      setGiveErr(false); setWork(res.work); setStep("saved");
    } };
    return { label: "Back to my work", onClick: () => setStep("saved") };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step, work, draft, shareDraft, give]);

  return (
    <PreviewShell>
      <header className="flex min-h-11 items-center gap-2">
        {step !== "add" && back[step] && (
          <Button type="button" variant="ghost" size="icon" aria-label="Back" onClick={() => setStep(back[step] as Step)}><ArrowLeft className="h-5 w-5" /></Button>
        )}
        <Eyebrow>My work</Eyebrow>
        <span className="ml-auto inline-flex items-center gap-1.5 rounded-full border border-border px-3 py-1 text-xs font-medium" role="status">
          {visibility === "private" ? <Lock className="h-3.5 w-3.5" aria-hidden /> : <Share2 className="h-3.5 w-3.5" aria-hidden />}{visLabel}
        </span>
      </header>

      {stepIndex >= 0 && (
        <div role="img" aria-label={`Step ${stepIndex + 1} of 4: ${STEP_NAME[stepIndex]}`}>
          <div className="flex gap-1.5">{STEP_ORDER.map((s, i) => <span key={s} className={cn("h-1 flex-1 rounded-full", i <= stepIndex ? "bg-foreground" : "bg-border")} />)}</div>
          <p className="mt-2 text-xs text-muted-foreground">Step {stepIndex + 1} of 4: {STEP_NAME[stepIndex]}</p>
        </div>
      )}

      {step === "add" && (
        <section className="flex flex-col gap-4" aria-labelledby="pf-add">
          <h1 id="pf-add" className="text-3xl font-black tracking-tight">Add a work</h1>
          <p className="text-sm text-muted-foreground">Start with what you made. You decide later who sees it.</p>
          <div className="flex flex-col gap-2">
            <Label htmlFor="pf-title">Work</Label>
            <Input id="pf-title" value={draft.title} placeholder="Title of the work" aria-invalid={titleErr} aria-describedby={titleErr ? "pf-title-err" : undefined} onChange={(e) => { setDraft({ ...draft, title: e.target.value }); setTitleErr(false); }} />
            {titleErr && <p id="pf-title-err" className="text-xs font-medium text-destructive">Add a title to save this work.</p>}
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="pf-role">What you did</Label>
            <Input id="pf-role" value={draft.role} placeholder="Your role" onChange={(e) => setDraft({ ...draft, role: e.target.value })} />
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="pf-link">Evidence link <span className="font-normal text-muted-foreground">(optional)</span></Label>
            <Input id="pf-link" value={draft.link} placeholder="Paste a link to the work" onChange={(e) => setDraft({ ...draft, link: e.target.value })} />
          </div>
          <Card><CardContent className="flex items-start gap-3 p-4">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-border bg-muted" aria-hidden><Lock className="h-5 w-5" /></span>
            <div><p className="font-bold">Private by default</p><p className="text-sm text-muted-foreground">Only you can see this. Nobody is notified. Nothing appears on your Passport.</p></div>
          </CardContent></Card>
          {!studioHidden && (
            <Card className="border-dashed"><CardContent className="flex flex-col gap-2 p-4">
              <Eyebrow>Suggested from Studio</Eyebrow>
              <p className="font-bold">Night Bus · mixing engineer</p>
              <p className="text-xs text-muted-foreground">Finished in Studio on 18 Dec. Nothing is added unless you choose it.</p>
              <div className="flex gap-2"><Button type="button" size="sm" variant="outline" onClick={useStudio}>Use as a credit</Button><Button type="button" size="sm" variant="ghost" onClick={() => setStudioHidden(true)}>Not now</Button></div>
            </CardContent></Card>
          )}
        </section>
      )}

      {step === "saved" && work && (
        <section className="flex flex-col gap-4" aria-label="Saved work">
          <Alert role="status"><AlertDescription><b>Saved privately.</b> Only you can see it.</AlertDescription></Alert>
          <Card><CardContent className="flex flex-col gap-3 p-4">
            <p className="text-2xl font-black tracking-tight">{work.title}</p>
            <p className="text-sm text-muted-foreground">{work.role || "Role not added"}</p>
            <div className="flex flex-wrap gap-2"><EvidenceStateBadge state={evidenceState} size="md" /></div>
            <TagRow tags={tagsOf(work)} />
            <p className="text-xs text-muted-foreground">{evidenceState === "claimed" ? "Your statement. Not yet confirmed by anyone." : "Still private until you share it."}</p>
            {work.evidence.length > 0 && (
              <div className="flex flex-col gap-2 border-t border-border pt-3">
                <Eyebrow>Evidence · {work.evidence.length} {work.evidence.length === 1 ? "item" : "items"}</Eyebrow>
                {work.evidence.map((e) => (
                  <div key={e.id}><p className="text-sm font-bold">{EVIDENCE_KIND_LABEL[e.kind]} · {e.label}</p><p className="text-xs text-muted-foreground">added {new Date(e.addedOn).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}</p></div>
                ))}
              </div>
            )}
          </CardContent></Card>
          {work.creditOffer && <Alert role="status"><AlertDescription><b>Credit offered.</b> {work.creditOffer.who} will be asked to confirm “{work.creditOffer.role}”. Nothing changes until they answer.</AlertDescription></Alert>}

          <Eyebrow>Make it stronger</Eyebrow>
          <ActionRow icon={<UserPlus className="h-5 w-5" />} title={work.coSignRequested ? "Co-Sign requested" : "Ask someone to Co-Sign"} hint={work.coSignRequested ? "Waiting for the answer. Nothing changes until they confirm." : "A collaborator confirms your role. No rights are given."} onClick={() => update((w) => requestCoSign(w, now()))} />
          <ActionRow icon={<UserPlus className="h-5 w-5" />} title="Give someone credit" hint="Name a person who worked on it. They confirm or correct it." onClick={() => setStep("give")} />
          <ActionRow icon={<FileText className="h-5 w-5" />} title="Add evidence" hint="A link, a file or a dated note. Add as many as you like." trailing={<span className="text-xs font-bold text-muted-foreground">{evidenceOpen ? "Hide" : "Add"}</span>} expanded={evidenceOpen} onClick={() => setEvidenceOpen((o) => !o)} />
          {evidenceOpen && (
            <Card><CardContent className="flex flex-col gap-3 p-4">
              <p className="text-sm font-semibold">What are you adding?</p>
              <div className="flex flex-wrap gap-2">{EVIDENCE_CHOICES.map((k) => <Chip key={k} onClick={() => update((w) => addEvidence(w, k, SAMPLE_EVIDENCE[k], now()))}>{EVIDENCE_KIND_LABEL[k]}</Chip>)}</div>
              <p className="text-xs text-muted-foreground">Each item is dated when you add it. It stays private until you share a version.</p>
            </CardContent></Card>
          )}
          <ActionRow icon={<ShieldCheck className="h-5 w-5" />} title="Add details" hint="Optional. Status, what you are open to, and who owns it." trailing={<span className="text-xs font-bold text-muted-foreground">{detailsOpen ? "Hide" : "Add"}</span>} expanded={detailsOpen} onClick={() => setDetailsOpen((o) => !o)} />
          {detailsOpen && (
            <Card><CardContent className="flex flex-col gap-4 p-4">
              <div role="group" aria-label="Status" className="flex flex-col gap-2"><Label>Status</Label>
                <div className="flex flex-wrap gap-2">{(Object.keys(STATUS_LABEL) as WorkStatus[]).map((s) => <Chip key={s} on={work.status === s} onClick={() => update((w) => setDetails(w, { status: w.status === s ? null : s }))}>{STATUS_LABEL[s]}</Chip>)}</div></div>
              <div role="group" aria-label="Open to" className="flex flex-col gap-2"><Label>Open to</Label>
                <div className="flex flex-wrap gap-2">{(Object.keys(INTENT_LABEL) as Intent[]).map((i) => <Chip key={i} on={work.intents.includes(i)} onClick={() => update((w) => setDetails(w, { intents: toggleIntent(w.intents, i) }))}>{INTENT_LABEL[i]}</Chip>)}</div>
                <p className="text-xs text-muted-foreground">Shown only on a version you share. Nobody is contacted.</p></div>
              <div role="radiogroup" aria-label="Who owns it" className="flex flex-col gap-2"><Label>Who owns it</Label>
                <div className="flex flex-wrap gap-2">{(Object.keys(OWNERSHIP_LABEL) as Ownership[]).map((o) => <Chip key={o} radio on={work.ownership === o} onClick={() => update((w) => setDetails(w, { ownership: w.ownership === o ? null : o }))}>{OWNERSHIP_LABEL[o]}</Chip>)}</div>
                <p className="text-xs text-muted-foreground">Your statement, not proof. This is separate from what you did (your role).</p></div>
            </CardContent></Card>
          )}
        </section>
      )}

      {step === "give" && (
        <section className="flex flex-col gap-4" aria-labelledby="pf-give">
          <h1 id="pf-give" className="text-3xl font-black tracking-tight">Give someone credit</h1>
          <p className="text-sm text-muted-foreground">Name a person who worked on {work?.title}. They confirm it, or suggest a correction. Nothing is public until they accept.</p>
          <div className="flex flex-col gap-2"><Label htmlFor="pf-give-who">Who</Label>
            <Input id="pf-give-who" value={give.who} placeholder="Name or email" aria-invalid={giveErr} onChange={(e) => { setGive({ ...give, who: e.target.value }); setGiveErr(false); }} />
            {giveErr && <p className="text-xs font-medium text-destructive">Say who you are crediting.</p>}</div>
          <div className="flex flex-col gap-2"><Label htmlFor="pf-give-role">Their role</Label>
            <Input id="pf-give-role" value={give.role} placeholder="For example: mixing engineer" onChange={(e) => setGive({ ...give, role: e.target.value })} /></div>
          <p className="text-xs text-muted-foreground">They see the title, the role you name and your name. They see nothing else of yours.</p>
        </section>
      )}

      {step === "visibility" && work && view && (
        <section className="flex flex-col gap-4" aria-labelledby="pf-vis">
          <h1 id="pf-vis" className="text-3xl font-black tracking-tight">Who sees what</h1>
          <SegmentedToggle label="Audience" value={audience} onChange={(id) => setAudience(id as Audience)} options={[{ id: "me", label: "Only me" }, { id: "public", label: "Public Passport" }, { id: "named", label: "Named people" }]} />
          <Eyebrow>{audience === "me" ? "Your own view" : audience === "public" ? "What a visitor to your Passport sees" : "What the named person sees"}</Eyebrow>
          {view.visible ? (
            <Card><CardContent className="flex flex-col gap-3 p-4">
              <p className="text-2xl font-black tracking-tight">{work.title}</p>
              <p className="text-sm text-muted-foreground">{work.role}</p>
              <div className="flex flex-wrap items-center gap-2"><EvidenceStateBadge state={evidenceState} size="md" />{work.dispute && <DisputedBadge />}</div>
              {audience === "me" && <TagRow tags={[...tagsOf(work), ...(work.ownership ? [OWNERSHIP_LABEL[work.ownership]] : [])]} />}
            </CardContent></Card>
          ) : (
            <Card><CardContent className="flex flex-col items-center gap-2 p-7 text-center">
              <Eye className="h-6 w-6 text-muted-foreground" aria-hidden />
              <p className="text-lg font-bold">{audience === "public" ? "Nothing is public yet" : "Nothing shared yet"}</p>
              <p className="text-sm text-muted-foreground">{audience === "public" ? "A visitor sees nothing from this work, not even that it exists." : "Only the person you name can open the version you choose."}</p>
            </CardContent></Card>
          )}
          <p className="text-xs text-muted-foreground">{view.hiddenNote}</p>
          {audience === "public" && (work.published
            ? <Button type="button" variant="outline" className="w-full" onClick={() => update((w) => setPublished(w, false, now()))}>Unpublish this credit</Button>
            : <Button type="button" variant="outline" className="w-full" onClick={() => update((w) => setPublished(w, true, now()))}>Publish this one credit</Button>)}
          <Link to="/shared-work" className="min-h-11 text-center text-sm font-semibold underline underline-offset-4">See it as the person who opens the link</Link>
        </section>
      )}

      {step === "share" && work && (
        <section className="flex flex-col gap-4" aria-labelledby="pf-share">
          <h1 id="pf-share" className="text-3xl font-black tracking-tight">Share a version</h1>
          <p className="text-sm text-muted-foreground">One person, one version, for one reason. You can revoke it any time.</p>
          <div className="flex flex-col gap-2"><Label htmlFor="pf-who">Who (email)</Label>
            <Input id="pf-who" type="email" value={shareDraft.email} placeholder="Their email" aria-invalid={!!emailErr} onChange={(e) => { setShareDraft({ ...shareDraft, email: e.target.value }); setEmailErr(null); }} />
            {emailErr && <p className="text-xs font-medium text-destructive">{emailErr}</p>}</div>
          <div role="group" aria-label="Why" className="flex flex-col gap-2"><Label>Why</Label>
            <div className="flex flex-wrap gap-2">{(Object.keys(PURPOSE_LABEL) as SharePurpose[]).map((p) => <Chip key={p} on={shareDraft.purpose === p} onClick={() => setShareDraft({ ...shareDraft, purpose: p })}>{PURPOSE_LABEL[p]}</Chip>)}</div></div>
          <Card><CardContent className="flex flex-col gap-1 p-4">
            <Eyebrow>Version</Eyebrow><p className="font-bold">Version {work.version} · saved today</p>
            <p className="text-xs text-muted-foreground">They see this version only. Changing the work later makes a new version. Earlier ones are kept.</p>
          </CardContent></Card>
          <div role="group" aria-label="Link expires" className="flex flex-col gap-2"><Label>Link expires</Label>
            <div className="flex flex-wrap gap-2">{(Object.keys(EXPIRY_LABEL) as ShareExpiry[]).map((x) => <Chip key={x} on={shareDraft.expiry === x} onClick={() => setShareDraft({ ...shareDraft, expiry: x })}>{EXPIRY_LABEL[x]}</Chip>)}</div></div>
          <p className="text-xs text-muted-foreground">Kretopia emails them a one-time code to open it. No account needed to read, and no download.</p>
        </section>
      )}

      {step === "shared" && work && (
        <section className="flex flex-col gap-4" aria-labelledby="pf-shared">
          <h1 id="pf-shared" className="text-3xl font-black tracking-tight">Where this work is shared</h1>
          <Card><CardContent className="flex items-center gap-3 p-4"><Lock className="h-5 w-5" aria-hidden /><div><p className="font-bold">Private record</p><p className="text-xs text-muted-foreground">Only you</p></div></CardContent></Card>
          {work.share && (
            <Card><CardContent className="flex flex-col gap-3 p-4">
              <div className="flex items-center gap-3"><Link2 className="h-5 w-5" aria-hidden /><div className="min-w-0"><p className="truncate font-bold">{work.share.email}</p>
                <p className="text-xs text-muted-foreground">{work.share.revoked ? "Revoked. The link no longer works." : `Named share · v${work.share.version} · ${PURPOSE_LABEL[work.share.purpose].toLowerCase()} · ${EXPIRY_LABEL[work.share.expiry]}`}</p></div></div>
              {isShareLive(work.share, t) && (
                <>
                  <Button type="button" variant="outline" className="w-full" onClick={() => setNote(`Link copied. It opens only with a code sent to ${work.share?.email}.`)}>Send the link</Button>
                  <Button type="button" variant="outline" className="w-full" onClick={() => { const res = revokeShare(work, now()); if (res.ok) { setWork(res.work); setNote("Access revoked."); } }}>Revoke access</Button>
                  <Link to="/shared-work" className="text-center text-sm font-semibold underline underline-offset-4">See what they see</Link>
                </>
              )}
              <p className="min-h-0 text-xs text-muted-foreground" role="status" aria-live="polite">{note}</p>
            </CardContent></Card>
          )}
          <Card><CardContent className="flex flex-col gap-2 p-4">
            <Eyebrow>History</Eyebrow>
            {work.history.map((h, i) => <p key={`${h.on}-${i}`} className="border-t border-border pt-2 text-sm">{h.text} · {new Date(h.on).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}</p>)}
            <Button type="button" size="sm" variant="outline" className="mt-1 self-start" onClick={() => { update((w) => saveNewVersion(w, now())); setNote(`Version ${work.version + 1} saved. ${work.share?.email ?? "They"} still sees version ${work.share?.version ?? 1} until you share again.`); }}>Save a new version</Button>
          </CardContent></Card>
          <p className="text-xs text-muted-foreground">Revoking works at the next request. A copy someone already downloaded cannot be recalled.</p>
        </section>
      )}

      <div className="sticky bottom-0 -mx-4 flex flex-col gap-2 border-t border-border bg-background px-4 pb-4 pt-3">
        <Button type="button" className="w-full" onClick={footer.onClick}>{footer.label}</Button>
        {step === "shared" && <Button type="button" variant="ghost" className="w-full" onClick={() => { setWork(null); setDraft({ title: "", role: "", link: "" }); setStudioHidden(false); setStep("add"); setNote(""); setDetailsOpen(false); setEvidenceOpen(false); setAudience("me"); setGive({ who: "", role: "" }); }}>Add another work</Button>}
      </div>
    </PreviewShell>
  );
}

export default OwnerFlow;
