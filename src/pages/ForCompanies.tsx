import { useState } from "react";
import { useSearchParams } from "react-router-dom";
import { PageTransition } from "@/components/PageTransition";
import { SEO } from "@/components/SEO";
import { ROUTES } from "@/lib/routes";
import { AudiencePage, type AudienceStep } from "@/components/landing/kretopia/AudiencePage";
import communityGathering from "@/assets/brand/photos/kt-community-gathering.webp";
import companyCollaboration from "@/assets/brand/photos/kt-company-collaboration.webp";
import { SamplePassportCard } from "@/components/passport/SampleCards";
import { SpacePreview } from "@/components/landing/kretopia/EcosystemSection";
import { OpportunityPreview } from "@/components/landing/kretopia/OpportunityPreview";

const heroDescription = "Discover creative professionals through their work, build complementary teams and coordinate projects from brief to delivery.";

const steps = (): AudienceStep[] => [
  {
    title: "Discover the",
    accent: "right talent.",
    text: "Find creative professionals through their skills, experience, portfolios and creative disciplines.",
    visual: <SpacePreview name="Match" />,
    action: { label: "Discover talent", to: "/discover" },
  },
  {
    title: "Make informed",
    accent: "decisions.",
    text: "Explore Creative Passports, professional credits, portfolios and available Co-Signs to better understand the people behind the work. Each Co-Sign confirms a specific contribution.",
    visual: <div className="kt-sample"><SamplePassportCard /></div>,
    visualAuto: true,
    action: { label: "Explore Creative Passports", to: "/discover" },
  },
  {
    title: "Put your project in front of",
    accent: "the right people.",
    text: "Publish an opportunity describing your creative brief, role or commission to reach relevant professionals.",
    visual: <OpportunityPreview />,
    action: { label: "Post an opportunity", to: "/post-opportunity" },
  },
  {
    title: "Build your",
    accent: "creative team.",
    text: "Bring together professionals with complementary expertise and organise the collaboration around your project's needs.",
    photo: { src: companyCollaboration, alt: "Specialists from different disciplines collaborating around a project" },
    action: { label: "Find collaborators", to: ROUTES.match },
  },
  {
    title: "Manage work from",
    accent: "start to finish.",
    text: "Coordinate briefs, collaborators, tasks and deliverables within a dedicated project workspace. Kreto, your AI Executive Producer, can draft a brief and suggest tasks for you to review and edit.",
    visual: <SpacePreview name="Studio" />,
    action: { label: "Explore Studio", to: ROUTES.studio },
  },
  {
    title: "Make every collaboration",
    accent: "a lasting connection.",
    text: "Recognise individual contributions, preserve professional relationships and build on your shared experience for future projects.",
    photo: { src: communityGathering, alt: "People gathering and talking at a creative event" },
    action: { label: "Explore Kretopia", to: "/" },
  },
];

const ForCompanies = () => {
  const [params] = useSearchParams();
  // Read once: following a link inside the page drops the query from the address.
  const [signUp] = useState(() => `/auth?tab=signup&src=${params.get("src") === "audience" ? "audience" : "companies"}`);

  return (
    <PageTransition>
      <SEO
        title="For Companies | Kretopia"
        description={heroDescription}
      />
      <AudiencePage
        hero={{
          eyebrow: "For Companies — Kretopia",
          title: "Find the right talent.",
          accent: "Build better creative projects.",
          text: heroDescription,
          primary: { label: "Find creative talent", to: "/discover" },
          secondary: { label: "Post an opportunity", to: "/post-opportunity" },
        }}
        journey={{
          eyebrow: "Your creative project journey",
          title: "From the right people",
          accent: "to meaningful results.",
          side: "Connect talent discovery, professional experience and project delivery in one creative ecosystem.",
          steps: steps(),
        }}
        closing={{
          lead: "Great work starts",
          phrases: ["with the right people.", "with a shared vision.", "with the right team.", "with a clear brief."],
          text: "Find the talent. Build the team. Bring your next project to life.",
          primary: { label: "Find creative talent", to: "/discover" },
          secondary: { label: "Join Kretopia", to: signUp },
        }}
      />
    </PageTransition>
  );
};

export default ForCompanies;
