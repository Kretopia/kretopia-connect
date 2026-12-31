import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { SEO } from "@/components/SEO";
import { KretopiaIcon, type KretopiaIconName } from "@/components/pricing/KretopiaIcon";
import { FeaturePageHeader } from "@/components/public/PublicPageHeader";
import { JOIN_LABEL, JoinCta, OutlineCta } from "@/components/public/PublicCta";
import { SectionHead } from "@/components/landing/kretopia/SectionHead";
import { ClosingCta } from "@/components/landing/kretopia/ClosingCta";
import { WrappedShell } from "@/components/wrapped/WrappedShell";
import { FeatureSectionNav } from "@/components/features/FeatureSectionNav";
import { FeatureValueFlow } from "@/components/features/FeatureValueFlow";
import { MATCH_VALUE_FLOW } from "@/components/features/featureValueFlowContent";
import { CreatorPassportCard } from "@/components/discover/CreatorPassportCard";
import { LayoutGrid, UserCheck } from "lucide-react";
import { PERSON_SAMPLES } from "./matchPublicSamples";
import "@/components/landing/kretopia/landing-sections.css";
import "@/components/features/FeatureValueFlow.css";
import "./MatchPublic.css";

const SIGN_UP = "/auth?tab=signup";
const SIGN_IN = "/auth";

const ACCESS: { icon: KretopiaIconName; label: string; text: string }[] = [
  { icon: "globe", label: "Public", text: "How Match works" },
  { icon: "profile", label: "Member", text: "Your deck, the grid and your connections" },
  { icon: "lock", label: "Complete profile", text: "Appear in other people's decks" },
];

const TABS = [
  { id: "browse", label: "Browse", icon: LayoutGrid, items: PERSON_SAMPLES.slice(0, 3), reasons: true },
  { id: "grid", label: "Grid", icon: LayoutGrid, items: PERSON_SAMPLES.slice(0, 6), reasons: false },
  { id: "connected", label: "Connected", icon: UserCheck, items: PERSON_SAMPLES.slice(3, 5), reasons: false },
];

/** The signed-out Match page: the public site's Match, with sample people. A member keeps the Match workspace. */
export default function MatchPublic() {
  const navigate = useNavigate();
  const [tab, setTab] = useState("browse");
  const current = TABS.find((t) => t.id === tab) ?? TABS[0];
  return (
    <div className="landing-theme isolate">
      <SEO title="Match — Find your people | Kretopia" description="Creative connections without borders. Real people, mutual interest, worldwide discovery." />
      <FeaturePageHeader
        eyebrow="MATCH — KRETOPIA"
        title="Match."
        accentTitle="Find your people."
        subtitle="Creative connections without borders. Find familiar ground — or a whole new perspective. Match is for lasting connections; for one project, post an opportunity in Scout."
        editorial
        tabs={
          <OutlineCta to="#what" icon={<KretopiaIcon name="arrow-down" size={16} />}>
            How Match works
          </OutlineCta>
        }
      />
      <div className="kt kt-feature kt-match">
        <section className="kt-sec kt-after-hero" id="what" aria-labelledby="match-what-title">
          <div className="kt-wrap">
            <SectionHead id="match-what-title" eyebrow="I — Everything in Match" title="Real people," accent="mutual interest." side="One Passport at a time, and you decide who to meet." />
            <WrappedShell
              titleId="match-panel"
              eyebrow="Kretopia · Match"
              title={
                <>
                  Everything in <span className="k-gradient-text">Match</span>
                </>
              }
              className="kt-ft-panel"
            >
              <div className="kt-ft-body">
                <div className="kt-ft-pt">
                  <h3>Your deck</h3>
                  <span className="kt-ft-sample">
                    <KretopiaIcon name="info" size={12} aria-hidden />
                    Sample data
                  </span>
                </div>
                <FeatureSectionNav
                  label="Match sections"
                  value={tab}
                  onChange={setTab}
                  items={TABS.map((t) => ({ id: t.id, label: t.label, icon: t.icon }))}
                />
                <div className="kt-ft-sp">
                  <ul className="kt-ft-cards">
                    {current.items.map(({ key, ...profile }) => (
                      <li key={key}>
                        <CreatorPassportCard
                          profile={current.reasons ? profile : { ...profile, match_reasons: undefined }}
                          onOpen={() => navigate(SIGN_UP)}
                        />
                      </li>
                    ))}
                  </ul>
                </div>
                <div className="kt-ft-gate">
                  <div className="kt-ft-gate-t">
                    <KretopiaIcon name="match" size={20} aria-hidden />
                    <div>
                      <strong>Sign in to get your deck</strong>
                      <p>Your next creative connection starts here. Messaging opens only when the interest is mutual.</p>
                    </div>
                  </div>
                  <div className="kt-ft-gate-a">
                    <OutlineCta to={SIGN_IN}>Sign in</OutlineCta>
                    <JoinCta to={SIGN_UP} />
                  </div>
                </div>
                <ul className="kt-ft-access" aria-label="What each level can do">
                  {ACCESS.map(({ icon, label, text }) => (
                    <li key={label}>
                      <span className="kt-ft-chip">
                        <KretopiaIcon name={icon} size={12} aria-hidden />
                        {label}
                      </span>
                      <span>{text}</span>
                    </li>
                  ))}
                </ul>
                <p className="kt-ft-foot">Real people. Mutual interest. Worldwide discovery.</p>
              </div>
            </WrappedShell>
          </div>
        </section>
      </div>
      <FeatureValueFlow idPrefix="match" {...MATCH_VALUE_FLOW} />
      <ClosingCta
        lead="Find your people,"
        phrases={["one Passport at a time.", "when it's mutual."]}
        text="Join Kretopia to get your deck."
        primary={{ label: JOIN_LABEL, to: SIGN_UP }}
        secondary={{ label: "Sign in", to: SIGN_IN }}
      />
    </div>
  );
}
