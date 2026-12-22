import type { ReactNode } from "react";
import "@/components/landing/kretopia/public-tokens.css";

interface SectionHeadProps {
  id: string;
  eyebrow: string;
  title: string;
  /** Second line of the title, in the logo gradient. */
  accent: string;
  side?: ReactNode;
  /** Allow a disclosure to return keyboard focus to its title. */
  tabIndex?: -1;
}

const Title = ({ id, eyebrow, title, accent, tabIndex }: SectionHeadProps) => (
  <>
    <p className="landing-eyebrow kt-eb">{eyebrow}</p>
    <h2 className="kt-h2" id={id} tabIndex={tabIndex}>
      {title}
      <br />
      <span className="k-gradient-text">{accent}</span>
    </h2>
  </>
);

/** The one section intro: eyebrow, two-line title, and the phrase beside it. Without `side` it sits inside a section's own column. */
export const SectionHead = (props: SectionHeadProps) =>
  props.side ? (
    <div className="kt-head">
      <div>
        <Title {...props} />
      </div>
      <p className="kt-side">{props.side}</p>
    </div>
  ) : (
    <Title {...props} />
  );
