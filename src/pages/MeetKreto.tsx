import { useState, type CSSProperties } from "react";
import { FeaturePageHeader } from "@/components/public/PublicPageHeader";
import { PageTransition } from "@/components/PageTransition";
import { SEO } from "@/components/SEO";
import { ClosingCta } from "@/components/landing/kretopia/ClosingCta";
import { KretoPerspectives } from "@/components/brand/kreto-perspectives/KretoPerspectives";
import { SectionHead } from "@/components/landing/kretopia/SectionHead";
import { KretoChatWindow } from "@/components/landing/kretopia/KretoMoveStack";
import { KretopiaIcon, type KretopiaIconName } from "@/components/pricing/KretopiaIcon";
import { GlassCta, JOIN_LABEL, OutlineCta } from "@/components/public/PublicCta";
import { useHashScroll } from "@/hooks/useHashScroll";
import { useTrail } from "@/hooks/useTrail";
import { Link } from "react-router-dom";
import kretoAwaitingApproval from "@/assets/brand/kreto/library/awaiting-approval.webp";
import "@/components/landing/kretopia/landing-sections.css";
import "./MeetKreto.css";

interface Item {
  icon: KretopiaIconName;
  name: string;
  text: string;
}

const INTRO = "Your AI Executive Producer, connecting your creative identity, opportunities and projects to help you prepare and move your work forward.";

const BENEFITS: Item[] = [
  { icon: "creative-circle", name: "Context-aware", text: "Understands your work through the information available within your authorised context." },
  { icon: "connection-path", name: "Connected", text: "Brings together relevant information across your creative identity, opportunities and projects." },
  { icon: "generate", name: "Action-oriented", text: "Helps turn intentions into practical next steps." },
];

/** One capability, and the invented example it shows in "In practice". Nothing here is a live answer. */
interface Capability extends Item {
  request: string;
  lead: string;
  draft: string[];
  list?: boolean;
  review: string;
}

const CAPABILITIES: Capability[] = [
  {
    icon: "passport",
    name: "Improve my Passport",
    text: "Refine how you present your professional identity and experience.",
    request: "Help me improve my Passport. I edit documentaries and short films.",
    lead: "I’d highlight your editing experience in three ways.",
    draft: ["Open with one line on your editing focus.", "List your two most recent credits, with your role on each.", "Feature one finished project first."],
    list: true,
    review: "Suggestions only. Nothing changes on your Passport until you apply it.",
  },
  {
    icon: "scout",
    name: "Find matching opportunities",
    text: "Explore opportunities relevant to your creative direction.",
    request: "I direct music videos. What kind of opportunities should I look for?",
    lead: "I’d start with briefs that call for a music video director.",
    draft: ["Focus on music video and short-form commercial briefs.", "Look for roles that ask for a director or creative lead.", "Compare the compensation and timeline before you respond."],
    list: true,
    review: "A starting point to explore. You choose which opportunities to open and whether to respond.",
  },
  {
    icon: "edit",
    name: "Draft a pitch",
    text: "Prepare a proposal around your ideas and objectives.",
    request: "Draft a short pitch for a documentary about a neighbourhood sound studio.",
    lead: "Here’s a first draft of your documentary pitch.",
    draft: ["A short documentary following one neighbourhood sound studio through a year of sessions, from first demos to the final mix."],
    review: "Draft only. Edit it before you use it.",
  },
  {
    icon: "send",
    name: "Prepare a follow-up",
    text: "Draft a message to continue a professional conversation.",
    request: "Prepare a follow-up for the creative director I met at last week’s screening.",
    lead: "Here’s a follow-up you can personalise before sending.",
    draft: ["Hello Sam, it was a pleasure to meet you at the screening. I would be glad to continue the conversation about your next project…"],
    review: "Draft only. Nothing is sent until you approve it.",
  },
];

const STAGES: { icon: KretopiaIconName; name: string; text: string }[] = [
  { icon: "search", name: "Understand", text: "Clarify your objective and relevant context." },
  { icon: "scout", name: "Explore", text: "Consider available information and possibilities." },
  { icon: "edit", name: "Prepare", text: "Develop a draft, proposal or practical next step." },
  { icon: "task", name: "Review", text: "Examine and refine the proposed output." },
  { icon: "success", name: "Decide", text: "Choose how to move forward." },
];

const CONTROLS = [
  "AI-generated suggestions remain open to your review.",
  "You decide what to use, change or discard.",
  "External actions follow the applicable permissions and approvals.",
  "Public claims require appropriate authorisation.",
  "Financial actions remain subject to explicit financial authority.",
];

const Card = ({ icon, name, text }: Item) => (
  <li className="kt-box kt-trait">
    <KretopiaIcon name={icon} className="kt-gi" />
    <h3>{name}</h3>
    <p>{text}</p>
  </li>
);

const MeetKreto = () => {
  useHashScroll();
  const [capability, setCapability] = useState(0);
  const trail = useTrail(STAGES.length, 1100);
  const demo = CAPABILITIES[capability];

  return (
    <PageTransition>
      <SEO title="Meet Kreto | Kretopia" description={INTRO} />
      <FeaturePageHeader
        eyebrow="MEET KRETO — YOUR AI EXECUTIVE PRODUCER"
        title={<>The intelligence behind<br /></>}
        accentTitle="your creative process."
        subtitle={INTRO}
        editorial
        tabs={
          <div className="kt-actions" id="top">
            <GlassCta to="/kreto">Open Kreto</GlassCta>
            <OutlineCta to="#capabilities">Explore capabilities</OutlineCta>
          </div>
        }
      />
      <div className="kt">
        <section className="kt-sec kt-after-hero" id="intelligence" aria-labelledby="intelligence-title">
          <div className="kt-wrap">
            <SectionHead
              id="intelligence-title"
              eyebrow="I — Intelligence"
              title="One intelligence."
              accent="Connected to your work."
              side="Kreto brings together the authorised context behind your creative work, helping you understand your options, prepare decisions and identify your next steps."
            />
            <ul className="kt-traits">
              {BENEFITS.map((item) => <Card key={item.name} {...item} />)}
            </ul>
          </div>
        </section>

        <section className="kt-sec" id="roles" aria-labelledby="roles-title">
          <div className="kt-wrap">
            <SectionHead
              id="roles-title"
              eyebrow="II — Creative Perspectives"
              title="Different perspectives."
              accent="One connected intelligence."
              side="Kreto adapts its assistance to the nature of your creative work. These complementary professional perspectives belong to one connected intelligence, not separate agents."
            />
            <div className="kt-kreto-perspectives-wrap"><KretoPerspectives variant="dedicated" /></div>
          </div>
        </section>

        <section className="kt-sec" id="capabilities" aria-labelledby="capabilities-title">
          <div className="kt-wrap">
            <SectionHead id="capabilities-title" eyebrow="III — Capabilities" title="From conversation" accent="to meaningful action." side="Explore how Kreto can help you prepare your next creative or professional step." />
            <ul className="kt-roles">
              {CAPABILITIES.map((item, index) => (
                <li key={item.name}>
                  <button
                    type="button"
                    className="kt-box kt-trait kt-pick"
                    aria-pressed={index === capability}
                    aria-controls="kreto-demo"
                    onClick={(event) => {
                      setCapability(index);
                      // Reveal the example on pointer activation. Keep keyboard focus on the choices.
                      if (event.detail) document.getElementById("kreto-demo")?.scrollIntoView({ block: "nearest" });
                    }}
                  >
                    <KretopiaIcon name={item.icon} className="kt-gi" />
                    <h3>{item.name}</h3>
                    <p>{item.text}</p>
                    {index === capability && <KretopiaIcon name="check" className="kt-pick__mark" aria-hidden="true" />}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section className="kt-sec" id="practice" aria-labelledby="practice-title">
          <div className="kt-wrap kt-split">
            <div>
              <SectionHead id="practice-title" eyebrow="IV — In Practice" title="See how" accent="Kreto works." />
              <p className="kt-sub">Describe what you want to prepare. Kreto helps organise the relevant context and proposes a draft or next step for you to review, refine and decide upon.</p>
              <p className="kt-disc-note">
                AI-assisted. Human-directed. You stay in control.
                <br />
                Daily Kreto Talk time depends on your plan. <Link to="/pricing" className="underline underline-offset-4 hover:text-foreground">See plans</Link>
              </p>
            </div>
            <div id="kreto-demo" className="kt-demo" aria-live="polite" aria-atomic="true">
              <KretoChatWindow label={`Kreto chat, example: ${demo.name}`} className="kt-demo-window">
                <div className="kt-chat-body" key={demo.name}>
                  <p className="kt-chat-tag">Example · {demo.name}</p>
                  <p className="kt-msg kt-msg--you">{demo.request}</p>
                  <div className="kt-msg kt-msg--kreto">
                    <p>{demo.lead}</p>
                    {demo.list ? (
                      <ul className="kt-chat-list">
                        {demo.draft.map((line) => <li key={line}>{line}</li>)}
                      </ul>
                    ) : (
                      <blockquote>{demo.draft[0]}</blockquote>
                    )}
                    <p className="kt-chat-state"><KretopiaIcon name="info" /> {demo.review}</p>
                  </div>
                </div>
              </KretoChatWindow>
              <p className="kt-chat-note">Illustrative conversation. No live AI response or external action.</p>
            </div>
          </div>
        </section>

        <section className="kt-sec" id="workflow" aria-labelledby="workflow-title">
          <div className="kt-wrap">
            <SectionHead id="workflow-title" eyebrow="V — Workflow" title="From intention" accent="to your next step." />
            <div ref={trail.ref}>
              <ol className="kt-tl kt-tl--5 kt-tl--live" style={{ "--prog": trail.step < 0 ? 0 : trail.step / (STAGES.length - 1) } as CSSProperties}>
                {STAGES.map((stage, index) => (
                  <li key={stage.name} data-lit={index <= trail.step || undefined} data-emph={index >= 3 || undefined}>
                    <span className="kt-tl-ico" aria-hidden="true">
                      <KretopiaIcon name={stage.icon} />
                    </span>
                    <div>
                      <strong>{stage.name}</strong>
                      <p>{stage.text}</p>
                    </div>
                  </li>
                ))}
              </ol>
            </div>
          </div>
        </section>

        <section className="kt-sec" id="control" aria-labelledby="control-title">
          <div className="kt-wrap kt-split rev">
            <figure className="kt-art kt-art--sm">
              <img src={kretoAwaitingApproval} alt="Kreto holding a document awaiting your approval" width={1536} height={1024} loading="lazy" decoding="async" />
            </figure>
            <div>
              <SectionHead id="control-title" eyebrow="VI — Human Control" title="Creative intelligence." accent="Human decisions." />
              <p className="kt-sub">Kreto supports your creative process without replacing your judgement, professional responsibilities or authority.</p>
              <ul className="kt-caps">
                {CONTROLS.map((rule) => (
                  <li key={rule}>
                    <KretopiaIcon name="check" className="kt-gi" />
                    {rule}
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </section>

        <ClosingCta
          lead="Give your next idea"
          phrases={["room to move.", "a clear direction.", "a stronger foundation.", "a meaningful next step."]}
          text="Connect your creative work, opportunities and professional journey with Kreto."
          primary={{ label: JOIN_LABEL, to: "/auth?tab=signup&src=kreto" }}
          secondary={{ label: "Open Kreto", to: "/kreto" }}
        />
      </div>
    </PageTransition>
  );
};

export default MeetKreto;
