import { useState } from "react";
import { useSearchParams } from "react-router-dom";
import { PageTransition } from "@/components/PageTransition";
import { SEO } from "@/components/SEO";
import { ROUTES } from "@/lib/routes";
import { AudiencePage, type AudienceStep } from "@/components/landing/kretopia/AudiencePage";
import { SampleGigCard, SamplePublicPassport } from "@/components/passport/SampleCards";
import { SpacePreview } from "@/components/landing/kretopia/EcosystemSection";
import { KrePayPreview } from "@/components/landing/kretopia/KrePaySection";
import communityGathering from "@/assets/brand/photos/kt-community-gathering.webp";
import kretoAssistant from "@/assets/brand/kreto/scenes/assistant.webp";

const heroDescription = "Build your professional identity, find opportunities, collaborate, manage your work and carry your experience forward.";

const steps = (signUp: string): AudienceStep[] => [
  {
    title: "Build your",
    accent: "professional identity.",
    text: "Bring your work, roles, credits and portfolio together in a Creative Passport that grows with your experience.",
    visual: <div className="kt-sample kt-sample--wide"><SamplePublicPassport /></div>,
    visualAuto: true,
    action: { label: "Build your Creative Passport", to: signUp },
  },
  {
    title: "Build meaningful",
    accent: "relationships.",
    text: "Connect with complementary talent, discover creative communities and develop lasting professional relationships.",
    photo: { src: communityGathering, alt: "People gathering and talking at a creative event" },
    action: { label: "Explore your network", to: ROUTES.match },
  },
  {
    title: "Find your next",
    accent: "opportunity.",
    text: "Discover relevant gigs, briefs and commissions aligned with your experience, skills and creative ambitions.",
    visual: <div className="kt-sample"><SampleGigCard /></div>,
    visualAuto: true,
    action: { label: "Explore opportunities", to: ROUTES.scout },
  },
  {
    title: "Bring your projects",
    accent: "to life.",
    text: "Bring collaborators, briefs, tasks and deliverables together. Organise your work and preserve a record of your contributions.",
    visual: <SpacePreview name="Studio" />,
    action: { label: "Explore Studio", to: ROUTES.studio },
  },
  {
    title: "Turn your work",
    accent: "into income.",
    text: "Create invoices and keep your payment records connected to your professional activity.",
    visual: <KrePayPreview compact />,
    action: { label: "Discover KrePay", to: "/meet-krepay" },
  },
  {
    title: "Keep moving",
    accent: "forward.",
    text: "Kreto, your AI Executive Producer, helps you explore opportunities, prepare projects and plan your next steps. You decide what happens next.",
    photo: { src: kretoAssistant, alt: "Kreto, Kretopia’s illustrated creative partner, ready to assist" },
    action: { label: "Meet Kreto", to: "/meet-kreto" },
  },
];

const ForCreatives = () => {
  const [params] = useSearchParams();
  // Read once: following a link inside the page drops the query from the address.
  const [signUp] = useState(() => `/auth?tab=signup&src=${params.get("src") === "audience" ? "audience" : "creatives"}`);

  return (
    <PageTransition>
      <SEO
        title="For Creatives | Kretopia"
        description={heroDescription}
      />
      <AudiencePage
        hero={{
          eyebrow: "For Creatives — Kretopia",
          title: "Build your career.",
          accent: "Expand your possibilities.",
          text: heroDescription,
          primary: { label: "Join Kretopia", to: signUp },
          secondary: { label: "Explore your journey", to: "#journey" },
        }}
        journey={{
          eyebrow: "Your journey, connected",
          title: "Your creative journey.",
          accent: "Connected at every step.",
          side: "From the work you do today to the opportunities you pursue tomorrow, Kretopia connects every stage of your professional journey.",
          steps: steps(signUp),
        }}
        closing={{
          lead: "Your creative career deserves",
          phrases: ["room to grow.", "new opportunities.", "meaningful connections.", "recognition."],
          text: "Build on your experience. Create new possibilities.",
          primary: { label: "Join Kretopia", to: signUp },
          secondary: { label: "Explore Kretopia", to: "/" },
        }}
      />
    </PageTransition>
  );
};

export default ForCreatives;
