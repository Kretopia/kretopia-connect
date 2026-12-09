import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Button } from "@/components/ui/button";
import { BENEFITS, FOUR_FACTS, JOURNEY, MANDATORY_LINES, MISSIONS, PRIVACY_NOTICE } from "@/content/foundingCircle";

const card = "rounded-2xl border border-border bg-card p-4";
const kicker = "text-xs font-semibold uppercase tracking-wide text-muted-foreground";

/** The four facts and the three mandatory lines: always visible, never behind a disclosure. */
export function FactsSection() {
  return (
    <section aria-label="The four facts" className="space-y-3">
      <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {FOUR_FACTS.map((f) => (
          <li key={f.title} className={card}>
            <h2 className="text-base font-semibold text-foreground">{f.title}</h2>
            <p className="mt-1 text-sm text-muted-foreground">{f.body}</p>
          </li>
        ))}
      </ul>
      <ul className="space-y-0.5 text-sm font-medium text-foreground">
        {MANDATORY_LINES.map((l) => <li key={l}>{l}</li>)}
      </ul>
    </section>
  );
}

export function JourneySection() {
  return (
    <section id="how-it-works" aria-labelledby="fc-journey" className="space-y-3 scroll-mt-24">
      <h2 id="fc-journey" className="text-xl font-semibold text-foreground">{JOURNEY.title}</h2>
      <ol className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {JOURNEY.steps.map((s) => (
          <li key={s.n} className={card}>
            <p className={kicker}>{s.n}</p>
            <h3 className="mt-1 text-base font-semibold text-foreground">{s.title}</h3>
            <p className="mt-1 text-sm text-muted-foreground">{s.body}</p>
          </li>
        ))}
      </ol>
      <ul className="grid gap-3 sm:grid-cols-3" aria-label="The clocks">
        {JOURNEY.clocks.map((c) => (
          <li key={c.figure} className={card}>
            <p className="text-lg font-semibold text-foreground">{c.figure}</p>
            <p className="text-sm text-muted-foreground">{c.label}</p>
          </li>
        ))}
      </ul>
      <p className="text-sm text-muted-foreground">{JOURNEY.keepAccount}</p>
    </section>
  );
}

function Disclosure({ title, children, id }: { title: string; children: React.ReactNode; id: string }) {
  return (
    <Collapsible className={card}>
      <CollapsibleTrigger asChild>
        <Button variant="ghost" className="min-h-11 w-full justify-between px-0 text-base font-semibold" id={id}>{title}</Button>
      </CollapsibleTrigger>
      <CollapsibleContent className="space-y-3 pt-2" aria-labelledby={id}>{children}</CollapsibleContent>
    </Collapsible>
  );
}

export function MissionsSection() {
  return (
    <Disclosure id="fc-missions" title={MISSIONS.title}>
      <ul className="space-y-2">
        {MISSIONS.core.map((m) => <li key={m.title}><span className="font-medium text-foreground">{m.title}.</span> <span className="text-sm text-muted-foreground">{m.body}</span></li>)}
      </ul>
      <p className="text-sm text-foreground">{MISSIONS.impactIntro}</p>
      <ul className="space-y-2">
        {MISSIONS.impact.map((m) => <li key={m.title}><span className="font-medium text-foreground">{m.title}.</span> <span className="text-sm text-muted-foreground">{m.body}</span></li>)}
      </ul>
      <p className="text-sm text-muted-foreground">{MISSIONS.integrity}</p>
      <p className="text-sm text-muted-foreground">{JOURNEY.noRecruiting}</p>
    </Disclosure>
  );
}

export function BenefitsSection() {
  return (
    <section aria-labelledby="fc-benefits" className="space-y-3">
      <h2 id="fc-benefits" className="text-xl font-semibold text-foreground">{BENEFITS.title}</h2>
      <p className="text-sm text-muted-foreground">{BENEFITS.intro}</p>
      <ul className="grid gap-3 md:grid-cols-3">
        {BENEFITS.tiers.map((t) => (
          <li key={t.label} className={card}>
            <p className={kicker}>{t.label}</p>
            <h3 className="mt-1 text-base font-semibold text-foreground">{t.heading}</h3>
            <p className="mt-1 text-sm text-muted-foreground">{t.body}</p>
          </li>
        ))}
      </ul>
      <p className="text-sm text-muted-foreground">{BENEFITS.notIncluded}</p>
      <p className="text-sm text-muted-foreground">{BENEFITS.fairness}</p>
      <p className="text-sm text-muted-foreground">{BENEFITS.distinction}</p>
      <p className="text-sm text-muted-foreground">{BENEFITS.commit}</p>
    </section>
  );
}

/** The notice is a DRAFT and says so, in the same place a final notice will sit. */
export function PrivacyNotice({ open }: { open?: boolean }) {
  return (
    <Collapsible className={card} defaultOpen={open}>
      <CollapsibleTrigger asChild>
        <Button variant="ghost" className="min-h-11 w-full justify-between px-0 text-base font-semibold">{PRIVACY_NOTICE.title} (draft)</Button>
      </CollapsibleTrigger>
      <CollapsibleContent className="space-y-3 pt-2">
        <p role="note" className="rounded-lg border border-border bg-muted px-3 py-2 text-sm font-medium text-foreground">{PRIVACY_NOTICE.draftLabel}</p>
        <dl className="space-y-2">
          {PRIVACY_NOTICE.points.map((p) => (
            <div key={p.heading}>
              <dt className="text-sm font-medium text-foreground">{p.heading}</dt>
              <dd className="text-sm text-muted-foreground">{p.body}</dd>
            </div>
          ))}
        </dl>
      </CollapsibleContent>
    </Collapsible>
  );
}
