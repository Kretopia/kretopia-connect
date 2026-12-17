/**
 * The one place the shape of a card is decided. The values are those of the Scout hybrid card (Scout_Card_Hybrid.html: radius 16, a 16:9 cover,
 * 20px of padding and a 13px gap, a 21px headline, a hairline above the footer, 34px buttons with a 9px radius, a .28s flip, a gentle tilt),
 * written in the app's theme tokens so Daylight and Midnight both work. A card never declares its own radius, shadow, cover ratio, padding
 * or type scale: it fills the slots of CardShell, and cardDrift.test.ts fails the build when a card file tries.
 */

/** What a face may hold. The shell enforces it, so a card cannot grow with its content. */
export const CARD_BUDGET = { titleLines: 2, descriptionLines: 2, tags: 3, trustLines: 2 } as const;

// Tailwind needs whole class names in the source, so a number of lines is looked up, never interpolated.
const CLAMP: Record<number, string> = { 1: "line-clamp-1", 2: "line-clamp-2", 3: "line-clamp-3" };
export const clampClass = (lines: number) => CLAMP[lines] ?? CLAMP[2];

// Shape. HoloCard (the tilt shell) takes the radius and the elevation from here too, so there is one answer.
export const CARD_RADIUS = "rounded-2xl";
export const CARD_SHADOW = "shadow-[0_18px_44px_-20px_rgba(0,0,0,0.65),0_2px_0_0_rgba(255,255,255,0.06)_inset]";
export const CARD_COVER_RATIO = "aspect-[16/9]";
export const CARD_PORTRAIT_COVER = "aspect-[4/5] max-h-[420px]";
export const CARD_PORTRAIT_DECK = "mx-auto w-full max-w-[460px]";

// Faces. Front and back share one grid cell; the back is turned away by backface-visibility.
export const CARD_FACE = `relative flex min-w-0 flex-col overflow-hidden ${CARD_RADIUS} border border-border bg-card [grid-area:1/1]`;
// The back is laid over the front's box (absolute, inset-0) instead of sharing its grid cell: a back taller than the front used to stretch
// the whole card (and so its row) the moment it was first turned. Now the front alone decides the footprint, before, during and after the
// flip, and a long back scrolls inside it (CARD_BACK_SCROLL) while its footer stays in reach.
export const CARD_FACE_BACK = "absolute inset-0 bg-card";
// How a face stays the right way round. Each face carries its own rotation (0 and 180 degrees): a face with no transform of its own is
// not reliably culled by `backface-visibility` when its parent turns, which is what let the back show through, mirrored, after a card was
// flipped back. CardShell also takes the face that is turned away out of rendering once the turn has ended (`visibility: hidden`), so a
// mirrored face cannot stay on screen whatever a browser's compositor does with the layers inside it.
export const CARD_FACE_STYLE = { backfaceVisibility: "hidden", WebkitBackfaceVisibility: "hidden" } as const;
export const CARD_FRONT_TRANSFORM = "rotateY(0deg)";
export const CARD_BACK_TRANSFORM = "rotateY(180deg)";
/** The turn lasts this long; the same number is in CARD_FLIP_INNER's `duration-[280ms]`. */
export const CARD_FLIP_MS = 280;
export const CARD_FLIP_OUTER = "h-full [perspective:1300px]";
export const CARD_FLIP_INNER = "relative grid h-full [transform-style:preserve-3d] transition-transform duration-[280ms] ease-[cubic-bezier(0.2,0.7,0.3,1)] motion-reduce:transition-none";

// Cover: a fixed ratio, so every card in a row has the same picture height.
export const CARD_COVER = `relative ${CARD_COVER_RATIO} shrink-0 overflow-hidden`;
export const CARD_COVER_SCRIM = "pointer-events-none absolute inset-0 bg-gradient-to-b from-background/10 via-transparent to-card/60";
export const CARD_COVER_OVERLAY = "absolute inset-x-[15px] top-[15px] z-[2] flex items-start justify-between gap-2.5";

// Body and type scale.
// The padding a card's content sits in, on its own for a card that lays its content out differently (the Match deck's two columns).
export const CARD_PAD = "p-5 max-[420px]:p-4";
export const CARD_BODY = `flex min-w-0 flex-1 flex-col gap-[13px] ${CARD_PAD}`;
export const CARD_BODY_BACK = "flex min-h-0 min-w-0 flex-1 flex-col gap-[18px] p-6 max-[420px]:p-[19px]";
// What the back holds scrolls here, inside the card; overscroll-contain keeps the end of it from scrolling the page behind.
// A scrolling box is its own compositing layer: it carries the face's backface rule itself, so it is culled with the face.
export const CARD_BACK_SCROLL = "flex min-h-0 flex-1 flex-col gap-[18px] overflow-y-auto overscroll-contain pr-1 [backface-visibility:hidden] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";
export const CARD_TITLE = "text-left text-[21px] font-bold leading-[1.28] tracking-[-0.025em] text-foreground [overflow-wrap:anywhere] max-[420px]:text-[19px]";
// A line of who and where. `CARD_META` keeps it to one line; a card with room for more (the Match deck) wraps it at the same size.
export const CARD_META_LINES = "text-xs leading-normal text-muted-foreground";
export const CARD_META = `truncate ${CARD_META_LINES}`;
export const CARD_DESCRIPTION = "text-xs leading-[1.55] text-foreground/80";
export const CARD_LABEL = "text-[9px] font-bold uppercase tracking-[0.07em] text-muted-foreground";
export const CARD_BACK_LABEL = "flex items-center gap-[7px] text-[10px] font-extrabold uppercase tracking-[0.12em] text-muted-foreground";
export const CARD_TAGS = "flex flex-wrap gap-1.5";
// Provenance: what a listing is and who stands behind it. Small, bounded, and never moved off the front (it is a trust rule, not decoration).
export const CARD_TRUST = "text-[10px] leading-snug text-muted-foreground";
export const CARD_FOOTER = "mt-auto flex flex-wrap items-center justify-between gap-[9px] border-t border-border pt-[13px]";

// A title that makes the whole card its target: the link's ::after covers the face, and what must stay clickable sits above it.
export const CARD_STRETCH = "after:absolute after:inset-0 after:rounded-2xl after:content-[''] focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-ring";
export const CARD_ABOVE = "relative z-[3]";

// Actions. One primary (a solid ink fill) and one icon-only secondary; the only other icon controls live on the cover.
// Solid surfaces, no glow and no gradient border: the primary is told apart by contrast alone, in Daylight and in Midnight.
export const CARD_BTN =
  "relative inline-flex min-h-[34px] items-center justify-center gap-[7px] whitespace-nowrap rounded-[9px] border border-border bg-muted/40 px-3 text-[11px] font-bold leading-[1.3] text-foreground " +
  "transition-colors duration-150 hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60 motion-reduce:transition-none";
export const CARD_BTN_PRIMARY = "border-foreground bg-foreground text-background hover:bg-foreground/85 active:bg-foreground/75";
/** Kept for the cards that spread it next to CARD_BTN_PRIMARY: the primary no longer needs an inline style. */
export const CARD_BTN_PRIMARY_STYLE = {} as const;
export const CARD_ICON_BTN =
  "inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-[10px] border border-border bg-background/90 text-foreground/80 transition-colors " +
  "hover:bg-background hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";
export const CARD_ICON_BTN_ON = "border-energy/50 bg-energy/15 text-energy";
export const CARD_TEXT_ACTION =
  "inline-flex min-h-[34px] items-center gap-[5px] rounded-md px-1 py-1.5 text-[11px] font-bold text-energy hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring whitespace-nowrap";

// Small labels on the cover and in the tags.
export const CARD_PILL = "inline-flex items-center gap-[5px] rounded-full border px-2 py-[5px] text-[10px] font-bold leading-[1.2] tracking-[0.025em]";
export const CARD_PILL_TONE = {
  origin: "border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
  type: "border-border bg-background/90 font-medium text-foreground/80",
  plain: "border-border bg-muted/50 text-muted-foreground",
} as const;
export type CardPillTone = keyof typeof CARD_PILL_TONE;
