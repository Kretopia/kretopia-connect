import { useId, useState, type CSSProperties, type ReactNode } from "react";
import { Mic, Sparkles } from "lucide-react";
import { Link } from "react-router-dom";
import { BrandLogo } from "@/components/BrandLogo";
import { TodayCard } from "@/components/today/TodayCard";
import { GlassCta, OutlineCta } from "@/components/public/PublicCta";
import { ROUTES } from "@/lib/routes";
import "./KretoMoveStack.css";

/**
 * The app's own Today card (TodayCard) for "Your next move" and "Moving forward", and a picture of Kreto's chat window, filled with
 * invented sample data. Nothing is read from the app. They sit one on the other: the one in front wears the turning edge, the other
 * two show a corner each. Pointing at the stack fans them out; pressing one behind, or its name underneath, brings it to the front.
 * Reduced motion: no fan, the swap is immediate.
 */

const STATS = [
  { value: 3, label: "active projects" },
  { value: 2, label: "due in the next 7 days" },
  { value: 1, label: "completed this week" },
  { value: 2, label: "unread messages" },
];

const ASKS = ["Where does my main project stand?", "What’s overdue?", "Draft tomorrow’s first task for me"];

const NextMove = () => (
  <TodayCard
    label="Your next move, sample"
    eyebrow="Today"
    title="Your next move"
    scene="assistant"
    sceneLabel="Next move"
    className="h-full"
    actions={
      <>
        <GlassCta to="/creative-passport">Complete my Passport</GlassCta>
        <OutlineCta to="/meet-kreto" icon={null}>Ask Kreto</OutlineCta>
      </>
    }
  >
    <p className="flex gap-2 text-[15px] leading-relaxed text-muted-foreground">
      <Sparkles aria-hidden className="mt-1 h-5 w-5 shrink-0" />
      <span>One of your credits is waiting for a co-sign. A short message could move it forward.</span>
    </p>
    <ul className="mt-3 space-y-1.5 text-xs leading-relaxed text-muted-foreground">
      {["Sample music video, as Director", "Kreto drafts the message. You review it and decide whether to send it."].map((fact) => (
        <li key={fact} className="flex gap-2">
          <span aria-hidden className="mt-[7px] h-1 w-1 shrink-0 rounded-full bg-muted-foreground/60" />
          <span className="min-w-0">{fact}</span>
        </li>
      ))}
    </ul>
  </TodayCard>
);

const Activity = () => (
  <TodayCard
    label="Moving forward, sample"
    eyebrow="Your activity"
    title="Moving forward"
    scene="match"
    sceneLabel="Activity"
    className="h-full"
    actions={
      <>
        <GlassCta to={ROUTES.studio}>Open Studio</GlassCta>
        <OutlineCta to="/meet-kreto" icon={null}>Ask Kreto</OutlineCta>
      </>
    }
  >
    <p className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
      <span className="text-[10px] font-bold uppercase tracking-[0.15em] text-muted-foreground">This week</span>
      <span className="text-[11px] text-muted-foreground">Updated just now</span>
    </p>
    <dl className="mt-3 grid grid-cols-2 gap-2 text-xs text-muted-foreground">
      {STATS.map((s) => (
        <div key={s.label} className="rounded-xl border border-border px-3 py-2">
          <dt className="sr-only">{s.label}</dt>
          <dd aria-hidden className="m-0 block text-xl font-extrabold tabular-nums text-foreground sm:text-2xl">{s.value}</dd>
          <span aria-hidden>{s.label}</span>
          <span className="sr-only">{s.value}</span>
        </div>
      ))}
    </dl>
    <p className="mt-3 text-xs leading-relaxed text-muted-foreground"><span className="font-bold text-foreground">2</span> credits awaiting co-sign</p>
  </TodayCard>
);

/**
 * Kreto's chat window, as it opens in the app. A picture of it: the suggestions and the box are not controls here.
 * The window itself is part of the app's floating assistant (ThriveAgentFab) and cannot be drawn alone, so this is its one public drawing.
 */
export const KretoChatWindow = ({ label, children, className }: { label: string; children: ReactNode; className?: string }) => (
  <section aria-label={label} className={`k-today-face relative flex h-full min-h-[26rem] min-w-0 flex-col overflow-hidden rounded-2xl border-[1.5px] border-border bg-card text-left${className ? ` ${className}` : ""}`}>
    <header className="kt-ck-head">
      <span aria-hidden className="kt-ck-avatar"><BrandLogo iconOnly size="sm" className="[&_img]:h-5 [&_img]:w-5" /></span>
      <div className="min-w-0">
        <p className="kt-ck-name k-gradient-text">Kreto.</p>
        <p className="kt-ck-role">Your Executive Producer</p>
      </div>
    </header>
    <div className="kt-ck-body">{children}</div>
    <div aria-hidden className="kt-ck-box">
      <span>Ask Kreto anything…</span>
      <span className="kt-ck-talk"><Mic />Talk</span>
    </div>
  </section>
);

const Chat = () => (
  <KretoChatWindow label="Kreto chat, sample">
    <h2 className="kt-ck-q">What should we work on?</h2>
    <p className="kt-ck-lead">Kreto knows your Passport, projects, money and events, and follows you across Kretopia. Anything that goes out waits for your approval.</p>
    <ul className="kt-ck-asks" aria-label="Examples of what to ask">
      {ASKS.map((ask) => <li key={ask}>{ask}</li>)}
    </ul>
    <Link to="/meet-kreto" className="kt-ck-more">See everything Kreto can do</Link>
  </KretoChatWindow>
);

const CARDS = [
  { id: "next", name: "Your next move", node: <NextMove /> },
  { id: "activity", name: "Moving forward", node: <Activity /> },
  { id: "chat", name: "Ask Kreto", node: <Chat /> },
] as const;

/** Where a card stands, counted from the one in front: 0 in front, 1 to its right, 2 to its left. They turn round as one. */
const SIDE = [0, 1, -1] as const;

export function KretoMoveStack() {
  const [front, setFront] = useState(0);
  const groupId = useId();

  return (
    <div className="kt-ms" role="group" aria-label="Three sample Kreto cards">
      <div className="kt-ms-stage">
        {CARDS.map((card, i) => {
          const isFront = i === front;
          const side = SIDE[(i - front + CARDS.length) % CARDS.length];
          return (
            <div key={card.id} className="kt-ms-slot" data-position={isFront ? "front" : "back"} style={{ "--s": side } as CSSProperties} id={`${groupId}-${card.id}`}>
              {/* The card behind cannot be reached by keyboard or screen reader: its name underneath is the way to it. */}
              <div className="kt-ms-card" {...(isFront ? {} : { inert: "", "aria-hidden": true })}>{card.node}</div>
              {!isFront && <button type="button" className="kt-ms-pick" tabIndex={-1} aria-hidden onClick={() => setFront(i)} />}
            </div>
          );
        })}
      </div>
      <div className="kt-ms-tabs" role="group" aria-label="Show a card">
        {CARDS.map((card, i) => (
          <button key={card.id} type="button" className="kt-ms-tab" aria-pressed={i === front} aria-controls={`${groupId}-${card.id}`} onClick={() => setFront(i)}>
            {card.name}
          </button>
        ))}
      </div>
      <p className="kt-ms-sample">Sample data. In Kretopia these cards show your own work and are only ever Kreto's suggestions: nothing happens until you decide.</p>
    </div>
  );
}

export default KretoMoveStack;
