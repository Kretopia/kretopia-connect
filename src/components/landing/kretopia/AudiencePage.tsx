/** Both audience pages share a centered header, a numbered timeline and the closing call. */
import { useEffect, useRef, type ReactNode } from "react";
import { FeaturePageHeader } from "@/components/public/PublicPageHeader";
import { GlassCta, JOIN_LABEL, JoinCta, OutlineCta } from "@/components/public/PublicCta";
import { Showcase, type FlowStep } from "@/components/flows";
import { useReducedMotion } from "@/hooks/useReducedMotion";
import { useHashScroll } from "@/hooks/useHashScroll";
import { ClosingCta, type ClosingCtaProps } from "./ClosingCta";
import { SectionHead } from "./SectionHead";
import "./landing-sections.css";
import "./AudiencePage.css";

interface Photo {
  src: string;
  alt: string;
  caption?: string;
  /** Which part of the photo the crop keeps. */
  position?: string;
}
interface Action {
  label: string;
  to: string;
}
interface Heading {
  eyebrow: string;
  title: string;
  accent: string;
}

export interface AudienceStep {
  title: string;
  accent: string;
  text: string;
  /** A photograph, or a small product preview in its place. One of the two. */
  photo?: Photo;
  visual?: ReactNode;
  /** The preview sets its own height instead of the 3:2 frame (a card taller than wide). */
  visualAuto?: boolean;
  /** A small element laid over the photograph, such as a sample card. */
  overlay?: ReactNode;
  action: Action;
}

export interface AudiencePageProps {
  hero: Heading & { text: string; primary: Action; secondary: Action };
  journey: Heading & { side: string; steps: AudienceStep[] };
  /** After the journey: the spaces around one hub, used as a design (no order, no counter). Optional. */
  longRun?: Heading & { side: string } & ({ content: ReactNode } | { label: string; hub?: number; steps: FlowStep[] });
  closing: ClosingCtaProps;
}

const NUMERALS = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII"];

const Cta = ({ label, to }: Action) => (label === JOIN_LABEL ? <JoinCta to={to} /> : <GlassCta to={to}>{label}</GlassCta>);

/** A journey stage is a secondary action: only Join Kretopia carries the primary weight. */
const StepCta = ({ label, to }: Action) => (label === JOIN_LABEL ? <JoinCta to={to} /> : <OutlineCta to={to}>{label}</OutlineCta>);

/**
 * Drives the vertical timeline from the scroll position, without taking the scroll over:
 * the gradient axis fills down to a reading line, each stage marker lights when the line reaches it,
 * stages fade in once, and photographs drift a few pixels. Reduced motion shows everything at rest.
 */
const useJourneyMotion = (list: React.RefObject<HTMLOListElement>) => {
  const reduced = useReducedMotion();
  useEffect(() => {
    const node = list.current;
    if (!node) return;
    const rows = Array.from(node.querySelectorAll<HTMLElement>(".kt-row"));
    const markers = rows.map((row) => row.querySelector<HTMLElement>(".kt-node"));
    node.toggleAttribute("data-motion", !reduced);

    let frame = 0;
    // A scroll only changes the list's viewport offset. Measure its children together on resize.
    let measure = true;
    let layout: { marker: number; top: number; height: number }[] = [];
    const update = () => {
      frame = 0;
      const top = node.getBoundingClientRect().top;
      if (measure) {
        layout = rows.map((row, i) => {
          const box = row.getBoundingClientRect();
          const marker = markers[i]?.getBoundingClientRect();
          return { top: box.top - top, height: box.height, marker: marker ? marker.top + marker.height / 2 - top : 0 };
        });
      }
      const first = layout[0]?.marker ?? 0;
      const last = layout[layout.length - 1]?.marker ?? 0;
      const line = window.innerHeight * 0.6 - top;
      if (measure) {
        node.style.setProperty("--axis-top", `${first}px`);
        node.style.setProperty("--axis-h", `${Math.max(last - first, 0)}px`);
        rows.forEach((row, i) => {
          const position = last > first ? (layout[i].marker - first) / (last - first) : 0;
          row.style.setProperty("--marker-position", `${position * 100}%`);
        });
        measure = false;
      }
      node.style.setProperty("--prog", reduced || last <= first ? "1" : String(Math.min(Math.max((line - first) / (last - first), 0), 1)));
      rows.forEach((row, i) => {
        const box = layout[i];
        row.toggleAttribute("data-lit", reduced || box.marker <= line);
        if (reduced || top + box.top < window.innerHeight * 0.88) row.setAttribute("data-seen", "");
        if (reduced) row.style.removeProperty("--py");
        else {
          const drift = Math.min(Math.max((top + box.top + box.height / 2 - window.innerHeight / 2) / window.innerHeight, -1), 1);
          row.style.setProperty("--py", `${(-drift * 14).toFixed(1)}px`);
        }
      });
    };
    const request = () => {
      if (!frame) frame = window.requestAnimationFrame(update);
    };
    const resize = () => {
      measure = true;
      request();
    };
    update();
    if (!reduced) window.addEventListener("scroll", request, { passive: true });
    window.addEventListener("resize", resize);
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(resize);
    observer?.observe(node);
    rows.forEach((row) => observer?.observe(row));
    return () => {
      window.removeEventListener("scroll", request);
      window.removeEventListener("resize", resize);
      observer?.disconnect();
      if (frame) window.cancelAnimationFrame(frame);
    };
  }, [list, reduced]);
};

const Actions = ({ primary, secondary }: { primary: Action; secondary: Action }) => (
  <div className="kt-actions">
    <Cta {...primary} />
    {secondary.label === JOIN_LABEL ? <JoinCta to={secondary.to} /> : <OutlineCta to={secondary.to}>{secondary.label}</OutlineCta>}
  </div>
);

export const AudiencePage = ({ hero, journey, longRun, closing }: AudiencePageProps) => {
  useHashScroll();
  const list = useRef<HTMLOListElement>(null);
  useJourneyMotion(list);

  return (
    <>
      <FeaturePageHeader
        eyebrow={hero.eyebrow.toUpperCase()}
        title={<>{hero.title}<br /></>}
        accentTitle={hero.accent}
        subtitle={hero.text}
        editorial
        tabs={<Actions primary={hero.primary} secondary={hero.secondary} />}
      />
      <div className="kt">

      <section id="journey" aria-labelledby="journey-title">
        <div className="kt-wrap">
          <SectionHead id="journey-title" eyebrow={journey.eyebrow} title={journey.title} accent={journey.accent} side={journey.side} />
          <ol className="kt-journey" ref={list}>
            {journey.steps.map((step, index) => (
              <li key={step.title} className="kt-row">
                <div className="kt-node" aria-hidden="true">
                  {NUMERALS[index]}
                </div>
                <figure className={step.visual ? `kt-media kt-media--ui${step.visualAuto ? " kt-media--auto" : ""}` : "kt-media kt-media--photo"}>
                  {step.visual ?? (step.photo && <img src={step.photo.src} alt={step.photo.alt} style={{ objectPosition: step.photo.position }} loading="lazy" decoding="async" />)}
                  {step.overlay}
                  {step.photo?.caption && <figcaption className="kt-cap">{step.photo.caption}</figcaption>}
                </figure>
                <div className="kt-copy">
                  <h3 className="kt-h3">
                    {step.title}
                    <br />
                    <span className="k-gradient-text">{step.accent}</span>
                  </h3>
                  <p className="kt-copy-text">{step.text}</p>
                  <StepCta {...step.action} />
                </div>
              </li>
            ))}
          </ol>
        </div>
      </section>


      {longRun && (
        <section id="long-run" className="kt-sec" aria-labelledby="long-run-title">
          <div className="kt-wrap">
            <SectionHead id="long-run-title" eyebrow={longRun.eyebrow} title={longRun.title} accent={longRun.accent} side={longRun.side} />
            {"content" in longRun ? longRun.content : <Showcase label={longRun.label} title={longRun.label} steps={longRun.steps} layout="loop" hub={longRun.hub ?? 0} unit="spaces" actionLabel="What you do" outcomeLabel="Good to know" />}
          </div>
        </section>
      )}

      <ClosingCta {...closing} />
      </div>
    </>
  );
};
