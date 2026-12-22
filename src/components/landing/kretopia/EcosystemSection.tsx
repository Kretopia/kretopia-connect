import { useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from "react";
import { BrandLogo } from "@/components/BrandLogo";
import { KretopiaIcon, type KretopiaIconName } from "@/components/pricing/KretopiaIcon";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { GlassCta, GlassCtaButton } from "@/components/public/PublicCta";
import { ROUTES } from "@/lib/routes";
import { SectionHead } from "./SectionHead";
import laptop from "@/assets/brand/photos/eco-laptop.webp";
import camera from "@/assets/brand/photos/eco-camera.webp";
import kreto from "@/assets/brand/photos/eco-kreto.webp";
import portrait from "@/assets/brand/photos/eco-portrait.webp";
import singer from "@/assets/brand/photos/eco-singer.webp";
import editing from "@/assets/brand/photos/eco-editing.webp";
import crowd from "@/assets/brand/photos/eco-crowd.webp";
import band from "@/assets/brand/photos/eco-band.webp";
import set from "@/assets/brand/photos/eco-set.webp";

/** One tile of a preview: a photo, a tag and two lines. All sample data, nothing live. */
interface Tile {
  image: string;
  tag: string;
  title: string;
  sub: string;
  chips?: string[];
  progress?: number;
  button?: string;
}

interface Toolbar {
  title?: string;
  meta?: string;
  search?: string;
  tabs?: string[];
  action?: string;
}

interface Space {
  name: string;
  kind: string;
  icon: KretopiaIconName;
  text: string;
  cta: string;
  to: string;
  toolbar: Toolbar;
  tiles: Tile[];
}

const SPACES: Space[] = [
  {
    name: "Creative Passport", kind: "Identity", icon: "passport", cta: "Explore Passport", to: "/creative-passport",
    text: "Your credits, your reel, your record. A professional identity that travels with you from set to set.",
    toolbar: { title: "Public Passport", meta: "Profile & credits" },
    tiles: [],
  },
  {
    name: "Studio", kind: "Production", icon: "studio", cta: "Explore Studio", to: ROUTES.studio,
    text: "Where projects take shape. Crew lists, call sheets and the people behind them, in one room.",
    toolbar: { title: "Projects", meta: "2 in progress", action: "+ Create" },
    tiles: [
      { image: camera, tag: "In progress", title: "Creative festival", sub: "Production workspace", progress: 65 },
      { image: kreto, tag: "In progress", title: "Quick collaboration", sub: "General workspace", progress: 40 },
    ],
  },
  {
    name: "Match", kind: "Discovery", icon: "match", cta: "Explore Match", to: ROUTES.match,
    text: "The right gaffer for Tuesday. The right director for the brand. Introductions, based on actual work.",
    toolbar: { search: "Search by name or role", action: "Filters" },
    tiles: [
      { image: portrait, tag: "Verified", title: "Sam C.", sub: "Filmmaker · Berlin", chips: ["Camera", "Film"], button: "View Passport" },
      { image: singer, tag: "Verified", title: "Maya L.", sub: "Performer · London", chips: ["Music", "Live"], button: "View Passport" },
    ],
  },
  {
    name: "Scout", kind: "Opportunities", icon: "scout", cta: "Explore Scout", to: ROUTES.scout,
    text: "Gigs and roles gathered in one place, sorted for you and ready to shortlist.",
    toolbar: { tabs: ["All Sources", "For You", "Shortlist"], action: "Scan now" },
    tiles: [
      { image: laptop, tag: "Design & brand", title: "Marketing Designer", sub: "Remote · Project-based", button: "View gig" },
      { image: editing, tag: "Video & motion", title: "Creative Video Editor", sub: "Remote · Freelance", button: "View gig" },
    ],
  },
  {
    name: "SoundStages", kind: "Spaces", icon: "soundstage", cta: "Explore SoundStages", to: ROUTES.stages,
    text: "Open a room or join a live creative session, or schedule a speed session.",
    toolbar: { title: "Creative sessions", action: "Open a room" },
    tiles: [
      { image: crowd, tag: "Open a room", title: "Creative SoundStage", sub: "Live collaboration", button: "Join a room" },
      { image: band, tag: "Scheduled sessions", title: "Speed session", sub: "Meet other creatives", button: "Schedule" },
    ],
  },
  {
    name: "Events", kind: "Community", icon: "events", cta: "Explore Events", to: ROUTES.events,
    text: "Screenings, showcases, festivals and workshops. Where the industry meets in person.",
    toolbar: { tabs: ["Upcoming", "Past", "All events"], meta: "Browse events" },
    tiles: [
      { image: set, tag: "Community", title: "Creative gathering", sub: "Community · Networking", button: "View event" },
      { image: singer, tag: "Showcase", title: "Creative showcase", sub: "Performance · Showcase", button: "View event" },
    ],
  },
];

const COUNT = SPACES.length;
const SWIPE = 45;
const wrap = (n: number) => ((n % COUNT) + COUNT) % COUNT;
/** Signed distance from the selected card, the short way round. */
const offset = (index: number, active: number) => {
  const d = wrap(index - active);
  return d > COUNT / 2 ? d - COUNT : d;
};

const Arrow = () => <KretopiaIcon name="arrow-right" size={16} aria-hidden="true" />;

/** The space as a small, illustrative product screen. Fictional sample data; it is never a live view. */
const Preview = ({ space }: { space: Space }) => (
  <div className="eco-preview">
    <div className="eco-mini" aria-hidden="true">
      <div className="eco-top">
        <BrandLogo lockup className="eco-logo" />
        <h4>{space.kind}</h4>
        <span className="eco-demo">Demo</span>
      </div>
      <div className="eco-toolbar">
        {space.toolbar.title && <b>{space.toolbar.title}</b>}
        {space.toolbar.search && <span className="eco-search">{space.toolbar.search}</span>}
        {space.toolbar.tabs && (
          <span className="eco-tabs">
            {space.toolbar.tabs.map((tab) => (
              <span key={tab}>{tab}</span>
            ))}
          </span>
        )}
        {space.toolbar.meta && <small>{space.toolbar.meta}</small>}
        {space.toolbar.action && <span className="eco-outline">{space.toolbar.action}</span>}
      </div>
      {space.tiles.length === 0 ? (
        <div className="eco-grid">
          <div className="eco-identity">
            <div className="eco-cover">
              <img src={laptop} alt="" draggable={false} />
            </div>
            <div className="eco-avatar">AM</div>
            <div className="eco-identity-main">
              <b>Alex M.</b>
              <span className="eco-verified">
                <KretopiaIcon name="shield" size={12} aria-hidden="true" /> Verified
              </span>
              <small>Creative producer · Remote</small>
              <span className="eco-chips">
                <span>Production</span>
                <span>Direction</span>
              </span>
              <span className="eco-outline">
                View Passport <Arrow />
              </span>
            </div>
          </div>
          <div className="eco-proof">
            <b>Credits &amp; Co-Signs</b>
            <span className="eco-stats">
              {[["8", "Credits"], ["5", "Verified"], ["3", "Co-signed"]].map(([n, label]) => (
                <span key={label}>
                  <b>{n}</b>
                  <small>{label}</small>
                </span>
              ))}
            </span>
            <span className="eco-credit">
              <b>Independent film project</b>
              <small>Producer · 2026</small>
            </span>
            <span className="eco-credit">
              <b>Creative campaign</b>
              <small>Director · 2025</small>
            </span>
          </div>
        </div>
      ) : (
        <div className="eco-grid">
          {space.tiles.map((tile) => (
            <div className="eco-tile" key={tile.title}>
              <div className="eco-art">
                <img src={tile.image} alt="" draggable={false} />
                <span className="eco-tag">{tile.tag}</span>
              </div>
              <div className="eco-info">
                <b>{tile.title}</b>
                <small>{tile.sub}</small>
                {tile.chips && (
                  <span className="eco-chips">
                    {tile.chips.map((chip) => (
                      <span key={chip}>{chip}</span>
                    ))}
                  </span>
                )}
                {tile.progress !== undefined && (
                  <>
                    <span className="eco-progress">
                      <span style={{ width: `${tile.progress}%` }} />
                    </span>
                    <small>{tile.progress}% complete</small>
                  </>
                )}
                {tile.button && (
                  <span className="eco-button">
                    {tile.button} <Arrow />
                  </span>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  </div>
);

/** I: the spaces, as a carousel driven by the cards, the arrows or the tabs under it. */
export const EcosystemSection = () => {
  const [active, setActive] = useState(2);
  const [open, setOpen] = useState<number | null>(null);
  const touch = useRef<{ x: number; y: number } | null>(null);
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);
  const returnTo = useRef<HTMLElement | null>(null);
  const stage = useRef<HTMLDivElement>(null);
  const go = (index: number, focusTab = false) => {
    const next = wrap(index);
    // Move focus only for keyboard commands or if the current card will lose its focused control.
    const leavingCard = next !== active && stage.current?.querySelector(".eco-card:focus-within");
    if (focusTab || leavingCard) tabs.current[next]?.focus({ preventScroll: !focusTab });
    setActive(next);
  };

  /** Arrows turn the carousel round; Home and End jump to the first and last space. */
  const onKey = (event: KeyboardEvent) => {
    const next = { ArrowLeft: wrap(active - 1), ArrowRight: wrap(active + 1), Home: 0, End: COUNT - 1 }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    go(next, true);
  };
  const onPointerUp = (event: PointerEvent) => {
    const start = touch.current;
    touch.current = null;
    if (!start) return;
    const dx = event.clientX - start.x;
    if (Math.abs(dx) > SWIPE && Math.abs(dx) > Math.abs(event.clientY - start.y)) go(active + (dx < 0 ? 1 : -1));
  };
  const shown = open === null ? null : SPACES[open];

  return (
    <section className="kt-sec" id="ecosystem" aria-labelledby="ecosystem-title">
      <div className="kt-wrap">
        <SectionHead
          id="ecosystem-title"
          eyebrow="I — One creative ecosystem"
          title="Every space you work in."
          accent="One creative ecosystem."
          side="Connect your professional identity, opportunities, collaborations and creative work."
        />
        <div className="eco-carousel">
          <div
            className="eco-stage"
            ref={stage}
            tabIndex={0}
            role="group"
            aria-roledescription="carousel"
            aria-label="Explore Kretopia spaces"
            onKeyDown={onKey}
            onPointerDown={(event) => {
              touch.current = event.pointerType === "mouse" ? null : { x: event.clientX, y: event.clientY };
            }}
            onPointerUp={onPointerUp}
            onPointerCancel={() => (touch.current = null)}
          >
            {SPACES.map((space, index) => {
              const d = offset(index, active);
              return (
                <article
                  key={space.name}
                  className="eco-card"
                  data-offset={d}
                  aria-hidden={Math.abs(d) > 1}
                  aria-label={`${index + 1} of ${COUNT}: ${space.name}`}
                  tabIndex={Math.abs(d) === 1 ? 0 : -1}
                  onClick={() => d !== 0 && go(index)}
                  onKeyDown={(event) => {
                    if (d !== 0 && (event.key === "Enter" || event.key === " ")) {
                      event.preventDefault();
                      go(index, true);
                    }
                  }}
                >
                  <Preview space={space} />
                  <div
                    className="eco-copy"
                    role="tabpanel"
                    id={`space-panel-${index}`}
                    aria-labelledby={`space-tab-${index}`}
                    aria-hidden={d !== 0}
                  >
                    <p className="landing-eyebrow">{space.kind}</p>
                    <h3>{space.name}</h3>
                    <p className="eco-desc">{space.text}</p>
                    <GlassCtaButton
                      className="eco-explore"
                      icon={<Arrow />}
                      tabIndex={d === 0 ? 0 : -1}
                      aria-label={`${space.cta}: open the ${space.name} preview`}
                      onClick={(event) => {
                        event.stopPropagation();
                        returnTo.current = event.currentTarget;
                        setOpen(index);
                      }}
                    >
                      {space.cta}
                    </GlassCtaButton>
                  </div>
                </article>
              );
            })}
          </div>
          <button className="eco-nav eco-prev" type="button" aria-label="Previous space" onClick={() => go(active - 1)}>
            <KretopiaIcon name="chevron-left" size={20} aria-hidden="true" />
          </button>
          <button className="eco-nav eco-next" type="button" aria-label="Next space" onClick={() => go(active + 1)}>
            <KretopiaIcon name="chevron-right" size={20} aria-hidden="true" />
          </button>
        </div>
        <p className="sr-only" aria-live="polite">{`${SPACES[active].name}, ${active + 1} of ${COUNT}`}</p>

        <div className="eco-tabsbar" role="tablist" aria-label="The Kretopia spaces" onKeyDown={onKey}>
          {SPACES.map((space, index) => (
            <button
              key={space.name}
              ref={(node) => {
                tabs.current[index] = node;
              }}
              className="eco-tab"
              type="button"
              role="tab"
              id={`space-tab-${index}`}
              aria-controls={`space-panel-${index}`}
              aria-selected={index === active}
              tabIndex={index === active ? 0 : -1}
              style={{ "--i": index } as CSSProperties}
              onClick={() => go(index)}
            >
              <KretopiaIcon name={space.icon} className="kt-gi" />
              <span>
                {space.name}
                <small>{space.kind}</small>
              </span>
            </button>
          ))}
        </div>
      </div>

      <Dialog open={shown !== null} onOpenChange={(next) => !next && setOpen(null)}>
        <DialogContent
          className="kt eco-dialog"
          brand={false}
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            returnTo.current?.focus();
          }}
        >
          {shown && (
            <>
              <DialogTitle className="eco-dialog-title">{shown.name} — product preview</DialogTitle>
              <Preview space={shown} />
              <DialogDescription className="eco-dialog-note">Illustrative product preview with fictional sample data. No live workspace connection.</DialogDescription>
              <GlassCta to={shown.to}>Open {shown.name} in Kretopia</GlassCta>
            </>
          )}
        </DialogContent>
      </Dialog>
    </section>
  );
};

/** Audience previews reuse the carousel without changing its sample data. */
export const SpacePreview = ({ name }: { name: "Passport" | "Studio" | "Match" | "Scout" | "SoundStages" | "Events" }) => {
  const space = SPACES.find((entry) => entry.name === (name === "Passport" ? "Creative Passport" : name)) ?? SPACES[0];
  if (name === "Match") {
    const tiles = space.tiles.map((tile) => ({ ...tile, tag: "Co-signed credit" }));
    return <Preview space={{ ...space, tiles }} />;
  }
  return <Preview space={space} />;
};

export const ScoutPreview = () => <SpacePreview name="Scout" />;
