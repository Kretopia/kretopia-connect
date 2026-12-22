import { useEffect, useRef, useState } from "react";
import { useReducedMotion } from "@/hooks/useReducedMotion";
import { GlassCta, JOIN_LABEL, JoinCta, OutlineCta } from "@/components/public/PublicCta";

interface Action {
  label: string;
  to: string;
}

export interface ClosingCtaProps {
  /** The static start of the headline. */
  lead: string;
  /** Complete endings of the headline, shown one at a time. */
  phrases: readonly string[];
  text: string;
  primary: Action;
  secondary?: Action;
}

const INTERVAL_MS = 4000;

const renderAction = (action: Action, secondary: boolean) =>
  action.label === JOIN_LABEL ? <JoinCta to={action.to} /> : secondary ? <OutlineCta to={action.to}>{action.label}</OutlineCta> : <GlassCta to={action.to}>{action.label}</GlassCta>;

/**
 * The one closing call of every public page. Only the content changes between pages.
 * One phrase at a time, all stacked in one grid cell so the heading never changes size.
 * The rotation stops when the section is off screen, in a hidden tab, while a keyboard user has focus inside it, and for reduced motion.
 */
export const ClosingCta = ({ lead, phrases, text, primary, secondary }: ClosingCtaProps) => {
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false); // while keyboard focus is inside the section
  const [visible, setVisible] = useState(false);
  const reduced = useReducedMotion();
  const [tabVisible, setTabVisible] = useState(() => typeof document === "undefined" || !document.hidden);
  const ref = useRef<HTMLElement>(null);

  useEffect(() => {
    const onVisibility = () => setTabVisible(!document.hidden);
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, []);

  useEffect(() => {
    const node = ref.current;
    if (!node || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting), { threshold: 0.3 });
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  const running = visible && tabVisible && !paused && !reduced && phrases.length > 1;
  useEffect(() => {
    if (!running) return;
    const timer = window.setInterval(() => setIndex((current) => (current + 1) % phrases.length), INTERVAL_MS);
    return () => window.clearInterval(timer);
  }, [running, phrases.length]);

  return (
    <section
      className="kt-close"
      id="join"
      aria-labelledby="join-title"
      ref={ref}
      onFocus={(event) => setPaused(event.target.matches(":focus-visible"))}
      onBlur={() => setPaused(false)}
    >
      <div className="kt-wrap kt-close__inner">
        <h2 className="kt-close__title" id="join-title">
          <span className="kt-close__lead">{lead}</span>
          <span className="kt-close__stack">
            {phrases.map((phrase, i) => (
              <span key={phrase} className="kt-close__item k-gradient-text" data-active={i === index || undefined} aria-hidden={i !== index}>
                {phrase}
              </span>
            ))}
          </span>
        </h2>
        <p className="kt-sub">{text}</p>
        <div className="kt-actions">
          {renderAction(primary, false)}
          {secondary && renderAction(secondary, true)}
        </div>
      </div>
    </section>
  );
};
