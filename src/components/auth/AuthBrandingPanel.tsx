import { BrandLogo } from "@/components/BrandLogo";
import { KretopiaIcon, type KretopiaIconName } from "@/components/pricing/KretopiaIcon";
import { HudCorners } from "@/components/wrapped/WrappedShell";
import { kGlow } from "@/lib/kGradient";

export type AuthAudience = "creative" | "company";
export type AuthPanelMode = "signin" | "signup";

interface PanelStep {
  icon: KretopiaIconName;
  title: string;
  body: string;
}

interface PanelCopy {
  pill: string;
  /** The headline: a first line, and the words that wear the gradient. */
  headline: readonly [string, string];
  lead?: string;
  label: string;
  steps: readonly PanelStep[];
}

/**
 * What the left half says, by who is signing in or up and by which of the two. Signing in speaks of what is waiting;
 * signing up says how it works. Nothing here promises a price or a result: only what the product does.
 */
const COPY: Record<AuthAudience, Record<AuthPanelMode, PanelCopy>> = {
  creative: {
    signin: {
      pill: "For creatives",
      headline: ["Your work,", "on the record."],
      label: "Waiting for you",
      steps: [
        { icon: "passport", title: "Your Passport", body: "Credits and Stamps in one place." },
        { icon: "today", title: "Your next move", body: "Kreto suggests, you decide." },
        { icon: "scout", title: "Opportunities", body: "Matched to your real work." },
      ],
    },
    signup: {
      pill: "For creatives",
      headline: ["Where creativity", "lives."],
      lead: "One Passport for every credit you earn.",
      label: "How it works",
      steps: [
        { icon: "profile", title: "Sign up", body: "Name, email and a password." },
        { icon: "shield", title: "First Stamp", body: "Kreto finds your work. You confirm it." },
        { icon: "passport", title: "Launch your Passport", body: "Get found through real work." },
      ],
    },
  },
  company: {
    signin: {
      pill: "For companies",
      headline: ["Talent,", "proven by work."],
      label: "Waiting for you",
      steps: [
        { icon: "brief", title: "Your briefs", body: "What you are hiring for." },
        { icon: "match", title: "Your shortlist", body: "Creatives matched to your brief." },
        { icon: "chat", title: "Your conversations", body: "With the creatives you contact." },
      ],
    },
    signup: {
      pill: "For companies",
      headline: ["Hire people who", "did the work."],
      lead: "Find creatives by verified credits.",
      label: "How it works",
      steps: [
        { icon: "profile", title: "Sign up", body: "Your name and work email." },
        { icon: "company", title: "Your company", body: "Who you are and what you hire." },
        { icon: "generate", title: "Launch", body: "Your company page goes live." },
      ],
    },
  },
};

/*
 * The panel is exactly one screen tall and never scrolls, so what does not fit goes, in this order: the step
 * descriptions (under 720 px), the lead line (under 680), the steps themselves (under 600). The lockup, the headline
 * and the footer stay at any height.
 */
const BELOW_720 = "[@media(max-height:719px)]:hidden";
const BELOW_680 = "[@media(max-height:679px)]:hidden";
const BELOW_600 = "[@media(max-height:599px)]:hidden";

/**
 * The left half of the sign-in and sign-up page: the Kretopia frame (the Wrapped panel's surface, grid, light and HUD
 * corners) around the lockup, what is waiting for you or how it works, and three steps.
 */
export const AuthBrandingPanel = ({ audience = "creative", mode = "signin" }: { audience?: AuthAudience; mode?: AuthPanelMode }) => {
  const copy = COPY[audience][mode];
  return (
    <aside
      aria-label="Welcome to Kretopia"
      className="auth-branding-panel relative hidden overflow-clip bg-background text-foreground lg:sticky lg:top-0 lg:flex lg:h-screen lg:w-1/2"
    >
      {/* the sunset light behind the frame, as on the landing */}
      <div
        aria-hidden
        className="pointer-events-none absolute -left-32 -top-32 h-[560px] w-[560px] rounded-full opacity-40 blur-[140px]"
        style={{ background: "var(--k-text-gradient)" }}
      />
      <div aria-hidden className="absolute inset-y-0 right-0 w-px bg-border" />

      <div className="relative z-10 m-4 flex min-h-0 flex-1 flex-col overflow-hidden rounded-lg border border-border bg-card/70 p-7 backdrop-blur-sm xl:m-6 xl:p-10">
        <div aria-hidden className="pointer-events-none absolute inset-0 bg-grid-quadrille opacity-40" />
        <HudCorners />

        {/* the lockup */}
        <div className="relative shrink-0">
          <div className="w-fit rounded-lg transition-opacity hover:opacity-80">
            <BrandLogo size="lg" showBeta linkToHome />
          </div>
        </div>

        {/* what is waiting, or how it works */}
        <div className="relative flex min-h-0 flex-1 flex-col justify-center gap-[clamp(0.75rem,2.2vh,1.5rem)] py-4">
          <p
            className="inline-flex w-fit items-center rounded-full border px-3 py-1"
            style={{ borderColor: kGlow(30), backgroundColor: kGlow(6) }}
          >
            <span className="landing-eyebrow">{copy.pill}</span>
          </p>

          <h2
            className="font-semibold leading-[1.08] tracking-[-0.025em] text-foreground"
            style={{ fontFamily: "var(--font-family-brand)", fontSize: "clamp(1.875rem, 2.4vw + 1.2vh, 3rem)" }}
          >
            {copy.headline[0]}{" "}
            <br />
            <span className="k-gradient-text italic">{copy.headline[1]}</span>
          </h2>

          {copy.lead && <p className={`max-w-md text-[15px] leading-relaxed text-muted-foreground ${BELOW_680}`}>{copy.lead}</p>}

          <div className={`max-w-lg ${BELOW_600}`}>
            <p className="landing-eyebrow mb-3 text-muted-foreground">{copy.label}</p>
            <ol className="space-y-2.5">
              {copy.steps.map(({ icon, title, body }, i) => (
                <li key={title} className="flex items-start gap-3">
                  <span className="relative mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-border bg-muted/40">
                    <KretopiaIcon name={icon} size={16} className="text-foreground" />
                    <span className="sr-only">Step {i + 1}: </span>
                  </span>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold leading-tight text-foreground">{title}</p>
                    <p className={`mt-0.5 text-xs leading-snug text-muted-foreground ${BELOW_720}`}>{body}</p>
                  </div>
                </li>
              ))}
            </ol>
          </div>
        </div>

        <div className="relative shrink-0 border-t border-border/60 pt-4">
          <p className="text-xs text-muted-foreground">About a minute to set up</p>
          <p className="mt-1.5 text-[11px] uppercase tracking-[0.25em] text-muted-foreground">Kretopia · by Thrive Collective</p>
        </div>
      </div>
    </aside>
  );
};
