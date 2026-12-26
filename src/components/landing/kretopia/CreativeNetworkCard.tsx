import type { CSSProperties } from "react";
import { BrandLogo } from "@/components/BrandLogo";
import "./CreativeNetworkCard.css";

/**
 * "The Creative Network": the K mark at the centre of an orbit of the spaces of Kretopia.
 * Presentation-only. It is the owner's supplied orbital card (design system, OrbitalHero), drawn from the app's own tokens; it is not a
 * component of the signed-in app and it reads nothing. The rings and chips are decorative, so the card carries one label.
 * Reduced motion: the orbit and the floating stand still.
 */

const NODES: { name: string; x: number; y: number; delay: number }[] = [
  { name: "Passport", x: 50, y: 8, delay: -1 },
  { name: "Scout", x: 83, y: 36, delay: -2 },
  { name: "Match", x: 76, y: 78, delay: -3 },
  { name: "Studio", x: 24, y: 78, delay: -4 },
  { name: "Community", x: 18, y: 36, delay: -5 },
];

export const CreativeNetworkCard = () => (
  <article className="kt-cn" aria-label="The creative network: Passport, Scout, Match, Studio and Community">
    <div className="kt-cn-inner">
      <p className="kt-cn-badge">
        <span aria-hidden className="kt-cn-dot" />
        The Creative Network
      </p>
      <div className="kt-cn-orb" aria-hidden>
        <span className="kt-cn-ring" />
        <span className="kt-cn-ring kt-cn-ring--dashed" />
        <span className="kt-cn-ring kt-cn-ring--quiet" />
        <span className="kt-cn-core">
          <BrandLogo iconOnly size="lg" />
        </span>
        {NODES.map((node) => (
          <span key={node.name} className="kt-cn-node" style={{ "--x": `${node.x}%`, "--y": `${node.y}%`, "--delay": `${node.delay}s` } as CSSProperties}>
            {node.name}
          </span>
        ))}
      </div>
      <div className="kt-cn-foot">
        <div>
          <p className="kt-cn-label">Identity</p>
          <p className="kt-cn-stat">People · Work</p>
        </div>
        <div>
          <p className="kt-cn-label">Network</p>
          <p className="kt-cn-stat">Connected ecosystem</p>
        </div>
      </div>
    </div>
  </article>
);
