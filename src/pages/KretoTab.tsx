import { useEffect, useState, type CSSProperties } from "react";
import { loadTopPersonalGigs } from "@/lib/scoutPersonalization";
import { Link } from "react-router-dom";
import {
  PenLine, IdCard, Compass, Send, ArrowUpRight,
  CheckCircle2, Clock, ShieldQuestion,
} from "lucide-react";
import { KretopiaSpinner } from "@/components/brand/KretopiaLoader";
import { BRAND } from "@/lib/brandLexicon";
import { useAuth } from "@/hooks/useAuth";
import { supabase } from "@/integrations/supabase/client";
import { FeaturePageHeader } from "@/components/features/FeaturePageHeader";
import { StudioFeatureShell } from "@/components/studio-reference/StudioFeatureShell";
import { KRETO_TUTORIAL } from "@/components/landing/kretopia/tutorialContent";
import { KretoNextMoveCard } from "@/components/kreto/KretoNextMoveCard";
import { isFeatureEnabled } from "@/lib/featureFlags";
import { InlineKretoChat } from "@/components/kreto/InlineKretoChat";
import { KretoConversationHistory } from "@/components/kreto/KretoConversationHistory";
import { recordedOutcome } from "@/lib/kretoActionOutcome";
import { summarizeRunApproval, type ApprovalTone } from "../../supabase/functions/_shared/executionGuard";

const QUICK_ACTIONS = [
  {
    icon: PenLine,
    label: "Draft a pitch",
    prompt: "Help me draft a pitch for an opportunity I'm considering.",
  },
  {
    icon: IdCard,
    label: "Improve my Passport",
    prompt: "Look at my Passport and tell me what would make it stronger.",
  },
  {
    icon: Compass,
    label: "Find matching opportunities",
    prompt: "Find opportunities that match my skills and availability right now.",
  },
  {
    icon: Send,
    label: "Prepare a follow-up",
    prompt: "Help me prepare a follow-up message for a conversation that's gone quiet.",
  },
] as const;

interface RecentGig {
  id: string;
  title: string;
  company: string | null;
}

interface RecentAction {
  id: string;
  title: string;
  status: string;
  runLabel: string;
  approvalLabel: string;
  tone: ApprovalTone;
  /** What happened, from the recorded status and outcome only: Done, Didn't go through, Not confirmed. */
  outcomeLabel: string | null;
}

const TONE_CLASS: Record<ApprovalTone, string> = {
  ok: "text-foreground/45",
  waiting: "text-amber-600 dark:text-amber-400",
  blocked: "text-destructive",
  unknown: "text-foreground/45",
};

interface PassportSnapshot {
  full_name: string | null;
  avatar_url: string | null;
  role: string | null;
}

/**
 * /kreto — Kreto's live workspace. Renders the chat inline (InlineKretoChat,
 * not the global Copilot Sheet) alongside real account context (Passport
 * snapshot, most recent Scout match, recent proposed actions) so the page
 * reads as an active dashboard rather than an empty pitch for a feature the
 * user hasn't tried yet. Every section only renders when real data exists —
 * no placeholder numbers, no invented activity.
 */
export default function KretoTab() {
  const { user } = useAuth();
  const [passport, setPassport] = useState<PassportSnapshot | null>(null);
  const [gig, setGig] = useState<RecentGig | null>(null);
  const [actions, setActions] = useState<RecentAction[]>([]);
  const [loadingContext, setLoadingContext] = useState(true);
  const [seed, setSeed] = useState<{ text: string; n: number } | null>(null);
  const ask = (text: string) => setSeed((s) => ({ text, n: (s?.n ?? 0) + 1 }));
  // null = a fresh, not-yet-persisted draft conversation.
  const [activeConversationId, setActiveConversationId] = useState<string | null>(null);
  const [historyRefreshKey, setHistoryRefreshKey] = useState(0);
  const handleConversationCreated = (id: string) => {
    setActiveConversationId(id);
    setHistoryRefreshKey((k) => k + 1);
  };

  useEffect(() => {
    if (!user) { setLoadingContext(false); return; }
    let cancelled = false;
    (async () => {
      const [{ data: profile }, { data: gigs }, { data: actionRows }] = await Promise.all([
        supabase.from("profiles").select("full_name, avatar_url, role").eq("user_id", user.id).maybeSingle(),
        // Scout's own reading (today's Passport), so Kreto opens on a gig the For You list also shows.
        loadTopPersonalGigs(user.id, 1).then((rows) => ({ data: rows }), () => ({ data: [] as Array<{ id: string; title: string; company: string | null }> })),
        supabase
          .from("orch_actions")
          .select("id, preview_title, tool_name, status, result, orch_runs(status), orch_approvals(decision, user_id)")
          .eq("user_id", user.id)
          .order("proposed_at", { ascending: false })
          .limit(3),
      ]);
      if (cancelled) return;
      setPassport(profile ?? null);
      setGig(gigs?.[0] ?? null);
      setActions(
        (actionRows ?? []).map((r) => {
          // Recorded state only (existing orch_runs / orch_approvals columns);
          // an RLS-hidden or missing run reads as "Unknown", never as success.
          const run = Array.isArray(r.orch_runs) ? r.orch_runs[0] : r.orch_runs;
          const summary = summarizeRunApproval({
            runStatus: run?.status,
            actionStatus: r.status,
            approvals: r.orch_approvals ?? [],
          });
          // A policy block is not the person rejecting it; a failure that may have acted is "not confirmed".
          const { label: outcomeLabel, blocked } = recordedOutcome(r.status, r.result);
          return {
            id: r.id,
            title: r.preview_title || r.tool_name,
            status: r.status,
            runLabel: summary.runLabel,
            approvalLabel: blocked ? "Not allowed for Kreto" : summary.approvalLabel,
            tone: summary.tone,
            outcomeLabel,
          };
        }),
      );
      setLoadingContext(false);
    })();
    return () => { cancelled = true; };
  }, [user]);

  return (
    <div className="min-h-[calc(100vh-56px)] bg-background text-foreground">
      <div className="relative">

        <FeaturePageHeader
          scene="assistant"
          eyebrow="Executive Producer"
          title={`${BRAND.agentName}.`}
          accentTitle="Your creative career, run point."
          subtitle={`${BRAND.agentRole}. Finds opportunities, drafts pitches and keeps your Passport sharp. Anything that reaches other people, goes public or involves money waits for your approval.`}
          tutorial={{ featureKey: "kreto", label: "How Kreto works", steps: KRETO_TUTORIAL }}
        />
      </div>

      <StudioFeatureShell wrapped={{ name: "Kreto" }}>
        <div className="flex flex-col items-start gap-3 md:flex-row md:gap-4" style={{ "--kreto-h": "clamp(22rem, 58vh, 38rem)" } as CSSProperties}>
          {/* md and up: a fixed rail beside the chat. Below that: a compact History
              button above the chat (not beside it, which squeezed the chat to half width)
              that opens the same list in a Sheet. */}
          <KretoConversationHistory
            activeConversationId={activeConversationId}
            onSelect={setActiveConversationId}
            onNew={() => setActiveConversationId(null)}
            refreshKey={historyRefreshKey}
          />

          <div className="w-full min-w-0 space-y-5 md:w-auto md:flex-1">
            {/* Primary surface — the live thread, answered right here on the page. The quick
                actions live in its empty state, so the card is one fixed size from first paint
                to last token and nothing below it moves when the first message lands. */}
            {isFeatureEnabled("FEATURE_KRETO_PRODUCER") && <KretoNextMoveCard onDraft={ask} />}
            <InlineKretoChat
              seedPrompt={seed?.text ?? null}
              seedNonce={seed?.n}
              conversationId={activeConversationId}
              onConversationCreated={handleConversationCreated}
              emptyState={
                <div className="flex min-h-full flex-col justify-center gap-4">
                  <div>
                    <p className="text-sm font-semibold text-foreground">What should we work on?</p>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      {BRAND.agentName} drafts, searches and prepares. Anything that goes out waits for your approval.
                    </p>
                  </div>
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    {QUICK_ACTIONS.map(({ icon: Icon, label, prompt }) => (
                      <button
                        key={label}
                        type="button"
                        onClick={() => ask(prompt)}
                        className="btn-glass btn-glass-outline flex items-center gap-3 rounded-xl px-4 py-3 text-left text-sm font-medium"
                      >
                        <Icon className="h-4 w-4 shrink-0 text-foreground/50" aria-hidden />
                        {label}
                      </button>
                    ))}
                  </div>
                </div>
              }
            />
          </div>
        </div>

        {/* Live context: Passport, Scout, recent actions */}
        {loadingContext ? (
          <div className="flex items-center gap-2 text-foreground/40 text-sm py-6">
            <KretopiaSpinner className="h-4 w-4" /> Loading your context…
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {passport && (
              <Link
                to="/profile"
                className="rounded-xl border border-border bg-foreground/[0.03] p-4 hover:border-foreground/25 transition-colors"
              >
                <p className="text-[10px] uppercase tracking-[0.15em] text-foreground/40 font-semibold mb-2">Passport</p>
                <div className="flex items-center gap-2.5">
                  <div className="h-9 w-9 rounded-full bg-foreground/10 overflow-hidden shrink-0 flex items-center justify-center text-xs font-semibold">
                    {passport.avatar_url ? (
                      <img src={passport.avatar_url} alt="" className="h-full w-full object-cover" />
                    ) : (
                      passport.full_name?.[0] || "?"
                    )}
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-medium truncate">{passport.full_name || "Your Passport"}</p>
                    <p className="text-xs text-foreground/50 truncate">{passport.role || "Open your Passport"}</p>
                  </div>
                  <ArrowUpRight className="h-3.5 w-3.5 text-foreground/30 ml-auto shrink-0" />
                </div>
              </Link>
            )}

            {gig && (
              <button
                type="button"
                onClick={() => ask(`Help me think through this opportunity: "${gig.title}"${gig.company ? ` at ${gig.company}` : ""}.`)}
                className="btn-glass btn-glass-outline text-left rounded-xl p-4"
              >
                <p className="text-[10px] uppercase tracking-[0.15em] text-foreground/40 font-semibold mb-2">From Scout</p>
                <p className="text-sm font-medium truncate">{gig.title}</p>
                <p className="text-xs text-foreground/50 truncate">
                  {gig.company || "Opportunity"}
                </p>
              </button>
            )}

            {actions.length > 0 && (
              <div className="rounded-xl border border-border bg-foreground/[0.03] p-4 sm:col-span-2">
                <p className="text-[10px] uppercase tracking-[0.15em] text-foreground/40 font-semibold mb-2.5">Recent proposed actions</p>
                <div className="space-y-2">
                  {actions.map((a) => {
                    const Icon =
                      a.status === "executed" || a.status === "auto_executed"
                        ? CheckCircle2
                        : a.status === "proposed"
                          ? ShieldQuestion
                          : Clock;
                    return (
                      <div key={a.id}>
                        <div className="flex items-center gap-2.5 text-sm">
                          <Icon className="h-3.5 w-3.5 text-foreground/40 shrink-0" aria-hidden />
                          <span className="truncate flex-1">{a.title}</span>
                          <span className="text-[10px] uppercase tracking-wider text-foreground/40 shrink-0">{a.status}</span>
                        </div>
                        <p className={`pl-6 text-[11px] ${TONE_CLASS[a.tone]}`}>
                          Run: {a.runLabel} · Approval: {a.approvalLabel}{a.outcomeLabel ? ` · ${a.outcomeLabel}` : ""}
                        </p>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}

        <p className="text-xs text-foreground/35 leading-relaxed">
          {BRAND.agentName} opens automatically above. Anything that could affect other people, spend
          money, or send something on your behalf waits for your approval first — {BRAND.agentName}{" "}
          only acts on its own for safe, reversible steps.
        </p>
      </StudioFeatureShell>
    </div>
  );
}
