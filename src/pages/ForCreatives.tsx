import { useState } from "react";
import { useSearchParams } from "react-router-dom";
import { PageTransition } from "@/components/PageTransition";
import { SEO } from "@/components/SEO";
import { ROUTES } from "@/lib/routes";
import { AudiencePage, type AudienceStep } from "@/components/landing/kretopia/AudiencePage";
import { SampleGigCard, SamplePublicPassport } from "@/components/passport/SampleCards";
import { SpacePreview } from "@/components/landing/kretopia/EcosystemSection";
import { KrePayPreview } from "@/components/landing/kretopia/KrePaySection";
import { KretoMoveStack } from "@/components/landing/kretopia/KretoMoveStack";
import { CreativeNetworkCard } from "@/components/landing/kretopia/CreativeNetworkCard";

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
    visual: <div className="kt-sample"><CreativeNetworkCard /></div>,
    visualAuto: true,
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
    visual: <KretoMoveStack />,
    visualAuto: true,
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
          eyebrow: "I — Your journey, connected",
          title: "Your creative journey.",
          accent: "Connected at every step.",
          side: "From the work you do today to the opportunities you pursue tomorrow, Kretopia connects every stage of your professional journey.",
          steps: steps(signUp),
        }}
        longRun={{
          eyebrow: "II — In the long run",
          title: "Your Passport at the centre.",
          accent: "Everything else around it.",
          side: "There is no fixed order. Use the space that fits what you are doing today.",
          label: "Creative spaces around your Passport",
          steps: [
            { id: "passport", icon: "passport", title: "Creative Passport", summary: "Your professional identity", action: "Keep your roles, skills, work and credits in one place.", outcome: "Your Passport helps Scout find gigs and Match suggest collaborators. Finished work in Studio can add to your record." },
            { id: "scout", icon: "scout", title: "Scout", summary: "Find gigs", action: "Browse opportunities from public job boards and save the ones worth a second look.", outcome: "Scout uses the skills and credits on your Passport to explain each match. It never applies for you." },
            { id: "match", icon: "match", title: "Match", summary: "Find collaborators", action: "Meet people and see why they might be a good fit for your next project.", outcome: "Match reads your Passport to suggest collaborators based on your work and skills." },
            { id: "studio", icon: "studio", title: "Studio", summary: "Run a project", action: "Bring your team together and organise the work from brief to delivery.", outcome: "When a project wraps, add the work and your role to your Passport." },
            { id: "stages", icon: "soundstage", title: "Stages and Events", summary: "Meet the community", action: "Discover live rooms and events near you. You can browse publicly and sign in to take part.", outcome: "Share your Passport with the people you meet so they can see your work." },
            { id: "krepay", icon: "krepay", title: "KrePay", summary: "Manage invoices", action: "Send invoices and track payments for your work.", outcome: "Keep payment records in KrePay and project credits on your Passport. Kretopia does not hold or guarantee payments." },
          ],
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
