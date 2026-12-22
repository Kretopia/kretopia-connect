/** Home after the hero: sections I to V, in page order. */
import { useHashScroll } from "@/hooks/useHashScroll";
import "./landing-sections.css";
import { AudiencePathwaysSection } from "./AudiencePathwaysSection";
import { ClosingCta } from "./ClosingCta";
import { JOIN_LABEL } from "@/components/public/PublicCta";
import { EcosystemSection } from "./EcosystemSection";
import { KrePaySection } from "./KrePaySection";
import { MeetKretoSection } from "./MeetKretoSection";

export const LandingBelowFold = () => {
  useHashScroll();

  return (
    <div className="kt">
      <EcosystemSection />
      <AudiencePathwaysSection />
      <KrePaySection />
      <MeetKretoSection />
      <ClosingCta
        lead="Make room for your next"
        phrases={["opportunity.", "collaboration.", "creative project.", "professional connection."]}
        text="Turn creative connections into meaningful work."
        primary={{ label: JOIN_LABEL, to: "/auth?tab=signup&src=closing" }}
        secondary={{ label: "Explore the ecosystem", to: "#ecosystem" }}
      />
    </div>
  );
};

export default LandingBelowFold;
