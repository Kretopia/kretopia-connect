import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import { KretopiaIcon, type KretopiaIconName } from "@/components/pricing/KretopiaIcon";
import { useReducedMotion } from "@/hooks/useReducedMotion";
import kretoDesk from "@/assets/brand/photos/kreto-desk.webp";
import kretoDirector from "@/assets/brand/kreto/kreto-director-mic.webp";
import kretoDetective from "@/assets/brand/kreto/kreto-detective-scout.webp";
import kretoConnector from "@/assets/brand/kreto/kreto-connector-cutout.webp";
import "./KretoMorph.css";

/**
 * Kreto's changing creative perspectives: one fixed stage, one crossfade, a few icon-only windows.
 * The sources are the approved illustrations. Each one is placed so the black face display lands on the same
 * spot and has the same width, which keeps the head still while the body, props and windows change.
 * The windows are drawn here, never baked into the artwork. Adding a role is one more entry in ROLES.
 */
interface Role {
  id: string;
  name: string;
  src: string;
  width: number;
  height: number;
  /** The black face display inside the source, in source pixels: centre and width. */
  face: { x: number; y: number; w: number };
  /** Horizontal extent of the visible figure in the source, to centre the whole figure around its head. */
  body: [number, number];
  /** Fraction of the source height, from the bottom, that fades out (cut-off or untidy feet). */
  fade?: number;
  /** Same, from the right edge, where the source was cut off or carries a clipped glow. */
  fadeRight?: number;
  windows: KretopiaIconName[];
}

const ROLES: Role[] = [
  { id: "executive-producer", name: "Executive Producer", src: kretoDesk, width: 981, height: 881, face: { x: 501, y: 215, w: 350 }, body: [23, 956], windows: ["passport", "scout", "task"] },
  { id: "film-video", name: "Film & Video Producer", src: kretoDirector, width: 600, height: 560, face: { x: 279, y: 140, w: 242 }, body: [19, 581], fade: 0.14, fadeRight: 0.06, windows: ["video", "studio", "task"] },
  { id: "opportunity-discovery", name: "Opportunity Discovery", src: kretoDetective, width: 515, height: 600, face: { x: 290, y: 150, w: 277 }, body: [16, 498], fade: 0.1, fadeRight: 0.08, windows: ["scout", "search", "match"] },
  { id: "talent-community", name: "Talent & Community", src: kretoConnector, width: 480, height: 480, face: { x: 255, y: 192, w: 210 }, body: [60, 440], fade: 0.22, fadeRight: 0.16, windows: ["people", "connection-path", "passport"] },
];

/** Stage geometry, as fractions of the stage width. */
const FACE = 0.34;
const FACE_Y = 0.24;
const ASPECT = 0.9;
const INTERVAL_MS = 5000;
const SLOTS: [number, number][] = [[0.05, 0.1], [0.84, 0.08], [0.88, 0.36]];

const mask = (role: Role) =>
  `linear-gradient(to bottom,#000 ${(1 - (role.fade ?? 0)) * 100}%,transparent),linear-gradient(to right,#000 ${(1 - (role.fadeRight ?? 0)) * 100}%,transparent)`;

const place = (role: Role): CSSProperties => {
  const s = FACE / role.face.w;
  const bodyCentre = (role.body[0] + role.body[1]) / 2;
  const left = 0.5 + (role.face.x - bodyCentre) * s - role.face.x * s;
  const top = (FACE_Y - role.face.y * s) / ASPECT;
  return {
    width: `${role.width * s * 100}%`,
    left: `${left * 100}%`,
    top: `${top * 100}%`,
    ...(role.fade ? { WebkitMaskImage: mask(role), maskImage: mask(role), WebkitMaskComposite: "source-in", maskComposite: "intersect" } : {}),
  };
};

export const KretoMorph = ({ compact = false, eager = false }: { compact?: boolean; eager?: boolean }) => {
  const reduced = useReducedMotion();
  const root = useRef<HTMLDivElement>(null);
  const [index, setIndex] = useState(0);
  const [userPaused, setUserPaused] = useState(false);
  const [inView, setInView] = useState(true);
  const [tabVisible, setTabVisible] = useState(true);
  const [announce, setAnnounce] = useState("");

  useEffect(() => {
    const node = root.current;
    if (!node || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(([entry]) => setInView(entry.isIntersecting), { threshold: 0.25 });
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const onChange = () => setTabVisible(document.visibilityState !== "hidden");
    document.addEventListener("visibilitychange", onChange);
    return () => document.removeEventListener("visibilitychange", onChange);
  }, []);

  const running = !reduced && !userPaused && inView && tabVisible;
  useEffect(() => {
    if (!running) return;
    const timer = window.setTimeout(() => setIndex((i) => (i + 1) % ROLES.length), INTERVAL_MS);
    return () => window.clearTimeout(timer);
  }, [running, index]);

  const go = useCallback((step: number) => {
    setIndex((i) => {
      const next = (i + step + ROLES.length) % ROLES.length;
      setAnnounce(`Showing Kreto as ${ROLES[next].name}.`);
      return next;
    });
  }, []);

  const active = ROLES[index];
  const slots = compact ? SLOTS.slice(0, 2) : SLOTS;

  return (
    <div
      ref={root}
      className={`kt-morph${compact ? " kt-morph--compact" : ""}`}
    >
      <div className="kt-morph__stage" style={{ aspectRatio: `1 / ${ASPECT}` }}>
        {ROLES.map((role, i) => (
          <img
            key={role.id}
            className="kt-morph__img"
            data-active={i === index || undefined}
            src={role.src}
            alt={i === index ? `Kreto as ${role.name}` : ""}
            aria-hidden={i === index ? undefined : true}
            width={role.width}
            height={role.height}
            loading={eager && i === 0 ? "eager" : "lazy"}
            decoding="async"
            style={place(role)}
          />
        ))}
        <ul className="kt-morph__windows" aria-hidden="true">
          {ROLES.map((role, i) =>
            slots.map(([x, y], slot) => (
              <li
                key={`${role.id}-${slot}`}
                data-active={i === index || undefined}
                style={{ left: `${x * 100}%`, top: `${y * 100}%`, transitionDelay: i === index ? `${120 + slot * 90}ms` : "0ms" }}
              >
                <KretopiaIcon name={role.windows[slot]} />
              </li>
            )),
          )}
        </ul>
      </div>
      <div className="kt-morph__ctl" role="group" aria-label="Kreto perspectives">
        <button type="button" onClick={() => go(-1)} aria-label="Previous perspective">
          <KretopiaIcon name="arrow-left" />
        </button>
        <p className="kt-morph__role">
          <span>Kreto as</span>
          <strong>{active.name}</strong>
        </p>
        <button type="button" onClick={() => go(1)} aria-label="Next perspective">
          <KretopiaIcon name="arrow-right" />
        </button>
        {!reduced && (
          <button type="button" onClick={() => setUserPaused((paused) => !paused)} aria-label={userPaused ? "Resume automatic changes" : "Pause automatic changes"}>
            <KretopiaIcon name={userPaused ? "play" : "pause"} />
          </button>
        )}
      </div>
      <span className="sr-only" aria-live="polite">{announce}</span>
    </div>
  );
};
