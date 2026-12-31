import { useEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode } from "react";
import { KretopiaIcon } from "@/components/pricing/KretopiaIcon";
import { GlassCtaButton, OutlineCtaButton } from "@/components/public/PublicCta";
import { cn } from "@/lib/utils";
import type { FlowAccess, FlowLayout, FlowStep } from "./types";
import "@/components/landing/kretopia/landing-sections.css"; /* the .kt spacing scale and type scale the flow reads */
import "./flow.css";

const pad = (n: number) => String(n + 1).padStart(2, "0");
const ACCESS: Record<FlowAccess, { icon: "globe" | "lock"; label: string }> = {
  public: { icon: "globe", label: "Public" },
  account: { icon: "lock", label: "Account" },
};

interface LayoutProps {
  steps: FlowStep[];
  selected: number;
  select: (i: number) => void;
  hub: number;
  numbered: boolean;
  actionLabel: string;
  outcomeLabel: string;
}

const Chip = ({ access }: { access: FlowAccess }) => (
  <span className="kf-chip">
    <KretopiaIcon name={ACCESS[access].icon} size={12} />
    {ACCESS[access].label}
  </span>
);

interface NodeProps {
  step: FlowStep;
  index: number;
  selected: boolean;
  select: (i: number) => void;
  tall?: boolean;
  hideNumber?: boolean;
  /** True when the steps have an order; false when they are a set of equals. */
  ordered?: boolean;
  className?: string;
  children?: ReactNode;
}

/** One step. A button, so it is reachable and selectable by keyboard; only the selected one is in the tab order. */
const Node = ({ step, index, selected, select, tall, hideNumber, ordered = true, className, children }: NodeProps) => (
  <OutlineCtaButton
    data-step={index}
    className={cn("kf-n justify-start", selected && "is-on", tall && "tall", className)}
    aria-current={ordered && selected ? "step" : undefined}
    aria-pressed={ordered ? undefined : selected}
    tabIndex={selected ? 0 : -1}
    onClick={() => select(index)}
  >
    <span className="kf-ico">
      <KretopiaIcon name={step.icon} size={16} />
    </span>
    <span className="kf-txt">
      <b>{step.title}</b>
      <small>{step.summary}</small>
      {children}
    </span>
    {!hideNumber && (
      <span className="kf-num" aria-hidden="true">
        {pad(index)}
      </span>
    )}
  </OutlineCtaButton>
);

const nodeOf = (p: LayoutProps, i: number, extra: Partial<NodeProps> = {}) => (
  <Node
    key={p.steps[i].id}
    step={p.steps[i]}
    index={i}
    selected={p.selected === i}
    select={p.select}
    {...extra}
    hideNumber={extra.hideNumber || !p.numbered}
    ordered={p.numbered}
  />
);

const Alternating = (p: LayoutProps) => (
  <ol className="kf-alt">
    {p.steps.map((s, i) => (
      <li key={s.id} className="kf-row" style={{ "--i": i } as CSSProperties}>
        <div className="l">{i % 2 === 0 && nodeOf(p, i)}</div>
        <div className="c" aria-hidden="true">
          <span className={cn("kf-dot", p.selected === i && "is-on", !p.numbered && "plain")}>{p.numbered ? pad(i) : ""}</span>
        </div>
        <div className="r">{i % 2 === 1 && nodeOf(p, i)}</div>
      </li>
    ))}
  </ol>
);

const Horizontal = (p: LayoutProps) => (
  <ol className="kf-hz" style={{ "--cols": p.steps.length } as CSSProperties}>
    {p.steps.map((s, i) => (
      <li key={s.id}>
        <div className="rail" aria-hidden="true">
          <span className={cn("kf-dot", p.selected === i && "is-on", !p.numbered && "plain")}>{p.numbered ? pad(i) : ""}</span>
          <span className={cn("kf-ln h", i === p.steps.length - 1 && "off")} style={{ "--i": i } as CSSProperties} />
        </div>
        {nodeOf(p, i, { tall: true, hideNumber: true })}
      </li>
    ))}
  </ol>
);

const Vertical = (p: LayoutProps) => (
  <ol className="kf-v">
    {p.steps.map((s, i) => (
      <li key={s.id}>
        {nodeOf(p, i)}
        {i < p.steps.length - 1 && <span className="kf-ln" aria-hidden="true" style={{ "--i": i } as CSSProperties} />}
      </li>
    ))}
  </ol>
);

/** Cells around the hub, clockwise from the top left. */
const LOOP_CELLS: [number, number][] = [
  [1, 1],
  [1, 3],
  [3, 3],
  [3, 2],
  [3, 1],
];
const Loop = (p: LayoutProps) => {
  const others = p.steps.map((_, i) => i).filter((i) => i !== p.hub);
  return (
    <div className="kf-loop">
      <svg className="w" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
        <path d="M 20 22 C 35 40, 40 42, 50 46" vectorEffect="non-scaling-stroke" />
        <path d="M 80 22 C 65 40, 60 42, 50 46" vectorEffect="non-scaling-stroke" />
        <path d="M 50 54 L 50 80" vectorEffect="non-scaling-stroke" />
        <path d="M 20 80 C 35 62, 40 58, 50 54" vectorEffect="non-scaling-stroke" />
        <path d="M 80 80 C 65 62, 60 58, 50 54" vectorEffect="non-scaling-stroke" />
      </svg>
      <ul className="kf-loop-list">
        {/* The hub comes first in reading order and sits in the middle on screen. */}
        <li className="hub">{nodeOf(p, p.hub, { hideNumber: true })}</li>
        {others.map((i, k) => (
          <li key={p.steps[i].id} style={{ gridRow: LOOP_CELLS[k][0], gridColumn: LOOP_CELLS[k][1] }}>
            {nodeOf(p, i, { hideNumber: true })}
          </li>
        ))}
      </ul>
    </div>
  );
};

const Matrix = (p: LayoutProps) => (
  <ol className="kf-mx">
    {p.steps.map((s, i) => (
      <li key={s.id} className={cn(i === p.steps.length - 1 && (p.steps.length - 1) % 3 === 1 && "span2")}>
        {nodeOf(p, i)}
      </li>
    ))}
  </ol>
);

const Columns = (p: LayoutProps) => (
  <ol className="kf-cols" style={{ "--cols": p.steps.length } as CSSProperties}>
    {p.steps.map((s, i) => (
      <li key={s.id}>
        {nodeOf(p, i, { tall: true, hideNumber: true, children: s.action ? <span className="kf-desc">{s.action}</span> : undefined })}
      </li>
    ))}
  </ol>
);

const Table = (p: LayoutProps) => (
  <ol className="kf-tbl">
    <li className="h" aria-hidden="true">
      <span>{p.numbered ? "Step" : "Item"}</span>
      <span>{p.actionLabel}</span>
      <span>{p.outcomeLabel}</span>
    </li>
    {p.steps.map((s, i) => (
      <li key={s.id}>
        <OutlineCtaButton
          data-step={i}
          className={cn("kf-n kf-tr", p.selected === i && "is-on")}
          aria-current={p.numbered && p.selected === i ? "step" : undefined}
          aria-pressed={p.numbered ? undefined : p.selected === i}
          tabIndex={p.selected === i ? 0 : -1}
          onClick={() => p.select(i)}
        >
          <span className="kf-cell">
            <span className="kf-ico">
              <KretopiaIcon name={s.icon} size={16} />
            </span>
            <span className="kf-txt">
              <b>{s.title}</b>
              <small>{s.summary}</small>
            </span>
          </span>
          <span className="kf-cell kf-dim">{s.action}</span>
          <span className="kf-cell kf-dim">{s.outcome}</span>
        </OutlineCtaButton>
      </li>
    ))}
  </ol>
);

const Compact = (p: LayoutProps) => (
  <ol className="kf-slim">
    {p.steps.map((s, i) => (
      <li key={s.id}>
        <Node step={s} index={i} selected={p.selected === i} select={p.select} hideNumber ordered={p.numbered} />
        {s.access && <Chip access={s.access} />}
      </li>
    ))}
  </ol>
);

const LAYOUTS: Record<FlowLayout, (p: LayoutProps) => ReactNode> = {
  alternating: Alternating,
  horizontal: Horizontal,
  vertical: Vertical,
  loop: Loop,
  matrix: Matrix,
  columns: Columns,
  table: Table,
  compact: Compact,
};

export interface FlowProps {
  /** Names the diagram for assistive technology. */
  label: string;
  /** Shown in the bar of the panel. */
  title: string;
  steps: FlowStep[];
  layout?: FlowLayout;
  /** The central step of a "loop". */
  hub?: number;
  /** Right of the title: a "Sample data" label, a step count. */
  note?: ReactNode;
  /** Heading of the left-hand detail text. */
  actionLabel?: string;
  /** Heading of the right-hand detail text. */
  outcomeLabel?: string;
  /** Numbers, "01 / 06" and the arrow dots. Turn off when the items are a set, not a sequence. */
  numbered?: boolean;
  /** Previous and Next buttons. Turn off when the items are a set; the arrow keys still move. */
  pager?: boolean;
  /** What the items are called in the count ("steps", "features"…). */
  unit?: string;
  initial?: number;
  /** A Play button that walks the steps every 4.5 seconds, only when the visitor presses it. Needs numbered steps. */
  playback?: boolean;
  className?: string;
}

/**
 * A flow of steps the visitor can walk: pick a step (or use the arrow keys, Home and End), read what the visitor does and what the page does,
 * then go to the next. Data in, nothing live out: no step opens an account, sends a form or calls the app.
 */
export const Flow = ({ label, title, steps, layout = "alternating", hub = 0, note, actionLabel = "What the visitor does", outcomeLabel = "What the page does", numbered = true, pager = true, unit, initial = 0, playback = false, className }: FlowProps) => {
  const [selected, setSelected] = useState(Math.min(Math.max(initial, 0), steps.length - 1));
  // A loop holds a hub and five spaces; more than that reads better as a matrix than with steps dropped.
  const used: FlowLayout = layout === "loop" && steps.length > 6 ? "matrix" : layout;
  const Layout = LAYOUTS[used];
  const step = steps[selected];
  const stage = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const prevButton = useRef<HTMLButtonElement>(null);
  const nextButton = useRef<HTMLButtonElement>(null);
  const last = steps.length - 1;
  const canPlay = playback && numbered && last > 0;
  const [playing, setPlaying] = useState(false);
  const [onScreen, setOnScreen] = useState(true);
  const [tabVisible, setTabVisible] = useState(true);

  // Playback starts only on request. It waits while the panel is off screen or the tab is hidden, and stops if the motion preference changes.
  useEffect(() => {
    if (!canPlay) return;
    const watch = typeof IntersectionObserver === "undefined" || !panel.current ? null : new IntersectionObserver(([entry]) => setOnScreen(entry.isIntersecting), { threshold: 0.25 });
    if (watch && panel.current) watch.observe(panel.current);
    const onVisibility = () => setTabVisible(!document.hidden);
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    const stop = () => setPlaying(false);
    document.addEventListener("visibilitychange", onVisibility);
    motion.addEventListener("change", stop);
    return () => {
      watch?.disconnect();
      document.removeEventListener("visibilitychange", onVisibility);
      motion.removeEventListener("change", stop);
    };
  }, [canPlay]);

  useEffect(() => {
    if (!playing || !onScreen || !tabVisible) return;
    const timer = window.setTimeout(() => {
      if (selected >= last) setPlaying(false);
      else setSelected(selected + 1);
    }, 4500);
    return () => window.clearTimeout(timer);
  }, [playing, onScreen, tabVisible, selected, last]);

  const togglePlay = () => {
    if (playing) return setPlaying(false);
    if (selected >= last) setSelected(0);
    setPlaying(true);
  };

  /** Previous and Next keep focus on the pager: at an end, it moves to the button that is still enabled. */
  const go = (to: number) => {
    setSelected(to);
    setPlaying(false);
    requestAnimationFrame(() => (to === 0 ? nextButton : to === last ? prevButton : null)?.current?.focus());
  };

  const select = (i: number, focus = false) => {
    setSelected(i);
    if (focus) requestAnimationFrame(() => stage.current?.querySelector<HTMLElement>(`[data-step="${i}"]`)?.focus());
  };
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === "Escape" && playing) setPlaying(false);
    if (!(e.target as HTMLElement).closest("[data-step]")) return;
    const next = { ArrowRight: selected + 1, ArrowDown: selected + 1, ArrowLeft: selected - 1, ArrowUp: selected - 1, Home: 0, End: last }[e.key];
    if (next === undefined) return;
    e.preventDefault();
    select(Math.min(Math.max(next, 0), last), true);
  };

  return (
    <div ref={panel} className={cn("kf-panel", className)}>
      <div className="kf-bar">
        <strong>{title}</strong>
        <span className="kf-note">
          {numbered ? (
            <span className="kf-position">
              Step {selected + 1} of {steps.length}
            </span>
          ) : (
            unit !== undefined && (
              <span>
                {steps.length} {unit}
              </span>
            )
          )}
          {note}
          {canPlay && (
            <OutlineCtaButton size="md" icon={null} className="!w-11 !min-w-0 !px-0" aria-label={playing ? "Pause flow" : "Play flow"} title={playing ? "Pause flow" : "Play flow"} onClick={togglePlay}>
              {playing ? (
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" aria-hidden="true"><path d="M9 6v12M15 6v12" /></svg>
              ) : (
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinejoin="round" aria-hidden="true"><path d="M8 5.5v13l10-6.5z" /></svg>
              )}
            </OutlineCtaButton>
          )}
        </span>
      </div>
      <div ref={stage} className="kf-stage" role="group" aria-label={label} onKeyDown={onKeyDown}>
        <Layout steps={steps} selected={selected} select={select} hub={hub} numbered={numbered} actionLabel={actionLabel} outcomeLabel={outcomeLabel} />
      </div>
      <div className="kf-ins" aria-live="polite">
        <div>
          {numbered && (
            <p className="kf-eb">
              {pad(selected)} / {pad(steps.length - 1)}
            </p>
          )}
          <h3>{step.title}</h3>
        </div>
        <div className="g">
          {step.action && (
            <div>
              <h4>{actionLabel}</h4>
              <p>{step.action}</p>
            </div>
          )}
          {step.outcome && (
            <div>
              <h4>{outcomeLabel}</h4>
              <p>{step.outcome}</p>
            </div>
          )}
        </div>
        <div className="a">
          {step.access && <Chip access={step.access} />}
          {pager && (
            <>
          <OutlineCtaButton ref={prevButton} disabled={selected === 0} onClick={() => go(selected - 1)}>
            <KretopiaIcon name="arrow-left" size={16} />
            Previous
          </OutlineCtaButton>
          <GlassCtaButton ref={nextButton} disabled={selected === last} onClick={() => go(selected + 1)}>
            Next step
          </GlassCtaButton>
            </>
          )}
        </div>
      </div>
    </div>
  );
};

/** The same component under a name for items that are a set, not a sequence: use `numbered={false} pager={false}`. */
export const Showcase = (props: FlowProps) => <Flow numbered={false} pager={false} unit="items" {...props} />;

export default Flow;
