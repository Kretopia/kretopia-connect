import { useState } from "react";
import { FeaturePageHeader } from "@/components/public/PublicPageHeader";
import { PageTransition } from "@/components/PageTransition";
import { SEO } from "@/components/SEO";
import { ClosingCta } from "@/components/landing/kretopia/ClosingCta";
import { SectionHead } from "@/components/landing/kretopia/SectionHead";
import { KretopiaIcon, type KretopiaIconName } from "@/components/pricing/KretopiaIcon";
import { GlassCta, OutlineCta } from "@/components/public/PublicCta";
import { Link } from "react-router-dom";
import { DisciplineStamps } from "@/components/passport/DisciplineStamps";
import { EvidenceStateBadge, FEATURED_CREDIT, SAMPLE_CREDITS, type EvidenceState } from "@/components/passport/PassportEvidence";
import { SamplePassportCard } from "@/components/passport/SampleCards";
import { HoloCard } from "@/components/passport/HoloCard";
import { CARD_BODY, CARD_COVER, CARD_COVER_SCRIM, CARD_DESCRIPTION, CARD_FACE, CARD_META, CARD_TITLE } from "@/components/cards/cardTokens";
import { SegmentedControl } from "@/components/pricing/SegmentedControl";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { useHashScroll } from "@/hooks/useHashScroll";
import { ROUTES } from "@/lib/routes";
const SIGN_UP_PATH = "/auth?tab=signup";
import director from "@/assets/brand/photos/kt-director-on-set.webp";
import editing from "@/assets/brand/photos/kt-editing-room.webp";
import performer from "@/assets/brand/photos/kt-live-performer.webp";
import "@/components/landing/kretopia/landing-sections.css";
import "./CreativePassport.css";

/** Where "Create your Passport" goes: the app's sign-up, like every other public page. */
const CREATE_PATH = `${SIGN_UP_PATH}&src=passport`;

/** Every figure, name and project on this page is invented. Each preview says so. */
const SAMPLE = "Illustrative preview with sample data. Not a live profile.";

type Project = { project: string; role: string; contribution: string; src: string; alt: string };
const WORK: Project[] = [
  { ...FEATURED_CREDIT, src: editing, alt: "An editing room with a screen" },
  { ...SAMPLE_CREDITS.musicVideo, src: director, alt: "A director on set" },
  { ...SAMPLE_CREDITS.liveSession, src: performer, alt: "A live performer on stage" },
];

/** The credit face of the app's AchievementCard / CardShell, without owner actions or a player. */
const PortfolioProject = ({ project, role, contribution, src, alt }: Project) => (
  <HoloCard className="h-full" glow={false}>
    <article className={cn(CARD_FACE, "h-full")}>
      <div className={CARD_COVER} data-card-part="cover">
        <img className="h-full w-full object-cover" src={src} alt={alt} width={1600} height={900} loading="lazy" decoding="async" />
        <div className={CARD_COVER_SCRIM} />
      </div>
      <div className={CARD_BODY}>
        <div>
          <h3 className={CARD_TITLE} data-card-part="title">{project}</h3>
          <p className={cn("mt-1.5", CARD_META)} data-card-part="meta">{role}</p>
        </div>
        <p className={CARD_DESCRIPTION} data-card-part="description">{contribution}</p>
      </div>
    </article>
  </HoloCard>
);

const CO_SIGN_STEPS = [["declared", "Self-declared"], ["request", "Co-Sign requested"], ["confirmed", "Collaborator-confirmed"]] as const;
type CoSignStep = (typeof CO_SIGN_STEPS)[number][0];
const STEP_STATE: Record<CoSignStep, EvidenceState | null> = { declared: "claimed", request: null, confirmed: "cosigned" };
const STEP_TEXT: Record<CoSignStep, string> = {
  declared: "The editor records their role and contribution.",
  request: "The editor asks the director to confirm this contribution.",
  confirmed: "The director confirms the picture editing on this project. Nothing else is confirmed.",
};

/** The credit of the CoSignsSection and its separate request state. Read-only; `step` fixes it for the Creative Credits section. */
const ContributionCard = ({ step }: { step: CoSignStep }) => {
  const state = STEP_STATE[step];
  return (
    <HoloCard maxTilt={4} glow={false}>
      <div className={cn(CARD_FACE, CARD_BODY)}>
        <div>
          <h3 className="text-sm font-semibold">{FEATURED_CREDIT.project}</h3>
          <p className={CARD_META}>{FEATURED_CREDIT.role}</p>
        </div>
        <p className={CARD_DESCRIPTION}>{FEATURED_CREDIT.contribution}</p>
        <div className="space-y-2" aria-live="polite" aria-atomic="true">
          {state ? <EvidenceStateBadge state={state} /> : <Badge variant="outline">Awaiting response</Badge>}
          <p className="text-sm">{STEP_TEXT[step]}</p>
        </div>
      </div>
    </HoloCard>
  );
};

const CreditExample = () => (
  <figure className="kt-cpp-panel">
    <figcaption><strong>Creative contribution</strong><span>Sample data</span></figcaption>
    <ContributionCard step="declared" />
    <p className="mt-4">Project, professional role and specific contribution, with the state of the credit. {SAMPLE}</p>
  </figure>
);

const CoSignPreview = () => {
  const [step, setStep] = useState<CoSignStep>("declared");
  return (
    <figure className="kt-cpp-panel">
      <figcaption><strong>Co-Sign</strong><span>Sample data</span></figcaption>
      <SegmentedControl label="Co-Sign example" value={step} options={CO_SIGN_STEPS} onChange={(next) => setStep(next as CoSignStep)} />
      <div className="mt-6"><ContributionCard step={step} /></div>
    </figure>
  );
};

/** StartMyPassport visibility choices, isolated from the account and publication workflow. */
const VisibilityPreview = () => {
  const [visibility, setVisibility] = useState<"private" | "public">("private");
  return (
    <figure className="kt-cpp-panel">
      <figcaption><strong>Visibility</strong><span>Preview only</span></figcaption>
      <fieldset className="space-y-4 border-t border-border pt-4">
        <legend className="pr-2 font-semibold">Who can see this Passport?</legend>
        {([
          ["private", "Private draft", "Only you can see this draft in this tab."],
          ["public", "Public Passport", "Anyone can view published details. They may appear in search."],
        ] as const).map(([value, label, description]) => (
          <label key={value} className="flex min-h-11 cursor-pointer items-start gap-3 text-sm">
            <input type="radio" className="mt-1 accent-primary" name="passport-preview-visibility" value={value}
              checked={visibility === value} onChange={() => setVisibility(value)} />
            <span><strong>{label}</strong><span className="block text-muted-foreground">{description}</span></span>
          </label>
        ))}
      </fieldset>
      <p className="mt-4" aria-live="polite">
        {visibility === "private" ? "A draft can be lost when you close the tab." : "Review the visible fields and confirm you have permission to share the work."}
        {" "}This preview saves and publishes nothing.
      </p>
    </figure>
  );
};

/** Five things that look alike and are not. Each has its own place on a Passport. */
const KEPT_APART: { icon: KretopiaIconName; name: string; text: string }[] = [
  { icon: "profile", name: "Discipline Stamps", text: "The creative disciplines you work in. A stamp is not an earned badge." },
  { icon: "file", name: "Creative Credits", text: "Projects, roles and contributions, each with its state." },
  { icon: "success", name: "Co-Sign", text: "A collaborator confirming one specific contribution." },
  { icon: "credits", name: "Badges & Distinctions", text: "Recognition for a defined achievement, with its own meaning and criteria." },
  { icon: "shield", name: "Identity verification", text: "Separate checks on who you are. They say nothing about your work." },
];

const CONNECTED: { icon: KretopiaIconName; name: string; text: string; to: string }[] = [
  { icon: "scout", name: "Scout", text: "Opportunities that start from your experience.", to: ROUTES.scout },
  { icon: "match", name: "Match", text: "Introductions grounded in your actual work.", to: ROUTES.match },
  { icon: "search", name: "Talent Search", text: "Be found for what you have done.", to: "/search" },
  { icon: "studio", name: "Studio", text: "Where new projects, and new contributions, take shape.", to: ROUTES.studio },
  { icon: "krepay", name: "KrePay", text: "Invoices and payment records for your creative work.", to: "/meet-krepay" },
  { icon: "chat", name: "Kreto", text: "Ask Kreto for help improving your Passport.", to: "/meet-kreto" },
];

/** The public page for Creative Passport. Your Passport itself, its onboarding and public profiles live in the app. */
const CreativePassport = () => {
  useHashScroll();

  return (
    <PageTransition className="passport-page">
      <SEO
        title="Creative Passport | Kretopia"
        description="Bring your experience, contributions and recognition together in one professional record that grows with your creative work."
      />
      <FeaturePageHeader
        eyebrow="CREATIVE PASSPORT — KRETOPIA"
        title={<>Your creative work.<br /></>}
        accentTitle="Your professional identity."
        subtitle="Build a professional record that grows with your work, carries your contributions forward and connects you to new possibilities."
        editorial
        tabs={
          <div className="kt-actions">
            <GlassCta to={CREATE_PATH}>Create your Passport</GlassCta>
            <OutlineCta to="#identity">See how it works</OutlineCta>
          </div>
        }
      />
      <div className="kt">
        <section className="kt-sec kt-after-hero" id="identity" aria-labelledby="identity-title">
          <div className="kt-wrap">
            <div className="kt-cpp-split">
              <div>
                <SectionHead id="identity-title" eyebrow="I — Professional Identity" title="Your experience." accent="One professional identity." />
                <p className="kt-sub">Introduce yourself through your disciplines, roles, skills and creative journey. Build a professional identity that belongs to you and evolves with your work.</p>
              </div>
              <figure className="kt-cpp-preview">
                <div className="kt-cpp-card"><SamplePassportCard /></div>
                <figcaption className="kt-cpp-sample kt-cpp-sample--c">{SAMPLE}</figcaption>
              </figure>
            </div>
            <DisciplineStamps className="kt-cpp-stamps" />
            <p className="kt-cpp-note">Discipline Stamps show your fields of work. They are not earned badges, verified credentials or professional certifications.</p>
          </div>
        </section>

        <section className="kt-sec" id="portfolio" aria-labelledby="portfolio-title">
          <div className="kt-wrap">
            <SectionHead
              id="portfolio-title"
              eyebrow="II — Portfolio"
              title="Show your work."
              accent="Give it context."
              side="Present the projects that define your creative practice: what you worked on, the role you played and the experience you gained along the way."
            />
            <ul className="kt-cpp-work" aria-label="Sample portfolio projects">
              {WORK.map((item) => (
                <li key={item.project}><PortfolioProject {...item} /></li>
              ))}
            </ul>
          </div>
        </section>

        <section className="kt-sec" id="credits" aria-labelledby="credits-title">
          <div className="kt-wrap kt-cpp-split">
            <div>
              <SectionHead id="credits-title" eyebrow="III — Creative Credits" title="Your work deserves" accent="proper recognition." />
              <p className="kt-sub">Record your specific contributions to collaborative projects. Make the work you performed and the roles you held part of your professional history.</p>
            </div>
            <CreditExample />
          </div>
        </section>

        <section className="kt-sec" id="co-sign" aria-labelledby="co-sign-title">
          <div className="kt-wrap kt-cpp-split">
            <div>
              <SectionHead id="co-sign-title" eyebrow="IV — Co-Sign" title="Recognition" accent="built together." />
              <p className="kt-sub">Invite eligible collaborators to confirm a specific contribution to shared work. Give your creative experience context through attributable professional relationships.</p>
              <p className="kt-sub kt-cpp-gap">The confirmation covers this contribution only. A Co-Sign does not verify a whole person, a portfolio or a professional identity, and it does not award a badge.</p>
            </div>
            <CoSignPreview />
          </div>
        </section>

        <section className="kt-sec" id="badges" aria-labelledby="badges-title">
          <div className="kt-wrap kt-cpp-split">
            <div>
              <SectionHead id="badges-title" eyebrow="V — Badges & Distinctions" title="Recognition" accent="with meaning." />
              <p className="kt-sub">Professional recognition should reflect specific achievements, contributions and distinctions, each with its own meaning and attribution criteria.</p>
              <p className="kt-sub kt-cpp-gap">It sits beside your stamps, credits and Co-Signs. It never replaces them, and it is never a single score.</p>
            </div>
            <figure className="kt-cpp-panel">
              <figcaption><strong>Kept apart</strong><span>On a Passport</span></figcaption>
              <ul aria-label="Five things a Passport keeps separate">
                {KEPT_APART.map((item) => (
                  <li key={item.name}>
                    <KretopiaIcon name={item.icon} className="kt-gi" />
                    <div>
                      <strong>{item.name}</strong>
                      <span>{item.text}</span>
                    </div>
                  </li>
                ))}
              </ul>
            </figure>
          </div>
        </section>

        <section className="kt-sec" id="trust" aria-labelledby="trust-title">
          <div className="kt-wrap kt-cpp-split">
            <div>
              <SectionHead id="trust-title" eyebrow="VI — Ownership & Visibility" title="Your identity." accent="Your choice." />
              <p className="kt-sub">Your professional record belongs to you. Choose which parts of your work and experience you want to share, and with whom.</p>
              <p className="kt-sub kt-cpp-gap">Identity checks establish who you are. A credit records what you did. You still need permission to share someone else’s work.</p>
            </div>
            <VisibilityPreview />
          </div>
        </section>

        <section className="kt-sec" id="continuity" aria-labelledby="continuity-title">
          <div className="kt-wrap">
            <SectionHead
              id="continuity-title"
              eyebrow="VII — Professional Continuity"
              title="Carry your experience"
              accent="into what comes next."
              side="Connect your professional experience to new opportunities, meaningful collaborations and future creative projects across Kretopia."
            />
            <ul className="kt-cpp-trust kt-cpp-trust--links">
              {CONNECTED.map((item) => (
                <li key={item.name}>
                  <Link to={item.to}>
                    <KretopiaIcon name={item.icon} className="kt-gi" />
                    <h3>{item.name}</h3>
                    <p>{item.text}</p>
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <ClosingCta
          lead="Let your work lead to"
          phrases={["new opportunities.", "meaningful connections.", "creative collaborations.", "professional recognition."]}
          text="Build a professional identity that grows with your creative journey."
          primary={{ label: "Create your Passport", to: CREATE_PATH }}
        />
      </div>
    </PageTransition>
  );
};

export default CreativePassport;
