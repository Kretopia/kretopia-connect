import { useEffect, useId, useRef, useState, type CSSProperties, type MouseEvent, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, BookOpen, Eye, ExternalLink, RotateCcw } from "lucide-react";
import { HoloCard } from "@/components/passport/HoloCard";
import { cn } from "@/lib/utils";
import {
  CARD_ABOVE, CARD_BACK_LABEL, CARD_BACK_SCROLL, CARD_BODY, CARD_BODY_BACK, CARD_BTN, CARD_BTN_PRIMARY, CARD_BTN_PRIMARY_STYLE, CARD_BUDGET, CARD_COVER, CARD_COVER_OVERLAY,
  CARD_BACK_TRANSFORM, CARD_FLIP_MS, CARD_FRONT_TRANSFORM,
  CARD_COVER_SCRIM, CARD_PORTRAIT_COVER, CARD_DESCRIPTION, CARD_FACE, CARD_FACE_BACK, CARD_FACE_STYLE, CARD_FLIP_INNER, CARD_FLIP_OUTER, CARD_FOOTER, CARD_ICON_BTN,
  CARD_ICON_BTN_ON, CARD_META, CARD_PILL, CARD_PILL_TONE, CARD_STRETCH, CARD_TAGS, CARD_TEXT_ACTION, CARD_TITLE, CARD_TRUST, clampClass,
  type CardPillTone,
} from "./cardTokens";

/** Where something goes: in the app (`to`), to another site in a new tab (`href`), or to the caller (`onClick`). */
export interface CardTarget {
  to?: string;
  href?: string;
  rel?: string;
  onClick?: (event: MouseEvent) => void;
  ariaLabel?: string;
  /** A button that is waiting for an answer cannot be pressed again. */
  disabled?: boolean;
}

/** The card's one primary action. */
export interface CardAction extends CardTarget {
  label: string;
  testId?: string;
}

/** The card's one secondary action: an icon, always with the name a screen reader reads. */
export interface CardIconAction extends CardTarget {
  icon: ReactNode;
  label: string;
  testId?: string;
  pressed?: boolean;
  /** Words for assistive technology only, when the control's text is part of what a screen reader and a test should find. */
  srText?: string;
}

/** The turned side of a card. It is only built once the card is first flipped, so a long list stays light. */
export interface CardBack {
  /** What a screen reader hears for the back face, after the title. */
  label: string;
  /** The small label above the title on the back. */
  eyebrow: ReactNode;
  children: ReactNode;
  /** Beside "Flip back" in the back's footer. */
  actions?: ReactNode;
  /** Called each time the back is opened. */
  onOpen?: () => void;
}

export interface CardShellProps {
  /** Same Scout surface, with cover and body side by side on wide decks. */
  landscape?: boolean;
  portrait?: boolean;
  onFlipChange?: (flipped: boolean) => void;
  testId?: string;
  /** Render a static Kretopia surface without the pointer-tracked HoloCard shell. */
  flat?: boolean;
  title: string;
  /** Where the title goes. With `stretch`, the whole card is that target. */
  open?: CardTarget;
  stretch?: boolean;
  /** The picture. The shell gives it a fixed 16:9 box, whatever it holds. */
  cover: ReactNode;
  /** Top left of the cover: where the thing comes from, what kind it is. */
  coverStart?: ReactNode;
  /** Top right of the cover: icon-only controls (save, open the source, dismiss). They are over the picture, not footer actions. */
  coverControls?: ReactNode;
  /** One line, cut off with an ellipsis. */
  meta?: ReactNode;
  /** Two lines at most outside the complete Match portrait; the rest stays on the detail view. */
  description?: ReactNode;
  /** Three at most outside the complete Match portrait. */
  tags?: ReactNode[];
  /** Extra public Passport fields on Match's single front; other cards keep these on their back. */
  details?: ReactNode;
  /** What this is and who stands behind it (an outside listing says so here). Two lines at most, always on the front. */
  trust?: ReactNode;
  primary?: CardAction;
  /**
   * The card's own action component, drawn where the primary action goes, for an action that owns its own state or dialog (Quick Apply)
   * and so cannot be described as a target. It is given the primary's place, never a second one: ignored when `primary` is set.
   */
  action?: ReactNode;
  /** Ignored when the card has a `back`: the secondary action is then the one that turns it. */
  secondary?: CardIconAction;
  back?: CardBack;
  className?: string;
}

/** The small rounded labels on the cover and in the tags. */
export function CardPill({ tone = "plain", className, children }: { tone?: CardPillTone; className?: string; children: ReactNode }) {
  return <span className={cn(CARD_PILL, CARD_PILL_TONE[tone], className)}>{children}</span>;
}

function Target({ target, className, style, children, testId, title, pressed, part }: { target: CardTarget; className?: string; style?: CSSProperties; children: ReactNode; testId?: string; title?: string; pressed?: boolean; part?: string }) {
  const common = { className, style, "aria-label": target.ariaLabel, "data-testid": testId, "data-card-part": part, title };
  if (target.to) return <Link to={target.to} onClick={target.onClick} {...common}>{children}</Link>;
  if (target.href) return <a href={target.href} target="_blank" rel={target.rel ?? "noopener noreferrer"} onClick={target.onClick} {...common}>{children}</a>;
  return <button type="button" onClick={target.onClick} aria-pressed={pressed} disabled={target.disabled} {...common}>{children}</button>;
}

/** The primary action: a link in the app, a new-tab link to another site, or a button. */
export function CardActionButton({ action, className }: { action: CardAction; className?: string }) {
  return (
    <Target target={action} testId={action.testId} part="primary" className={cn(CARD_BTN, CARD_BTN_PRIMARY, className)} style={CARD_BTN_PRIMARY_STYLE}>
      {action.label}
      {action.href ? <ExternalLink className="h-3.5 w-3.5" aria-hidden /> : <ArrowRight className="h-3.5 w-3.5" aria-hidden />}
    </Target>
  );
}

/** An icon-only control: 44px, named for assistive technology, pressed when `pressed`. */
export function CardIconButton({ action, className, part = "icon-action" }: { action: CardIconAction; className?: string; part?: string }) {
  return (
    <Target
      target={{ ...action, ariaLabel: action.ariaLabel ?? action.label }}
      testId={action.testId}
      title={action.label}
      pressed={action.pressed}
      part={part}
      className={cn(CARD_ICON_BTN, action.pressed && CARD_ICON_BTN_ON, className)}
    >
      {action.icon}
      {action.srText ? <span className="sr-only">{action.srText}</span> : null}
    </Target>
  );
}

/** A secondary button for a card's back, where there is room for a word. */
export function CardTextButton({ className, ...props }: React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button type="button" className={cn(CARD_BTN, className)} {...props} />;
}

/**
 * The one card of Kretopia. A fixed 16:9 cover with a couple of overlays, a title (two lines), one line of meta, a description (two lines),
 * up to three tags, and a footer with one primary action and at most one secondary icon action. Nothing a surface passes can make it grow:
 * the budget is applied here, not asked of the caller. The tilt, the foil, the radius, the elevation and the flip come with it.
 *
 * Long text and extra fields normally belong on the back (`back`) or detail view; the complete Match portrait is the deliberate single-front exception.
 */
export function CardShell({ landscape = false, portrait = false, onFlipChange, testId, flat = false, title, open, stretch = false, cover, coverStart, coverControls, meta, description, tags, details, trust, primary, action, secondary, back, className }: CardShellProps) {
  const backId = useId();
  const [flipped, setFlipped] = useState(false);
  const [backBuilt, setBackBuilt] = useState(false);
  const front = useRef<HTMLDivElement>(null);
  const backFace = useRef<HTMLDivElement>(null);
  const flipButton = useRef<HTMLButtonElement>(null);
  const flipBackButton = useRef<HTMLButtonElement>(null);
  const backScroll = useRef<HTMLDivElement>(null);
  const [backOverflows, setBackOverflows] = useState(false);
  const moved = useRef(false);
  // True only while the card is turning. Both faces are drawn during the turn (each hides its own back); once it has ended, the face
  // that is turned away is taken out of rendering altogether, so it can never be seen mirrored through the face in front.
  const [turning, setTurning] = useState(false);
  const turnTimer = useRef<ReturnType<typeof setTimeout>>();
  useEffect(() => () => clearTimeout(turnTimer.current), []);

  // A scrolling region is a tab stop only while it really has more to show, so a keyboard can reach the rest of a long back and a short
  // one adds nothing to the tab order.
  useEffect(() => {
    const el = backScroll.current;
    if (!el || !flipped) return;
    const measure = () => setBackOverflows(el.scrollHeight > el.clientHeight + 1);
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [flipped, backBuilt]);

  const flipTo = (on: boolean) => {
    moved.current = true;
    if (on) {
      setBackBuilt(true);
      back?.onOpen?.();
    }
    setFlipped(on);
    onFlipChange?.(on);
    // The turn ends on the transition's own event; the timer covers the cases with no transition (reduced motion, a hidden tab).
    const still = typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    clearTimeout(turnTimer.current);
    setTurning(!still);
    if (!still) turnTimer.current = setTimeout(() => setTurning(false), CARD_FLIP_MS + 120);
  };

  // The face that is turned away is inert (no focus, no clicks), and focus follows the flip.
  useEffect(() => {
    front.current?.toggleAttribute("inert", flipped);
    backFace.current?.toggleAttribute("inert", !flipped);
    if (moved.current) (flipped ? flipBackButton : flipButton).current?.focus({ preventScroll: true });
  }, [flipped, backBuilt]);

  const titleClass = cn("block", CARD_TITLE, clampClass(CARD_BUDGET.titleLines), stretch && CARD_STRETCH);
  const heading = open && (open.to || open.href || open.onClick)
    ? <Target target={open} part="title" className={cn(titleClass, open.onClick && !open.to && !open.href && "w-full")}><span>{title}</span></Target>
    : <span data-card-part="title" className={titleClass}>{title}</span>;

  const availableTags = (tags ?? []).filter(Boolean);
  const shownTags = portrait ? availableTags : availableTags.slice(0, CARD_BUDGET.tags);
  const trigger = back ? (
    <button
      ref={flipButton}
      type="button"
      className={cn(portrait ? CARD_BTN : CARD_ICON_BTN, CARD_ABOVE)}
      data-card-part="secondary"
      aria-controls={backId}
      aria-expanded={flipped}
      aria-label={portrait ? "View full Passport" : "Quick look"}
      title={portrait ? "View full Passport" : "Quick look"}
      onClick={() => flipTo(true)}
      data-testid="quick-look"
    >
      {portrait ? <><BookOpen className="h-4 w-4" aria-hidden />Full Passport</> : <Eye className="h-[15px] w-[15px]" aria-hidden />}
    </button>
  ) : secondary ? (
    <CardIconButton action={secondary} className={CARD_ABOVE} part="secondary" />
  ) : null;

  const card = (
      <article
        data-testid={testId}
        data-flipped={flipped ? "true" : "false"}
        className={cn(CARD_FLIP_OUTER, flat && className)}
        onKeyDown={(event) => {
          if (event.key === "Escape" && flipped) {
            event.stopPropagation();
            flipTo(false);
          }
        }}
      >
        <div
          className={CARD_FLIP_INNER}
          style={{ transform: flipped ? CARD_BACK_TRANSFORM : CARD_FRONT_TRANSFORM }}
          onTransitionEnd={(event) => {
            if (event.target !== event.currentTarget || event.propertyName !== "transform") return;
            clearTimeout(turnTimer.current);
            setTurning(false);
          }}
        >
          {/* FRONT */}
          <div
            ref={front}
            data-card-face="front"
            className={cn(CARD_FACE, landscape && "lg:grid lg:grid-cols-2")}
            style={{ ...CARD_FACE_STYLE, transform: CARD_FRONT_TRANSFORM, visibility: flipped && !turning ? "hidden" : undefined }}
            aria-hidden={flipped || undefined}
          >
            <div className={cn(CARD_COVER, portrait && CARD_PORTRAIT_COVER, landscape && "lg:aspect-auto lg:min-h-[350px]")} data-card-part="cover">
              {cover}
              <div className={CARD_COVER_SCRIM} />
              <div className={CARD_COVER_OVERLAY}>
                <div className="flex min-w-0 flex-wrap items-center gap-1.5">{coverStart}</div>
                <div className={cn("flex shrink-0 items-start gap-1.5", CARD_ABOVE)}>{coverControls}</div>
              </div>
            </div>
            <div className={CARD_BODY} tabIndex={portrait ? 0 : undefined} role={portrait ? "region" : undefined} aria-label={portrait ? `${title}: Passport details` : undefined}>
              <div>
                {heading}
                {meta ? <p data-card-part="meta" className={cn("mt-1.5", CARD_META)}>{meta}</p> : null}
              </div>
              {description ? <div data-card-part="description" className={cn(CARD_DESCRIPTION, !portrait && clampClass(CARD_BUDGET.descriptionLines))}>{description}</div> : null}
              {shownTags.length > 0 ? <div data-card-part="tags" className={CARD_TAGS}>{shownTags}</div> : null}
              {trust ? <div data-card-part="trust" className={cn(CARD_TRUST, !portrait && clampClass(CARD_BUDGET.trustLines))}>{trust}</div> : null}
              {details}
              {trigger || primary || action ? (
                <footer data-card-part="footer" className={CARD_FOOTER}>
                  <div className="flex items-center gap-1.5">{trigger}</div>
                  {primary ? <CardActionButton action={primary} className={CARD_ABOVE} /> : action ? <div data-card-part="primary" className={CARD_ABOVE}>{action}</div> : null}
                </footer>
              ) : null}
            </div>
          </div>

          {/* BACK: built the first time the card is flipped */}
          {back && backBuilt ? (
            <div
              ref={backFace}
              id={backId}
              data-card-face="back"
              className={cn(CARD_FACE, CARD_FACE_BACK)}
              style={{ ...CARD_FACE_STYLE, transform: CARD_BACK_TRANSFORM, visibility: !flipped && !turning ? "hidden" : undefined }}
              aria-hidden={!flipped}
              aria-label={`${title}: ${back.label}`}
              role="group"
            >
              <div className={CARD_BODY_BACK}>
                <p className={CARD_BACK_LABEL}>{back.eyebrow}</p>
                <div>
                  <h4 className={cn(CARD_TITLE, "block", clampClass(CARD_BUDGET.titleLines))}>{title}</h4>
                  {meta ? <p className={cn("mt-1.5", CARD_META)}>{meta}</p> : null}
                </div>
                <div
                  ref={backScroll}
                  data-card-part="back-scroll"
                  className={CARD_BACK_SCROLL}
                  {...(backOverflows ? { tabIndex: 0, role: "region", "aria-label": `${title}: ${back.label}, more below` } : {})}
                >
                  {back.children}
                </div>
                <footer className={CARD_FOOTER}>
                  <button ref={flipBackButton} type="button" className={CARD_TEXT_ACTION} onClick={() => flipTo(false)} data-testid="flip-back" aria-label={portrait ? "Back to Passport photos" : "Flip back"}>
                    {portrait ? <RotateCcw className="h-3.5 w-3.5" aria-hidden /> : <Eye className="h-3.5 w-3.5" aria-hidden />}{portrait ? "Passport photos" : "Flip back"}
                  </button>
                  <div className="flex flex-wrap items-center justify-end gap-2">{back.actions}</div>
                </footer>
              </div>
            </div>
          ) : null}
        </div>
      </article>
  );
  return flat ? card : <HoloCard className={cn("h-full", className)} glow={false}>{card}</HoloCard>;
}
