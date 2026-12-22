import { GlassCta } from "@/components/public/PublicCta";
import diptych from "@/assets/brand/photos/kt-audience-diptych.webp";
import { SectionHead } from "./SectionHead";

const PATHWAYS = [
  {
    kind: "creatives",
    label: "For Creatives",
    title: ["Make your work visible.", "Move your career forward."],
    description: "Build your professional identity, discover opportunities and earn recognition for your contributions.",
    cta: "Explore for Creatives",
    to: "/for-creatives?src=audience",
  },
  {
    kind: "companies",
    label: "For Companies",
    title: ["Find the right talent.", "Bring projects to life."],
    description: "Discover creative professionals through their work, build your team and coordinate delivery.",
    cta: "Explore for Companies",
    to: "/for-companies?src=audience",
  },
] as const;

/** II: one photographic strip in two halves, no cards. From the supplied AudiencePathwaysSection.cinematic. */
export const AudiencePathwaysSection = () => (
  <section className="kt-sec audience-cinematic" id="audiences" aria-labelledby="audiences-title">
    <div className="kt-wrap">
      <SectionHead
        id="audiences-title"
        eyebrow="II — Built for both sides of the work"
        title="One place to move"
        accent="creative work forward."
        side="Whether you make the work or bring people together to make it happen, Kretopia keeps identity, people and projects connected."
      />
      <div className="audience-cinematic__scenes">
        {PATHWAYS.map((pathway) => (
          <article
            key={pathway.kind}
            className={`audience-cinematic__scene audience-cinematic__scene--${pathway.kind}`}
            aria-labelledby={`audience-${pathway.kind}-title`}
          >
            <div className="audience-cinematic__photo" aria-hidden="true">
              <div className="audience-cinematic__photo-crop">
                <img className="audience-cinematic__photo-image" src={diptych} alt="" width={2172} height={724} loading="lazy" decoding="async" />
              </div>
            </div>
            <div className="audience-cinematic__scrim" aria-hidden="true" />
            <div className="audience-cinematic__content">
              <p className="audience-cinematic__label">{pathway.label}</p>
              <h3 className="audience-cinematic__title" id={`audience-${pathway.kind}-title`}>
                {pathway.title[0]}
                <br />
                {pathway.title[1]}
              </h3>
              <p className="audience-cinematic__description">{pathway.description}</p>
              {/* The strip is night in both themes, so its button keeps the Midnight colours. */}
              <div className="audience-cinematic__actions dark">
                <GlassCta to={pathway.to}>{pathway.cta}</GlassCta>
              </div>
            </div>
          </article>
        ))}
      </div>
    </div>
  </section>
);
