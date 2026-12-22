import { KretopiaIcon } from "@/components/pricing/KretopiaIcon";
import { useEffect, useRef } from "react";
import { SEO } from "@/components/SEO";
import { FeaturePageHeader } from "@/components/public/PublicPageHeader";
import { SectionHead } from "@/components/landing/kretopia/SectionHead";
import { HoloCard } from "@/components/passport/HoloCard";
import { ClosingCta } from "@/components/landing/kretopia/ClosingCta";
import { GlassCta, JOIN_LABEL } from "@/components/public/PublicCta";
import { useReducedMotion } from "@/hooks/useReducedMotion";
import { useHashScroll } from "@/hooks/useHashScroll";
import "@/components/landing/kretopia/landing-sections.css";
import "./About.css";

const FOUNDERS = [
  {
    id: "noe",
    name: "Noé Plantier",
    role: "Co-founder & Chief Technology Officer",
    fields: ["Engineering", "Architecture", "Technology"],
    photo: "/about/founders/noe-plantier.webp",
    description: [
      "Noé's background is in engineering, architecture and technology. His focus is on turning complex ideas into reliable, connected systems that remain intuitive and accessible to the people using them.",
      "He leads Kretopia's technical architecture and engineering.",
    ],
  },
  {
    id: "ethan",
    name: "Ethan Auguste",
    role: "Founder & Chief Executive Officer",
    fields: ["Creative Economy", "Partnerships", "Community"],
    photo: "/about/founders/ethan-auguste.webp",
    description: [
      "With over twenty years of experience across creative industries and international communities, Ethan brings an understanding of the people, relationships and opportunities shaping creative careers.",
      "He leads Kretopia's vision, business direction and partnerships, connecting the project with the wider creative ecosystem.",
    ],
  },
  {
    id: "jefferson",
    name: "Jefferson Gordon-Lennox",
    role: "Co-founder & Chief Product Officer",
    fields: ["Product", "Creative Direction", "Experience"],
    photo: "/about/founders/jefferson-gordon-lennox.webp",
    description: [
      "A multidisciplinary artist, writer and publisher, Jefferson brings the perspective of someone actively engaged in creative practice.",
      "He leads Kretopia's product direction and user experience, connecting thoughtful design, practical functionality and the realities of creative work.",
    ],
  },
] as const;

/** Three perspectives, one idea: each is a short heading and a paragraph, in the page's own type. */
const PERSPECTIVES = [
  { name: "Creative Economy", text: "Understanding the creative industry means understanding its people, relationships and working realities. This shapes how Kretopia connects people and opportunities." },
  { name: "Engineering", text: "Building reliable technology means transforming complex ideas into practical experiences. This shapes how Kretopia works for the people using it." },
  { name: "Artistic Practice", text: "Designing for creatives means recognising how they work, collaborate and develop their professional identities. This shapes how Kretopia feels to use." },
] as const;

const BELIEFS = [
  { name: "The reality", text: "Creative work and professional experience are often fragmented across projects, platforms and collaborations." },
  { name: "Our belief", text: "Creative work should create lasting professional value, beyond a single project, platform or collaboration." },
  { name: "Our approach", text: "Kretopia connects identity, relationships, opportunities and creative work within one evolving ecosystem." },
] as const;

/** Restrained entrances: each marked element fades up once when it comes into view. Nothing runs under reduced motion. */
const useReveal = () => {
  const root = useRef<HTMLDivElement>(null);
  const reduced = useReducedMotion();
  useEffect(() => {
    const node = root.current;
    if (!node || reduced || typeof IntersectionObserver === "undefined") return;
    node.setAttribute("data-motion", "");
    const observer = new IntersectionObserver(
      (entries) =>
        entries.forEach((entry) => {
          if (!entry.isIntersecting) return;
          entry.target.setAttribute("data-seen", "");
          observer.unobserve(entry.target);
        }),
      { threshold: 0.15, rootMargin: "0px 0px -6% 0px" },
    );
    node.querySelectorAll(".kt-rv").forEach((element) => observer.observe(element));
    return () => {
      observer.disconnect();
      node.removeAttribute("data-motion");
    };
  }, [reduced]);
  return root;
};

const Trio = ({ items, label }: { items: readonly { name: string; text: string }[]; label: string }) => (
  <ul className="kt-trio" aria-label={label}>
    {items.map((item, index) => (
      <li key={item.name} className="kt-rv" style={{ "--d": `${index * 90}ms` } as React.CSSProperties}>
        <h3>{item.name}</h3>
        <p>{item.text}</p>
      </li>
    ))}
  </ul>
);

const About = () => {
  useHashScroll();
  const root = useReveal();

  return (
    <div className="landing-theme">
      <SEO
        title="Behind Kretopia — Meet the Founders"
        description="Meet Noé, Ethan and Jefferson: three perspectives shaping the team behind Kretopia."
      />
      <FeaturePageHeader
        eyebrow="ABOUT KRETOPIA"
        title="Behind"
        accentTitle="Kretopia."
        subtitle="Three different paths. One shared purpose. Building a more connected environment for the people who create, collaborate and bring ideas to life."
        editorial
        tabs={
          <GlassCta to="#founders" icon={<KretopiaIcon name="arrow-down" size={16} />}>
            Meet the founders
          </GlassCta>
        }
      />

      <div className="kt kt-about" ref={root}>
        <section className="kt-sec kt-after-hero" aria-labelledby="story-title">
          <div className="kt-wrap">
            <SectionHead
              id="story-title"
              eyebrow="I — Our perspectives"
              title="Different experiences."
              accent="A broader understanding."
              side="Three complementary perspectives, each contributing to how Kretopia is built."
            />
            <Trio items={PERSPECTIVES} label="Three perspectives" />
            <p className="kt-about-note kt-rv">Together, these perspectives shape the way we approach Kretopia&apos;s development.</p>
          </div>
        </section>

        <section className="kt-sec" id="founders" aria-labelledby="founders-title">
          <div className="kt-wrap">
            <SectionHead
              id="founders-title"
              eyebrow="II — Meet the founders"
              title="The people behind"
              accent="Kretopia."
              side="Three complementary areas of expertise, connected by a shared vision for the creative economy."
            />
            <ul className="kt-founders">
              {FOUNDERS.map((founder, index) => (
                <li key={founder.id} className="kt-rv" style={{ "--d": `${index * 110}ms` } as React.CSSProperties}>
                  <HoloCard glow maxTilt={2} className="h-full w-full">
                    <article className="kt-founder" aria-labelledby={`founder-${founder.id}`}>
                      <img src={founder.photo} alt={founder.name} width={800} height={600} loading="lazy" decoding="async" />
                      <div className="kt-founder-text">
                        <h3 id={`founder-${founder.id}`} className="kt-founder-name">{founder.name}</h3>
                        <p className="kt-founder-role">{founder.role}</p>
                        <ul className="kt-founder-fields" aria-label={`${founder.name} areas of expertise`}>
                          {founder.fields.map((field) => (
                            <li key={field}>{field}</li>
                          ))}
                        </ul>
                        <div className="kt-founder-bio">
                          {founder.description.map((paragraph) => (
                            <p key={paragraph}>{paragraph}</p>
                          ))}
                        </div>
                      </div>
                    </article>
                  </HoloCard>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section className="kt-sec" aria-labelledby="purpose-title">
          <div className="kt-wrap">
            <SectionHead
              id="purpose-title"
              eyebrow="III — What we are building"
              title="Creative work should"
              accent="lead somewhere."
              side="Kretopia is being built around one simple idea."
            />
            <Trio items={BELIEFS} label="What we are building" />
          </div>
        </section>

        <ClosingCta
          lead="Still building."
          phrases={["Always learning.", "Always listening.", "Always evolving.", "Always creating."]}
          text="We continue to question our assumptions, learn from experience and build alongside the people Kretopia is intended to serve."
          primary={{ label: JOIN_LABEL, to: "/auth?tab=signup&src=about" }}
          secondary={{ label: "Get in touch", to: "/contact" }}
        />
      </div>
    </div>
  );
};

export default About;
