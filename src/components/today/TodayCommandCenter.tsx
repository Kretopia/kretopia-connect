import { ROUTES } from "@/lib/routes";
import { completePassportPath } from "@/lib/passportCompletePath";
import { useState, type ReactNode } from "react";
import { AlarmClock, ArrowRight, Check, Clock, Sparkles } from "lucide-react";
import { Link, useNavigate } from "react-router-dom";
import { AnimatePresence, motion } from "framer-motion";

import { FeaturePageHeader } from "@/components/features/FeaturePageHeader";
import { KretopiaSpinner } from "@/components/brand/KretopiaLoader";
import { PersonAvatar } from "@/components/media/PersonAvatar";
import { GlassCta, GlassCtaButton, OutlineCta, OutlineCtaButton } from "@/components/ui/glass-cta";
import { useReducedMotion } from "@/hooks/useReducedMotion";
import { useToast } from "@/hooks/use-toast";

import type { TutorialStep } from "@/components/landing/kretopia/FeatureTutorial";
import type { ProfileRow, TodaySignals } from "./today.types";
import { TodayCard } from "./TodayCard";
import { TodayDeck } from "./TodayDeck";
import { activityFreshness, approvalFacts, gigFacts, passportFacts, taskFacts } from "./today.facts";
import {
  acceptProposal,
  completeTask,
  dismissProposal,
  fillKretoPrompt,
  openKretoChat,
  snoozeTaskToTomorrow,
} from "./today.actions";

const TODAY_TUTORIAL: TutorialStep[] = [
  {
    icon: Sparkles,
    title: "Tell Kreto what's next",
    body: "Type or speak what you're working on. Kreto helps you decide what to do next.",
  },
  {
    icon: ArrowRight,
    title: "Your Passport and next move",
    body: "Your Passport, today's next move and your activity each have a clear place.",
  },
  {
    icon: Check,
    title: "Keep moving",
    body: "Complete, review or snooze the one thing that matters most right now.",
  },
];

interface TodayCommandCenterProps {
  firstName?: string;
  profile?: ProfileRow | null;
  creditCount?: number;
  signals: TodaySignals;
  onSignalsChanged: () => void;
}

interface PassportKretoCardProps {
  profile: ProfileRow;
  creditCount: number;
  completion: number;
  missingFields: string[];
  waitingForCoSign: number;
  firstName?: string;
  onKreto: () => void;
}

interface TodayPriorityCardProps {
  signals: TodaySignals;
  reducedMotion: boolean;
  onSignalsChanged: () => void;
}

/** In-place actions swap the trailing ↗ (which means "goes somewhere") for the
 *  Kretopia spinner while they run, so a second click can't double-fire. */
const busyIcon = (busy: boolean) => (busy ? <KretopiaSpinner className="h-4 w-4" /> : undefined);

/** A. The state line: a truthful status and, only where it means something, how fresh it is. */
function StateRow({ status, freshness, accent = false }: { status: string; freshness?: string | null; accent?: boolean }) {
  return (
    <p className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
      <span className={`text-[10px] font-bold uppercase tracking-[0.15em] ${accent ? "text-primary" : "text-muted-foreground"}`}>{status}</span>
      {freshness && <span className="text-[11px] text-muted-foreground">{freshness}</span>}
    </p>
  );
}

/** C. At most three compact facts, each a real field; never a table. */
function FactList({ facts }: { facts: string[] }) {
  if (facts.length === 0) return null;
  return (
    <ul className="mt-3 space-y-1 sm:mt-4 sm:space-y-1.5 text-xs leading-relaxed text-muted-foreground">
      {facts.slice(0, 3).map((fact) => (
        <li key={fact} className="flex gap-2">
          <span aria-hidden className="mt-[7px] h-1 w-1 shrink-0 rounded-full bg-muted-foreground/60" />
          <span className="min-w-0">{fact}</span>
        </li>
      ))}
    </ul>
  );
}

/**
 * TodayCommandCenter
 *
 * Three equally sized Holo Cards (Passport with Kreto, one next action, and
 * supporting activity drawn from the same live signals), all built on the one
 * TodayCard shell and all ending in the same Landing CTA pair.
 */
export function TodayCommandCenter({
  firstName,
  profile,
  creditCount = 0,
  signals,
  onSignalsChanged,
}: TodayCommandCenterProps) {
  const reducedMotion = useReducedMotion();
  // Session-only dismissal: no database column for this prompt.
  const [bannerPromptDismissed, setBannerPromptDismissed] = useState(() => {
    try {
      return sessionStorage.getItem("kretopia-banner-prompt") === "1";
    } catch {
      return false;
    }
  });
  const dismissBannerPrompt = () => {
    try {
      sessionStorage.setItem("kretopia-banner-prompt", "1");
    } catch {
      /* private mode: dismiss for this render only */
    }
    setBannerPromptDismissed(true);
  };

  // Shown below the cards, and as wide as they are: TodayDeck places it (see its `lead`).
  const passportBanner =
    profile && !profile.cover_image_url && !bannerPromptDismissed ? (
      <div className="flex flex-col gap-3 rounded-2xl border border-border bg-card p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <p className="text-sm font-semibold text-foreground">Make your Passport yours</p>
          <p className="mt-0.5 text-xs text-muted-foreground">Add a banner to personalise your profile.</p>
        </div>
        <div className="flex shrink-0 items-center gap-3">
          <GlassCta to="/profile" className="h-10">Add banner</GlassCta>
          <button
            type="button"
            onClick={dismissBannerPrompt}
            className="text-xs text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
          >
            Not now
          </button>
        </div>
      </div>
    ) : undefined;

  return (
    // More air between the header and the deck than between ordinary blocks: the deck is the page's one hero.
    <div className="space-y-3">
      {/* The header gives the deck its room back: a tighter gap under it, so the cards sit above the fold. */}
      <div className="-mb-2 sm:-mb-4 [&_.landing-sub]:!mt-2">
      <FeaturePageHeader
        eyebrow="Today"
        oneLine
        title="Today"
        accentTitle="Your move."
        subtitle={firstName ? `${firstName}, here's what moves you forward today.` : priorityLine(signals)}
        tutorial={{
          featureKey: "today",
          label: "How Today works",
          steps: TODAY_TUTORIAL,
        }}
      />
      </div>

      <TodayDeck
        lead={passportBanner}
        cards={[
          {
            id: "passport",
            label: "Passport and Kreto",
            node:
              profile && signals.passport ? (
                <PassportKretoCard
                  profile={profile}
                  creditCount={creditCount}
                  completion={signals.passport.percentage}
                  missingFields={signals.passport.missingFields}
                  waitingForCoSign={signals.stamps?.waitingForCoSign ?? 0}
                  firstName={firstName}
                  onKreto={openKretoChat}
                />
              ) : (
                <TodayCard
                  label="Creative Passport and Kreto"
                  eyebrow="My Creative Passport"
                  title="Make your work visible."
                  scene="passport" sceneLabel="Passport"
                  actions={
                    <>
                      <GlassCta to="/profile" className="w-full">Build my Passport</GlassCta>
                      <OutlineCtaButton onClick={openKretoChat} className="w-full">Ask Kreto</OutlineCtaButton>
                    </>
                  }
                >
                  <p className="text-sm leading-relaxed text-muted-foreground">Your Passport will appear here once your profile is ready.</p>
                </TodayCard>
              ),
          },
          {
            id: "next-move",
            label: "Your next move",
            node: <TodayPriorityCard signals={signals} reducedMotion={reducedMotion} onSignalsChanged={onSignalsChanged} />,
          },
          { id: "activity", label: "Your activity", node: <TodayActivityCard signals={signals} /> },
        ]}
      />
    </div>
  );
}

/**
 * Passport + Kreto
 *
 * The shared card keeps Passport and Kreto together with distinct actions.
 */
function PassportKretoCard({
  profile,
  creditCount,
  completion,
  firstName,
  onKreto,
  missingFields,
  waitingForCoSign,
}: PassportKretoCardProps) {
  const displayName = profile.full_name || profile.username || firstName || "Your Passport";
  const profession = profile.passport_profession || profile.job_title || profile.role || "Creative professional";
  const avatarUrl = profile.avatar_url || "";
  const safeCompletion = Math.max(0, Math.min(100, completion));
  const info = passportFacts({ tier: profile.verification_tier, idVerified: profile.id_verified, location: profile.location, missingFields, waitingForCoSign });
  return (
    <TodayCard
      label="Creative Passport and Kreto"
      eyebrow="My Creative Passport"
      title={displayName}
      highlight={`${safeCompletion}%`}
      scene="passport" sceneLabel="Passport"
      actions={
        <>
          <GlassCta to={completePassportPath(missingFields)} className="w-full">{missingFields.length > 0 ? "Complete Passport" : "Open Passport"}</GlassCta>
          <OutlineCtaButton onClick={onKreto} className="w-full">Ask Kreto</OutlineCtaButton>
        </>
      }
    >
      <StateRow status={info.status} accent={safeCompletion === 100} />
      {/* The completion as a gauge around the member's face: the number is also the card's key figure. */}
      <div className="mt-2 flex min-w-0 items-center gap-3 sm:mt-3 sm:gap-4">
        <div role="progressbar" aria-label="Passport completion" aria-valuenow={safeCompletion} aria-valuemin={0} aria-valuemax={100} className="relative h-16 w-16 shrink-0 sm:h-[4.5rem] sm:w-[4.5rem]">
          <svg viewBox="0 0 72 72" className="absolute inset-0 -rotate-90" aria-hidden>
            <defs><linearGradient id="pg-grad" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="var(--k-g-1)" /><stop offset="0.5" stopColor="var(--k-g-3)" /><stop offset="1" stopColor="var(--k-g-4)" /></linearGradient></defs>
            <circle cx="36" cy="36" r="32" fill="none" stroke="currentColor" strokeOpacity="0.14" strokeWidth="4" />
            <circle cx="36" cy="36" r="32" fill="none" stroke="url(#pg-grad)" strokeWidth="4" strokeLinecap="round" strokeDasharray={201.06} strokeDashoffset={201.06 * (1 - Math.max(0.02, safeCompletion / 100))} style={{ transition: "stroke-dashoffset 900ms cubic-bezier(0.2, 0.65, 0.3, 0.95)" }} />
          </svg>
          <PersonAvatar src={avatarUrl} name={displayName} className="absolute inset-[7px] h-auto w-auto text-base" />
        </div>
        <div className="min-w-0">
          <p className="break-words text-sm text-foreground">{profession}</p>
          <p className="mt-0.5 text-xs text-muted-foreground">{creditCount} credit{creditCount === 1 ? "" : "s"}</p>
          <p className="mt-1 text-xs leading-relaxed text-muted-foreground">{info.reason}</p>
        </div>
      </div>
      <FactList facts={info.facts} />
      <div className="mt-auto min-w-0 pt-4">
        <p className="font-mono text-[10px] font-bold uppercase tracking-[0.16em] text-muted-foreground">Kreto · Creator intelligence</p>
        <p className="mt-2 text-sm leading-relaxed text-muted-foreground">Your Executive Producer is here for your next move.</p>
      </div>
    </TodayCard>
  );
}

function TodayActivityCard({ signals }: { signals: TodaySignals }) {
  const upcomingCount = signals.deadlines.filter((task) => !task.overdue).length;
  const completedThisWeek = signals.momentum?.completedThisWeek ?? 0;
  const activeProjects = signals.momentum?.activeProjects.length ?? 0;
  const nextMilestone = signals.momentum?.nextMilestone;
  const hasActivity = upcomingCount > 0 || completedThisWeek > 0 || activeProjects > 0 || signals.approvalCount > 0 || signals.unreadMessages > 0 || !!nextMilestone || !!signals.stamps?.waitingForCoSign;
  const freshness = activityFreshness(signals.updatedAt);

  return (
    <TodayCard
      label="Your activity"
      eyebrow="Your activity"
      title="Moving forward"
      scene="match" sceneLabel="Activity"
      actions={
        <>
          <GlassCta to={signals.unreadMessages > 0 ? "/messages" : ROUTES.studio} className="w-full">{signals.unreadMessages > 0 ? "Read messages" : "Open Studio"}</GlassCta>
          <OutlineCtaButton onClick={openKretoChat} className="w-full">Ask Kreto</OutlineCtaButton>
        </>
      }
    >
      <StateRow status="This week" freshness={freshness} />
      {hasActivity ? (
        <div className="mt-3 grid grid-cols-2 gap-2 text-xs text-muted-foreground">
          <div className="k-stat-tile rounded-xl border border-border px-3 py-2"><strong className="text-foreground block text-xl font-extrabold tabular-nums sm:text-2xl">{activeProjects}</strong><span>active project{activeProjects === 1 ? "" : "s"}</span></div>
          <div className="k-stat-tile rounded-xl border border-border px-3 py-2"><strong className="text-foreground block text-xl font-extrabold tabular-nums sm:text-2xl">{upcomingCount}</strong><span>due in the next 7 days</span></div>
          <div className="k-stat-tile rounded-xl border border-border px-3 py-2"><strong className="text-foreground block text-xl font-extrabold tabular-nums sm:text-2xl">{completedThisWeek}</strong><span>completed this week</span></div>
          <div className="k-stat-tile rounded-xl border border-border px-3 py-2"><strong className="text-foreground block text-xl font-extrabold tabular-nums sm:text-2xl">{signals.unreadMessages}</strong><span>unread message{signals.unreadMessages === 1 ? "" : "s"}</span></div>
        </div>
      ) : (signals.degraded?.length ?? 0) > 0 ? <p role="status" className="mt-4 text-sm text-muted-foreground">Some of your activity could not load, so this is not zero. Refresh to try again.</p> : <p className="mt-4 text-sm text-muted-foreground">No recent activity yet.</p>}
      {hasActivity && (signals.degraded?.length ?? 0) > 0 && <p role="status" className="mt-2 text-[11px] text-muted-foreground">Some numbers could not load and may be higher.</p>}
      <div className="mt-3 space-y-2 text-xs leading-relaxed text-muted-foreground">
        {signals.approvalCount > 0 && <p><span className="font-bold text-foreground">{signals.approvalCount}</span> Kreto suggestion{signals.approvalCount === 1 ? "" : "s"} to review</p>}
        {(signals.stamps?.waitingForCoSign ?? 0) > 0 && <p><span className="font-bold text-foreground">{signals.stamps?.waitingForCoSign}</span> credit{signals.stamps?.waitingForCoSign === 1 ? "" : "s"} awaiting co-sign</p>}
        {nextMilestone && <p>Next milestone: <span className="font-medium text-foreground">{nextMilestone.title}</span> · {nextMilestone.projectTitle} · {new Date(`${nextMilestone.dueDate}T12:00:00`).toLocaleDateString(undefined, { month: "short", day: "numeric" })}</p>}
      </div>
    </TodayCard>
  );
}

/**
 * Today priority
 *
 * Displays one consequential next move, not a dashboard of competing options.
 * Whatever the move is, the card ends in the same two Landing CTAs as its
 * siblings: the move itself, then one quiet alternative.
 */
function TodayPriorityCard({ signals, reducedMotion, onSignalsChanged }: TodayPriorityCardProps) {
  const navigate = useNavigate();
  const { toast } = useToast();
  const { priority, primaryCta } = signals;
  const [busy, setBusy] = useState<"complete" | "snooze" | "review" | "dismiss" | null>(null);

  const guarded = (key: NonNullable<typeof busy>, fn: () => Promise<void>) => async () => {
    if (busy) return;
    setBusy(key);
    try {
      await fn();
    } finally {
      setBusy(null);
    }
  };

  const runPrimaryCta = () => {
    if ("href" in primaryCta) {
      navigate(primaryCta.href);
      return;
    }

    if (primaryCta.event === "thrive-copilot:open") {
      openKretoChat();
      return;
    }

    fillKretoPrompt(String(primaryCta.detail?.prompt ?? ""));
  };

  const handleComplete = guarded("complete", async () => {
    if (priority.kind !== "task") return;

    try {
      await completeTask(priority.task.id);
      toast({
        title: "Marked complete",
        description: priority.task.title,
      });
      onSignalsChanged();
    } catch {
      toast({
        title: "Couldn't complete that task",
        variant: "destructive",
      });
    }
  });

  const handleSnooze = guarded("snooze", async () => {
    if (priority.kind !== "task") return;

    try {
      await snoozeTaskToTomorrow(priority.task.id);
      toast({ title: "Snoozed to tomorrow" });
      onSignalsChanged();
    } catch {
      toast({
        title: "Couldn't snooze that task",
        variant: "destructive",
      });
    }
  });

  const handleAccept = guarded("review", async () => {
    if (priority.kind !== "approval") return;

    try {
      await acceptProposal(priority.approval.id);

      if (priority.approval.href) {
        navigate(priority.approval.href);
      } else {
        onSignalsChanged();
      }
    } catch {
      toast({
        title: "Couldn't open that suggestion",
        variant: "destructive",
      });
    }
  });

  const handleDismiss = guarded("dismiss", async () => {
    if (priority.kind !== "approval") return;

    try {
      await dismissProposal(priority.approval.id);
      onSignalsChanged();
    } catch {
      toast({
        title: "Couldn't dismiss that",
        variant: "destructive",
      });
    }
  });

  const motionProps = {
    initial: reducedMotion ? (false as const) : { opacity: 0, y: 5 },
    animate: { opacity: 1, y: 0 },
    exit: reducedMotion ? undefined : { opacity: 0, y: -5 },
    className: "flex flex-1 flex-col",
  };

  let body: ReactNode;
  let actions: ReactNode;

  if (priority.kind === "task") {
    const { task } = priority;
    const info = taskFacts(task, signals.deadlines, new Date().toISOString().slice(0, 10));
    body = (
      <motion.div key={`task-${task.id}`} {...motionProps}>
        <PriorityLabel overdue={task.overdue} />
        <h3 className="mt-2 break-words text-base font-bold leading-snug text-foreground sm:mt-3 sm:text-lg">{task.title}</h3>
        <p className="mt-1 break-words text-sm text-muted-foreground">
          <Link to={`${ROUTES.studio}/${task.projectId}`} title="Open project" className="underline-offset-2 transition-colors hover:text-foreground hover:underline">
            {task.projectTitle}
          </Link>
        </p>
        {info.reason && <p className="mt-1 text-xs text-muted-foreground">{info.reason}</p>}
        <p className="mt-3 border-t border-border pt-3 text-xs text-muted-foreground">Due {new Date(`${task.dueDate}T12:00:00`).toLocaleDateString(undefined, { month: "long", day: "numeric" })}</p>
        <FactList facts={info.facts} />
      </motion.div>
    );
    actions = (
      <>
        <GlassCtaButton onClick={handleComplete} disabled={!!busy} icon={busy === "complete" ? busyIcon(true) : <Check className="h-4 w-4" aria-hidden />} className="w-full">
          Complete
        </GlassCtaButton>
        <OutlineCtaButton onClick={handleSnooze} disabled={!!busy} icon={busyIcon(busy === "snooze")} className="w-full">
          Snooze
        </OutlineCtaButton>
      </>
    );
  } else if (priority.kind === "approval") {
    const { approval } = priority;
    const info = approvalFacts(approval, signals.approvalCount);
    body = (
      <motion.div key={`approval-${approval.id}`} {...motionProps}>
        <StateRow status={info.status} freshness={info.freshness} accent />
        <h3 className="mt-2 break-words text-base font-bold leading-snug text-foreground sm:mt-3 sm:text-lg">{approval.title}</h3>
        <p className="mt-1 text-sm text-muted-foreground">{approval.body}</p>
        <FactList facts={info.facts} />
      </motion.div>
    );
    actions = (
      <>
        <GlassCtaButton onClick={handleAccept} disabled={!!busy} icon={busyIcon(busy === "review")} className="w-full">
          Review
        </GlassCtaButton>
        <OutlineCtaButton onClick={handleDismiss} disabled={!!busy} icon={busyIcon(busy === "dismiss")} className="w-full">
          Not now
        </OutlineCtaButton>
      </>
    );
  } else if (priority.kind === "gig") {
    const { gig } = priority;
    const info = gigFacts(gig);
    body = (
      <motion.div key={`gig-${gig.id}`} {...motionProps}>
        <StateRow status={info.status} freshness={info.freshness} />
        <h3 className="mt-2 break-words text-base font-bold leading-snug text-foreground sm:mt-3 sm:text-lg">{gig.title}</h3>
        {gig.company ? <p className="mt-1 break-words text-sm text-muted-foreground">{gig.company}</p> : null}
        <FactList facts={info.facts} />
      </motion.div>
    );
    actions = (
      <>
        <GlassCtaButton onClick={() => navigate("/scout")} className="w-full">View Call</GlassCtaButton>
        <OutlineCtaButton onClick={openKretoChat} className="w-full">Ask Kreto</OutlineCtaButton>
      </>
    );
  } else {
    const opensKreto = "event" in primaryCta && primaryCta.event === "thrive-copilot:open";
    body = (
      <motion.div key="empty" {...motionProps}>
        <div className="flex items-start gap-3">
          <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
          <p className="text-sm leading-relaxed text-muted-foreground">
            You're all caught up. A good moment to start something.
          </p>
        </div>
      </motion.div>
    );
    actions = (
      <>
        <GlassCtaButton onClick={runPrimaryCta} icon={"event" in primaryCta ? null : undefined} className="w-full">
          {primaryCta.label}
        </GlassCtaButton>
        {opensKreto ? (
          <OutlineCta to={ROUTES.studio} className="w-full">Open Studio</OutlineCta>
        ) : (
          <OutlineCtaButton onClick={openKretoChat} className="w-full">Ask Kreto</OutlineCtaButton>
        )}
      </>
    );
  }

  return (
    <TodayCard
      label="Today's next action"
      eyebrow="Today"
      title="Your next move"
      highlight={priority.kind === "task" ? new Date(`${priority.task.dueDate}T12:00:00`).toLocaleDateString(undefined, { month: "short", day: "numeric" }) : undefined}
      scene="assistant"
      sceneLabel="Next move"
      actions={actions}
    >
      <AnimatePresence mode="wait" initial={false}>
        {body}
      </AnimatePresence>
    </TodayCard>
  );
}

function PriorityLabel({ overdue }: { overdue?: boolean }) {
  return (
    <span
      className={`inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-[0.15em] ${
        overdue ? "text-destructive" : "text-primary"
      }`}
    >
      {overdue ? <AlarmClock className="h-3 w-3" aria-hidden /> : <Clock className="h-3 w-3" aria-hidden />}
      {overdue ? "Overdue" : "Due today"}
    </span>
  );
}

function priorityLine(signals: TodaySignals): string {
  return signals.priority.kind === "none" ? "Your work at a glance." : "One next move, grounded in your work.";
}

export default TodayCommandCenter;
