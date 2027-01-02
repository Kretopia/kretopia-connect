import { useState } from "react";
import { KretopiaIcon, type KretopiaIconName } from "@/components/pricing/KretopiaIcon";
import { OutlineCta } from "@/components/public/PublicCta";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Flow, type FlowStep } from "@/components/flows";
import { SectionHead } from "@/components/landing/kretopia/SectionHead";
import { ClosingCta } from "@/components/landing/kretopia/ClosingCta";
import { JOIN_LABEL } from "@/components/public/PublicCta";
import "@/components/landing/kretopia/landing-sections.css";
import "./FeatureValueFlow.css";

export interface AudienceCopy {
  heading: string;
  rows: { icon: KretopiaIconName; title: string; text: string }[];
}

export interface FeatureValueFlowContent {
  value: { title: string; accent: string; side: string; creative: AudienceCopy; company: AudienceCopy; note?: string };
  flow: { title: string; accent: string; side: string; label: string; steps: FlowStep[] };
  closing: { lead: string; phrases: readonly string[]; text: string };
}

const SIGN_UP = "/auth?tab=signup";

const AudienceSwitch = ({ creative, company }: { creative: AudienceCopy; company: AudienceCopy }) => {
  const [who, setWho] = useState("creative");
  const panels = [
    { id: "creative", copy: creative, cta: "Join as a creative" },
    { id: "company", copy: company, cta: "Join as a company" },
  ];
  return (
    <div className="kt-ft-aud">
      <Tabs value={who} onValueChange={setWho}>
        <TabsList aria-label="I am" className="kt-ft-tabs">
          <TabsTrigger value="creative" className="kt-ft-tab">
            <KretopiaIcon name="profile" size={14} aria-hidden />
            I&apos;m a creative
          </TabsTrigger>
          <TabsTrigger value="company" className="kt-ft-tab">
            <KretopiaIcon name="company" size={14} aria-hidden />
            I&apos;m a company
          </TabsTrigger>
        </TabsList>
        {panels.map(({ id, copy, cta }) => (
          <TabsContent key={id} value={id} className="kt-ft-pan">
            <div className="kt-ft-pan-l">
              <h3>{copy.heading}</h3>
              <OutlineCta to={SIGN_UP}>{cta}</OutlineCta>
            </div>
            <ul className="kt-ft-rows">
              {copy.rows.map((r) => (
                <li key={r.title}>
                  <span className="kt-ft-ico">
                    <KretopiaIcon name={r.icon} size={16} aria-hidden />
                  </span>
                  <div>
                    <strong>{r.title}</strong>
                    <p>{r.text}</p>
                  </div>
                </li>
              ))}
            </ul>
          </TabsContent>
        ))}
      </Tabs>
    </div>
  );
};

/** Sections II (What you get) and III (How it flows) of a feature page, then its closing call, as the public site draws them. `idPrefix` keeps the heading ids unique on a page. */
export const FeatureValueFlow = ({ value, flow, closing, idPrefix }: FeatureValueFlowContent & { idPrefix: string }) => (
  <div className="landing-theme isolate kt">
    <section className="kt-sec" aria-labelledby={`${idPrefix}-value-title`}>
      <div className="kt-wrap">
        <SectionHead id={`${idPrefix}-value-title`} eyebrow="II — What you get" title={value.title} accent={value.accent} side={value.side} />
        <AudienceSwitch creative={value.creative} company={value.company} />
        {value.note && <p className="kt-ft-foot kt-ft-note">{value.note}</p>}
      </div>
    </section>
    <section className="kt-sec" aria-labelledby={`${idPrefix}-flow-title`}>
      <div className="kt-wrap">
        <SectionHead id={`${idPrefix}-flow-title`} eyebrow="III — How it flows" title={flow.title} accent={flow.accent} side={flow.side} />
        <Flow label={flow.label} title={flow.label} steps={flow.steps} layout="horizontal" playback actionLabel="What you do" outcomeLabel="Good to know" />
      </div>
    </section>
    <ClosingCta
      lead={closing.lead}
      phrases={closing.phrases}
      text={closing.text}
      primary={{ label: JOIN_LABEL, to: SIGN_UP }}
      secondary={{ label: "Sign in", to: "/auth?tab=signin" }}
    />
  </div>
);
