/**
 * KretopiaHero — Section 1 of the Kretopia landing page.
 *
 * v15: "Topics". The search bar is the one interaction and says what can be searched with compact topic labels on the bar: All
 * (default), Scout, People, Match. The topic travels with the words (heroSearchScope.ts) and every topic answers inside the one
 * results panel of UnifiedSearchDropdown; a guest sees that results exist and signs up to open them (the topic and the words come
 * back through the app's post-auth return). Copy is exactly: eyebrow, "Find Your People." (the shared .k-gradient-text, unmodified),
 * subheading, one supporting line, "Create your free Passport", "Hiring? Post an opportunity free." Choosing Scout, People or
 * Match tints the horizon.
 *
 * v14: "One search". The journeys and the three actions under the search were removed: the search became the entry point.
 *
 * v13: "Twilight". The planet lost its orbit and satellites and gained a real dusk: a horizon band and atmosphere whose colour
 * cools with height along the logo's own gradient (orange, magenta, violet, blue), a low sun that drifts along a softly lit limb,
 * clusters of city lights on the dark side and stars that thin out towards the glow. The journeys and the three actions merged
 * into one panel (HeroDock). Motion is choreographed: sky, planet, atmosphere, sun and lights arrive in that order, then slow idle
 * loops; the pointer parallaxes three depths, scrolling sinks the planet slower than the page, using the search lifts the glow and
 * hovering a journey tints the horizon. The headline's two words come in one after the other.
 *
 * v12: "Dark planet". The sky became a planet at dusk (HeroUniverse): a huge dark sphere rising from the bottom edge, its limb lit
 * by the logo gradient (violet, magenta, orange), slow clouds, three satellites on a dashed orbit, a low sun glint and a rare
 * shooting star; movement is transform and opacity only, one ~75 KB tileable cloud texture is the only image. The journeys are
 * three accent cards (People, Skills, Opportunities), the actions share one width with the search, and the brand mark sits above
 * a larger headline. Reduced motion paints the same planet, still.
 *
 * v11: "Kreto Universe". Eyebrow, "Find Your People.", one supporting line, the existing search (placeholder "Search people,
 * skills and opportunities", with an example search that rotates under it), the three journeys (People, Skills, Opportunities)
 * as quiet chips, and three outlined secondary actions. Behind it a restrained night sky (HeroUniverse): stars, slow orbits and
 * a small constellation of connection nodes, drawn as one SVG with transform and opacity loops only. Kreto below keeps the
 * greeting and the turn toward the pointer described in v10. Under prefers-reduced-motion the hero is static and complete.
 *
 * v10: Waving is the official 3D render, in HD. The 768px chibi art it used before
 * was a different character from the base Kreto (smaller head, finger gloves) and was
 * stretched past its resolution, which showed as pixels and mismatched colours. The two
 * layers are now cut from kreto-mascot-hero-wave.png (1378x1141, the render the base
 * Kreto and Flying come from), recolored to Flying's measured shell (pearl white-lavender,
 * mean RGB ~ 226,219,235), with the rim glow and halo removed, the ear lenses kept in
 * their own gloss and the eyes and K untouched. He is fitted to Flying's helmet size
 * (HELMET_OF_BOX) and turns toward the pointer in real perspective, his forearm sitting
 * in front of his body, with a contact shadow under his feet. The wave itself is still
 * a compositor transform on the arm layer, pivoting at the elbow.
 *
 * v9: The CTA pair wears the opt-in `k-cta-future` finish and the search field the sober
 * `k-search-hero` hairline (both in index.css); search and CTAs share one column.
 *
 * v8: Kreto mascot = Kreto_06_Waving, body perfectly still, only the hand waves.
 *
 * MASCOT — replaces the former <KretoCharacter variant="hero-wave" />, with
 * the exact same box and position: 180px from `lg`, 300px from 1440px,
 * `bottom-4`, `right-6` / `right-16`, hidden below `lg` (unchanged).
 * The 6-frame animated WebP bobbed the whole body and ran at ~4 fps, so it
 * looked jumpy. Kreto is now two lossless layers cut from the very same HD
 * art (768px): the BODY (never moves) and the raised forearm + HAND, which
 * pivots around the elbow with a compositor-driven transform (60 fps, no
 * decoding, no timers, no blob). At rest, body + arm are pixel-identical to
 * the original frame. Hover (mouse) or touch plays one fast wave. ~185 KB
 * in total instead of ~1.3 MB. See <KretoWave /> below.
 *
 * v6: hero-scoped logo-accurate gradient + gradient-text clipping fix.
 *
 * GRADIENT — sampled directly from the actual Kretopia "K" logo (pixel
 * samples, not eyeballed): blue #4012F8 at the top of the vertical stroke,
 * through purple #A516C5, to pink/magenta #F62489, to orange #FFA722 at
 * the diagonal's tip. KRETO_LOGO_GRADIENT below is that exact 4-stop
 * gradient at 135deg (matches the logo's own top-left-to-bottom-right
 * flow). It's defined and applied ONLY inside this file — not written
 * into any shared class/token — so it can't leak onto ClosingCTASection,
 * ForOrganisationsSection, or anywhere else that reuses
 * .btn-landing-primary/.landing-glow. Applied to: the accent headline
 * line, both CTA buttons (primary as a fill, secondary as a gradient
 * border so it still reads as secondary), and the signal field. Small
 * utility text (eyebrow labels, the "Free to start" line) stays plain —
 * gradient-filled text at that size reads as muddy, not on-brand.
 *
 * The gradient line uses the same staggered word reveal as the first line,
 * but without per-word CSS filter: a filtered descendant of a
 * background-clip:text parent disappears in Chromium after the animation.
 * Its own padding preserves the gradient's glyph edges.
 */
import { memo, useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import { Link } from "react-router-dom";
import { motion, useMotionValue, useScroll, useSpring, useTransform, type MotionValue } from "framer-motion";
import { useReducedMotion } from "@/hooks/useReducedMotion";
import { BrandLogo } from "@/components/BrandLogo";
import { UnifiedSearchDropdown } from "@/components/search/UnifiedSearchDropdown";
import { analytics } from "@/lib/analytics";
import { trackLandingCta } from "@/lib/landingFunnel";
import { GlassCta } from "@/components/public/PublicCta";
import { HeroUniverse, type HeroTint } from "@/components/landing/kretopia/HeroUniverse";
import { HeroPromptRotator } from "@/components/landing/kretopia/HeroPromptRotator";
import { isChristmasKretoOn } from "@/config/christmasKreto";
import type { HeroPrompt } from "@/lib/heroJourneys";
import { DEFAULT_SEARCH_SCOPE, HERO_TOPICS, HERO_TOPIC_PLACEHOLDER, type SearchScope } from "@/lib/heroSearchScope";
// HD artwork imported through Vite: hashed URL in production, no hand-written path to maintain.
// Both files are well over 4 KB, so never inlined as base64.
import kretoBodyUrl from "@/assets/brand/kreto/hero-wave-hd-body.webp";
import kretoArmUrl from "@/assets/brand/kreto/hero-wave-hd-arm.webp";
import christmasBodyUrl from "@/assets/brand/kreto/christmas-wave-body.webp";
import christmasArmUrl from "@/assets/brand/kreto/christmas-wave-arm.webp";
import newYearPartyUrl from "@/assets/brand/kreto/kreto-new-year-party.webp";
import { NEW_YEAR_PARTY_FROM, NEW_YEAR_PARTY_UNTIL } from "@/components/newyear/clock";

/* -------------------------------------------------------------------------- */
/*  Kreto mascot — the official 3D render, waving: still body, waving hand     */
/* -------------------------------------------------------------------------- */

/** One drawing of him, in two layers. The waving art is cut from the official render (kreto-mascot-hero-wave.png, 1378x1141: the same character
 *  as the base Kreto and Flying), not from the 768px chibi art the hero used before, so at 300px it is
 *  still downscaled on a 2x screen instead of stretched. `body` = Kreto without his forearm + hand,
 *  a 908x1076 canvas; `arm` = that forearm + hand (267x316 at 641,344 of the same canvas, same pixels,
 *  overlapping the joint by a few px so the two layers never leave a seam). */
interface KretoArt {
  bodyUrl: string;
  armUrl: string;
  /** Canvas size, in px. Everything below is in the same px. */
  w: number;
  h: number;
  arm: { x: number; y: number; w: number; h: number; pivotX: number; pivotY: number }; // pivot = elbow, in arm px
  helmetPx: number;
  right: string;
  /** Where the shadow under his feet lies in the box. */
  shadow: string;
}

const WAVING: KretoArt = {
  bodyUrl: kretoBodyUrl, armUrl: kretoArmUrl, w: 908, h: 1076,
  arm: { x: 641, y: 344, w: 267, h: 316, pivotX: 39, pivotY: 270 },
  helmetPx: 754, right: "-5%", shadow: "left-[26%] w-[46%]",
};

/** The same character in the same pose with a hat and a present, supplied by the founders and cut the same way (docs/product/CHRISTMAS_KRETO.md).
 *  `right` puts his helmet exactly where the waving one's is; the hat rises above the box and its pompom hangs to his left. */
const CHRISTMAS: KretoArt = {
  bodyUrl: christmasBodyUrl, armUrl: christmasArmUrl, w: 920, h: 1187,
  arm: { x: 706, y: 526, w: 214, h: 261, pivotX: 37, pivotY: 206 },
  helmetPx: 667, right: "-0.8%", shadow: "left-[36%] w-[51%]",
};

/** The New Year Kreto (party hat, popper, waving) is one picture with no separate forearm: he turns toward the pointer like the others but does not wave
 *  (`armUrl` is empty). Same box, same helmet size; shown on 31 December and 1 January only. */
const NEW_YEAR: KretoArt = {
  bodyUrl: newYearPartyUrl, armUrl: "", w: 820, h: 1093,
  arm: { x: 0, y: 0, w: 0, h: 0, pivotX: 0, pivotY: 0 },
  helmetPx: 580, right: "-2%", shadow: "left-[30%] w-[48%]",
};

/** Waving and Flying share one box (180px, 300px from 1440px). The figure is fitted so his helmet is
 *  0.65 of the box wide (Flying's is 0.677): his silhouette is then within ~7% of Flying's height and
 *  the takeoff swap does not jump. `helmetPx` = the helmet's width in canvas px. The waving Kreto's raised
 *  hand reaches 5% past the box's right edge; his feet sit on the box's bottom edge. */
const HELMET_OF_BOX = 0.65;
const figureStyle = ({ w, h, helmetPx, right }: KretoArt): CSSProperties => ({
  width: `${((w * HELMET_OF_BOX) / helmetPx) * 100}%`,
  height: `${((h * HELMET_OF_BOX) / helmetPx) * 100}%`,
  right,
  bottom: "-1%",
});

const pct = (n: number, of: number) => `${(n / of) * 100}%`;

/** The arm sits exactly over the body at rest. Everything is in % of the canvas, so it follows the
 *  180px / 300px box with no JS measuring. `will-change` keeps this layer on the compositor. */
const armStyle = ({ arm, w, h }: KretoArt): CSSProperties => ({
  left: pct(arm.x, w),
  top: pct(arm.y, h),
  width: pct(arm.w, w),
  height: pct(arm.h, h),
});
const armImgStyle = ({ arm }: KretoArt): CSSProperties => ({
  transformOrigin: `${pct(arm.pivotX, arm.w)} ${pct(arm.pivotY, arm.h)}`,
  willChange: "transform",
});

/** One fast wave (~1.1 s, ~3 swings, fading out): [time ms, degrees].
 *  Negative = toward Kreto's head, positive = outward; rest (0°) is the outer limit of the swing, so
 *  nothing behind the hand is ever uncovered. The mitten passes in front of the helmet's rim at the
 *  top of the swing, which is why the amplitude is smaller than the old 4-finger hand's. */
const WAVE_STEPS: ReadonlyArray<readonly [number, number]> = [
  [0, 0],
  [120, -10],
  [270, 2],
  [420, -9],
  [570, 2],
  [720, -7],
  [860, 1],
  [990, -4],
  [1120, 0],
];
const WAVE_MS = WAVE_STEPS[WAVE_STEPS.length - 1][0];
const WAVE_EASE = "cubic-bezier(0.37, 0, 0.63, 1)"; // ease-in-out sine: natural pendulum feel
const WAVE_KEYFRAMES: Keyframe[] = WAVE_STEPS.map(([t, deg]) => ({
  offset: t / WAVE_MS,
  transform: `rotate(${deg}deg)`,
  easing: WAVE_EASE,
}));

/** How far he turns toward the pointer (degrees) and how far his forearm sits in front of his body
 *  (px), which is what makes the turn read as depth rather than as a flat card tilting. */
const TILT_Y = 10;
const TILT_X = 6;
const ARM_DEPTH_PX = 22;
const PERSPECTIVE_PX = 900;

/** A layer moved toward the viewer by z is magnified by P / (P - z) about the perspective origin (the
 *  figure's centre). Scaling it by the inverse about that same point, written in the arm's own box,
 *  keeps the forearm exactly on his body at rest; only a turn reveals the offset. */
const armFrontStyle = ({ arm, w, h }: KretoArt): CSSProperties => ({
  transform: `translateZ(${ARM_DEPTH_PX}px) scale(${(PERSPECTIVE_PX - ARM_DEPTH_PX) / PERSPECTIVE_PX})`,
  transformOrigin: `${pct(w / 2 - arm.x, arm.w)} ${pct(h / 2 - arm.y, arm.h)}`,
});

const KretoWave = memo(function KretoWave({
  art,
  reducedMotion,
  pointerX,
  pointerY,
}: {
  art: KretoArt;
  reducedMotion: boolean;
  /** The hero's smoothed pointer position, 0..1 across the section. */
  pointerX: MotionValue<number>;
  pointerY: MotionValue<number>;
}) {
  // He sits at the right of the section (~0.85 across): left of him he turns left, above him he looks up.
  const rotateY = useTransform(pointerX, [0, 0.85, 1], [-TILT_Y, 0, TILT_Y * 0.3]);
  const rotateX = useTransform(pointerY, [0, 0.8, 1], [TILT_X, 0, -TILT_X * 0.5]);
  const bodyRef = useRef<HTMLImageElement>(null);
  const armRef = useRef<HTMLImageElement>(null);
  const waveRef = useRef<Animation | null>(null);
  const [ready, setReady] = useState(false);
  const alive = useRef(true);

  // Show Kreto only once both layers are downloaded AND decoded: `complete` only says the bytes
  // arrived, and a hand painted before the body reads as a floating glove.
  const checkReady = useCallback(() => {
    const body = bodyRef.current;
    const arm = armRef.current;
    const hasArm = Boolean(art.armUrl);
    if (!(body?.complete && body.naturalWidth > 0 && (!hasArm || (arm?.complete && arm.naturalWidth > 0)))) return;
    const show = () => {
      if (alive.current) setReady(true);
    };
    if (typeof body.decode === "function" && (!hasArm || (arm && typeof arm.decode === "function"))) {
      Promise.all([body.decode(), hasArm ? arm?.decode() : undefined]).then(show, show);
    } else {
      show();
    }
  }, [art.armUrl]);

  useEffect(() => {
    alive.current = true;
    checkReady(); // covers images already in cache
    return () => {
      alive.current = false;
      waveRef.current?.cancel();
    };
  }, [checkReady]);

  /** Hover (mouse) / touch (finger, pen): one wave at a time, starts instantly. */
  const play = useCallback(() => {
    const arm = armRef.current;
    if (!ready || reducedMotion || waveRef.current || !arm || typeof arm.animate !== "function") return;
    const wave = arm.animate(WAVE_KEYFRAMES, { duration: WAVE_MS });
    waveRef.current = wave;
    wave.onfinish = wave.oncancel = () => {
      waveRef.current = null;
    };
  }, [ready, reducedMotion]);

  // Greet once on arrival, then retain the existing hover/touch wave.
  useEffect(() => {
    if (reducedMotion) waveRef.current?.cancel();
    else play();
  }, [play, reducedMotion]);

  return (
    // No opacity / transform / z-index on this wrapper on purpose: that keeps it
    // out of its own stacking context, so the hit zone below (z-[2]) can sit above
    // the hero content (z-[1]) for hover, while the figure stays *under* the
    // bottom dissolve overlay exactly like the former one did.
    <div
      aria-hidden
      data-kreto-wave
      className="pointer-events-none absolute bottom-4 right-6 hidden h-[180px] w-[180px] select-none lg:block min-[1440px]:right-16 min-[1440px]:h-[300px] min-[1440px]:w-[300px]"
    >
      {/* Soft contact shadow under his feet: grounds the figure instead of leaving it on the page. */}
      <div
        className={`absolute bottom-[1%] ${art.shadow} h-[7%] rounded-[50%] bg-[radial-gradient(closest-side,rgba(24,10,52,0.34),transparent)] blur-[3px] transition-opacity duration-500 ${ready ? "opacity-100" : "opacity-0"}`}
      />

      {/* The figure box carries the perspective; inside it he turns toward the pointer and his forearm
          sits in front of his body, so the turn shows depth. All of it is compositor work. */}
      <div
        className={`absolute transition-opacity duration-300 ${ready ? "opacity-100" : "opacity-0"}`}
        style={{ ...figureStyle(art), perspective: PERSPECTIVE_PX }}
      >
        <motion.div
          className="absolute inset-0"
          style={{
            transformStyle: "preserve-3d",
            transformOrigin: "50% 92%",
            willChange: reducedMotion ? undefined : "transform",
            rotateX: reducedMotion ? 0 : rotateX,
            rotateY: reducedMotion ? 0 : rotateY,
          }}
        >
          <img
            ref={bodyRef}
            src={art.bodyUrl}
            alt=""
            width={art.w}
            height={art.h}
            loading="eager"
            {...{ fetchpriority: "high" }}
            decoding="async"
            draggable={false}
            onLoad={checkReady}
            className="absolute inset-0 h-full w-full select-none"
          />
          {art.armUrl && (
            <div className="absolute" style={reducedMotion ? armStyle(art) : { ...armStyle(art), ...armFrontStyle(art) }}>
              <img
                ref={armRef}
                src={art.armUrl}
                alt=""
                loading="eager"
                decoding="async"
                draggable={false}
                onLoad={checkReady}
                style={armImgStyle(art)}
                className="block h-full w-full select-none"
              />
            </div>
          )}
        </motion.div>
      </div>

      {/* Invisible hit zone: the wrapper is pointer-events-none like before. */}
      <div
        className="pointer-events-auto absolute inset-0 z-[2] touch-manipulation [-webkit-tap-highlight-color:transparent]"
        onPointerEnter={play}
        onPointerDown={play}
      />
    </div>
  );
});

const RISE_EASE = [0.2, 0.65, 0.3, 0.95] as const;

/** The mouse or trackpad kind of pointer: the only one the background drifts against. */
const hasFinePointer = () => typeof window !== "undefined" && typeof window.matchMedia === "function" && window.matchMedia("(hover: hover) and (pointer: fine)").matches;

/** The headline's coloured word: the logo gradient, swept slowly across it (still under reduced motion). */
/** The shared .k-gradient-text pads its inline box for the clip; this pulls the word back so it sits flush with "Your". */
const GRADIENT_WORD_STYLE: CSSProperties = { marginLeft: "-0.16em" };

export const KretopiaHero = () => {
  const reducedMotion = useReducedMotion();
  const sectionRef = useRef<HTMLElement>(null);
  const [query, setQuery] = useState("");
  const [searchFocused, setSearchFocused] = useState(false);
  const [finePointer, setFinePointer] = useState(false);
  const [paused, setPaused] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [christmas] = useState(() => isChristmasKretoOn());
  // The New Year Kreto stays as long as the New Year strip does.
  const [newYear] = useState(() => { const now = Date.now(); return now >= NEW_YEAR_PARTY_FROM && now < NEW_YEAR_PARTY_UNTIL; });

  // Pause the sky in place and stop the prompt timer while the hero is out of view.
  useEffect(() => {
    const section = sectionRef.current;
    if (!section) return;
    let inView = true;
    const sync = () => setPaused(!inView || document.hidden);
    const observer = typeof IntersectionObserver === "undefined" ? null : new IntersectionObserver(([entry]) => {
      inView = entry.isIntersecting;
      sync();
    });
    observer?.observe(section);
    document.addEventListener("visibilitychange", sync);
    sync();
    return () => {
      observer?.disconnect();
      document.removeEventListener("visibilitychange", sync);
    };
  }, []);

  /** Where the search looks: All by default, or one area. The horizon above the planet takes the colour of People, Match and Scout. */
  const [scope, setScope] = useState<SearchScope>(DEFAULT_SEARCH_SCOPE);
  const tint: HeroTint | null = scope === "people" ? "people" : scope === "match" ? "skills" : scope === "scout" ? "opportunities" : null;

  // How far the hero has scrolled out of view: the planet sinks a little slower than the page.
  const { scrollYProgress } = useScroll({ target: sectionRef, offset: ["start start", "end start"] });

  // Pointer response, shared by the planet and Kreto: one smoothed 0..1 position across the section.
  const pointerX = useMotionValue(0.5);
  const pointerY = useMotionValue(0.5);
  const smoothX = useSpring(pointerX, { stiffness: 40, damping: 22, mass: 0.6 });
  const smoothY = useSpring(pointerY, { stiffness: 40, damping: 22, mass: 0.6 });

  const handlePointerMove = (e: React.MouseEvent<HTMLElement>) => {
    if (reducedMotion) return;
    const rect = e.currentTarget.getBoundingClientRect();
    pointerX.set((e.clientX - rect.left) / rect.width);
    pointerY.set((e.clientY - rect.top) / rect.height);
  };
  const handlePointerLeave = () => {
    pointerX.set(0.5);
    pointerY.set(0.5);
  };

  useEffect(() => {
    setFinePointer(hasFinePointer());
  }, []);

  // Entrance: a short staggered rise, about 1.2 s in all, every block usable from the first frame. Nothing waits on it.
  const rise = (delay: number) =>
    reducedMotion
      ? { initial: false as const, animate: { opacity: 1, y: 0 }, transition: { duration: 0 } }
      : { initial: { opacity: 0, y: 14 }, animate: { opacity: 1, y: 0 }, transition: { duration: 0.55, delay, ease: RISE_EASE } };

  const word = (delay: number) =>
    reducedMotion
      ? { initial: false as const, animate: { opacity: 1, y: 0, filter: "blur(0px)" }, transition: { duration: 0 } }
      : {
          initial: { opacity: 0, y: "0.3em", filter: "blur(10px)" },
          animate: { opacity: 1, y: 0, filter: "blur(0px)" },
          transition: { duration: 0.9, delay, ease: RISE_EASE },
        };

  useEffect(() => {
    analytics.featureUsed("landing_hero_viewed", { location: "hero" });
  }, []);

  const pickPrompt = (prompt: HeroPrompt) => {
    setQuery(prompt.query);
    trackLandingCta("hero_example_search", "hero", { label: prompt.label });
    sectionRef.current?.querySelector<HTMLInputElement>('input[role="combobox"]')?.focus();
  };

  return (
    <section
      id="kretopia-hero"
      data-paused={paused || undefined}
      ref={sectionRef}
      className="relative flex min-h-[calc(100svh-4rem)] items-center sm:min-h-[calc(100svh-5rem)]"
      onMouseMove={handlePointerMove}
      onMouseLeave={handlePointerLeave}
    >
      {/* Decorative background layer only -- overflow-hidden stays scoped
          here so it clips the scene to the hero's bounds without also
          clipping the content above it. */}
      <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden">
        {/* A calm dusk vignette (dropped in Daylight via data-hero-vignette). */}
        <div
          data-hero-vignette
          className="absolute inset-0"
          style={{
            background:
              "radial-gradient(110% 70% at 50% 0%, rgba(64, 18, 248, 0.10), transparent 60%), radial-gradient(80% 60% at 0% 100%, rgba(0,0,0,0.5), transparent 60%)",
          }}
        />

        {/* The dark planet at the bottom, its limb lit in the logo gradient, with the sky above it. */}
        <HeroUniverse reducedMotion={reducedMotion} pointerX={smoothX} pointerY={smoothY} scroll={scrollYProgress} parallax={finePointer} energized={searchFocused} tint={tint} />
      </div>

      <div className="relative z-[1] mx-auto flex w-full max-w-[1100px] flex-col items-center px-5 pb-32 pt-8 text-center sm:px-8 sm:pb-40 sm:pt-10 lg:px-12">
        {/* The mark and the tagline on one line: the brand first, then the headline. */}
        <motion.div {...rise(0)} className="mb-4 flex items-center justify-center gap-3">
          <BrandLogo iconOnly size="sm" />
          <span aria-hidden className="h-4 w-px bg-border" />
          <p className="landing-eyebrow">The Creative Economy OS</p>
        </motion.div>

        {/* "People." wears the logo gradient through the shared .k-gradient-text, which carries the clipping slack
            (inline padding, box-decoration-break) a gradient word needs: the same gradient as every other headline on the page,
            unmodified. One line from `sm`; it wraps on a phone. */}
        <div className="max-w-full">
          <h1
            aria-label="Find Your People."
            className="landing-h1 landing-glow mx-auto max-w-full font-bold sm:whitespace-nowrap"
            style={{ lineHeight: 1.08, letterSpacing: "-0.035em", fontSize: "clamp(2.5rem, 11vw, 5.5rem)" }}
          >
            {/* Two words come in one after the other, each rising out of a soft blur. */}
            <motion.span aria-hidden className="inline-block" {...word(0.1)}>
              Find Your
            </motion.span>{" "}
            <motion.span aria-hidden className="inline-block" {...word(0.34)}>
              <span className="k-gradient-text" style={GRADIENT_WORD_STYLE}>
                People.
              </span>
            </motion.span>
          </h1>
        </div>

        <motion.p {...rise(0.18)} className="landing-sub mx-auto mt-4 max-w-2xl">
          Find paid work, meet collaborators and hire creative talent for your next project.
        </motion.p>

        {/* The topics and the field; submitting opens the app's public search page. */}
        <motion.div
          {...rise(0.3)}
          className="relative mt-7 w-full max-w-[48rem] sm:mt-8"
          onFocusCapture={() => setSearchFocused(true)}
          onBlurCapture={() => setSearchFocused(false)}
        >
          <UnifiedSearchDropdown
            variant="hero"
            intentSearch
            scopeSearch
            scopes={HERO_TOPICS}
            scope={scope}
            onScopeChange={setScope}
            placeholder={HERO_TOPIC_PLACEHOLDER}
            value={query}
            onValueChange={setQuery}
            onOpenChange={setSearchOpen}
          />
        </motion.div>

        {/* One quiet line under the field: the example search that rotates, then what the Passport is, at the same size. The example sits in a
            fixed-width slot, so its changing length never moves the sentence beside it. On a phone the two stack. */}
        <motion.div
          {...rise(0.36)}
          className="mt-3 flex w-full max-w-[56rem] flex-col items-center md:flex-row md:justify-center md:gap-4"
        >
          <HeroPromptRotator reducedMotion={reducedMotion} paused={paused || searchOpen || searchFocused} onPick={pickPrompt} className="md:w-[17rem] md:shrink-0 md:justify-end" />
          <span aria-hidden className="hidden h-3.5 w-px shrink-0 bg-border md:block" />
          <p className="min-h-8 max-w-[22rem] text-center [text-wrap:balance] text-xs font-medium leading-4 text-foreground/85 [text-shadow:0_0_14px_hsl(var(--background)/0.9)] md:min-h-0 md:max-w-none md:shrink-0 md:whitespace-nowrap md:text-left">
            Your work, experience and creative credits. One shareable profile.
          </p>
        </motion.div>

        {/* The offsets keep the button exactly where it was: the old sentence and its margins (60 px from the example's row, 80 px on a phone) are now the margin. */}
        <motion.div {...rise(0.5)} className="mt-12 flex flex-col items-center gap-3 sm:mt-7 md:mt-[3.75rem]">
          <GlassCta
            to="/auth?tab=signup"
            size="md"
            onClick={() => trackLandingCta("hero_create_passport", "hero", { label: "Create your free Passport" })}
          >
            Create your free Passport
          </GlassCta>
          <Link
            to="/post-opportunity"
            onClick={() => trackLandingCta("hero_post_opportunity", "hero", { label: "Hiring? Post an opportunity free." })}
            data-cta="company"
            className="rounded text-sm text-muted-foreground [text-shadow:0_0_14px_hsl(var(--background)/0.9)] underline-offset-4 transition-colors hover:text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-foreground/50"
          >
            Hiring? Post an opportunity free.
          </Link>
        </motion.div>
      </div>

      {/* Big main Kreto figure — Kreto_06_Waving (HD), still body + waving hand, same
          sizes and position as the former KretoCharacter: 180px (lg) → 300px (≥1440px). */}
      <KretoWave art={newYear ? NEW_YEAR : christmas ? CHRISTMAS : WAVING} reducedMotion={reducedMotion} pointerX={smoothX} pointerY={smoothY} />

      {/* bottom dissolve to next section */}
      <div
        aria-hidden
        className="absolute inset-x-0 bottom-0 h-16 pointer-events-none"
        style={{
          background: "linear-gradient(to bottom, transparent, hsl(var(--background)))",
        }}
      />
    </section>
  );
};

export default KretopiaHero;
