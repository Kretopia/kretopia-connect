/**
 * The chip a person picks one of (a craft on the Match grid, who to meet on the deck): the classes only, so each surface keeps its own
 * element and role (`radio` in a radiogroup).
 *
 * Selected is a solid ink fill with the page colour as its text; unselected is a hairline chip on the card. No gradient, no glow: the
 * choice is told by contrast (well above 4.5:1 in Daylight and in Midnight), the transition is one colour fade, and the 40px height
 * with 36px on wide pointers keeps it comfortable under a thumb.
 */
export const CHOICE_CHIP =
  "inline-flex h-10 items-center gap-1.5 whitespace-nowrap rounded-full border px-3.5 text-xs font-semibold transition-colors duration-200 " +
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background sm:h-9";
export const CHOICE_CHIP_ON = "border-foreground bg-foreground text-background";
export const CHOICE_CHIP_OFF = "border-border bg-card text-foreground/80 hover:border-foreground/40 hover:bg-muted hover:text-foreground active:bg-muted/70";
