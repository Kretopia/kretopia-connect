import { ROUTES } from "@/lib/routes";
import { clearPendingKretoOpen, takePendingKretoOpen } from "@/lib/kretoOpenQueue";
import { useEffect, useLayoutEffect, useRef, useState, useCallback, type CSSProperties } from "react";
import { useLocation } from "react-router-dom";
import { ArrowUp, ChevronDown, Compass, Maximize2, Mic, RotateCcw, Square, Volume2, VolumeX, CheckCircle2, AlertCircle } from "lucide-react";
import { KretopiaSpinner } from "@/components/brand/KretopiaLoader";
import { useNavigate } from "react-router-dom";
import {
  startRecording,
  stopAndSend,
  cancelRecording,
  synthesizeReply,
  stopPlayback,
} from "@/lib/thriveVoice";
import { kretoReplyText } from "@/lib/kretoReplyText";

/** Kreto answers in Markdown; drop any stray HTML tags so none show as text. */
const stripHtml = (t: string) =>
  t.replace(/<br\s*\/?>/gi, "\n").replace(/<\/(p|div|li)>/gi, "\n").replace(/<[^>]+>/g, "").replace(/&nbsp;/g, " ");
import { Button } from "@/components/ui/button";
import { matchKretoRoute } from "@/lib/kretoInstantRoute";
import { BRAND } from "@/lib/brandLexicon";
import { CARD_RADIUS, CARD_SHADOW, CARD_LABEL } from "@/components/cards/cardTokens";
import { COMPOSER_CHIP } from "@/components/kreto/composerStyles";
import { KretoMark } from "@/components/brand/KretoMark";
import { useAuth } from "@/hooks/useAuth";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import {
  streamCopilot,
  warmPrimaryThread,
  loadCopilotHistory,
  inferSurface,
  SURFACE_LABEL,
  extractActions,
  type CopilotMessage,
  type CopilotSurface,
} from "@/lib/thriveCopilot";
import { sendAgentIntent, type OrchAction } from "@/lib/agentOrchestrator";
import { AgentApprovalCard } from "@/components/agent/AgentApprovalCard";
import { AgentResultCard, type AgentResultCardData } from "@/components/agent/AgentResultCard";
import { CopilotPlanCard, type CopilotPlan } from "@/components/agent/CopilotPlanCard";
import { CopilotCapabilities } from "@/components/agent/CopilotCapabilities";
import { resultCardForAction } from "@/lib/agentActionPresentation";

/**
 * Thrive Copilot — the SINGLE assistant for the whole platform.
 *
 * - Persistent thread across surfaces (Desk, Pay, Match, Credits, Events, Profile…)
 *   — server stores both turns in ai_messages so reopening anywhere shows full history.
 * - Surface chip tells the model where the user opened it from, so replies stay
 *   relevant to the page in front of them ("On: KrePay · Invoice #1042").
 * - Greets the user by first name on every reply (server-side prompt).
 *
 * Hidden on auth, landing, and other unauthenticated/full-screen surfaces.
 */

const QUICK_PROMPTS_BY_SURFACE: Partial<Record<CopilotSurface, string[]>> = {
  desk: [
    "Where does my main project stand?",
    "What's overdue?",
    "Draft tomorrow's first task for me",
  ],
  pay: [
    "How much am I owed right now?",
    "Draft a payment-due reminder",
    "Summarize this week's money",
  ],
  match: [
    "Find me a videographer in my city",
    "Draft an outreach DM",
  ],
  gigs: [
    "Find gigs that match my skills",
    "Help me write a strong application",
  ],
  home: [
    "What's the most useful thing I can do today?",
    "Catch me up since yesterday",
  ],
  profile: [
    "What's missing from my profile?",
    "Suggest a stronger bio for me",
  ],
  credit: [
    "Which credits should I verify next?",
    "Tag collaborators on my latest credit",
  ],
  event: [
    "Help me write a kickoff post for my next event",
    "Recap my last event for me",
  ],
};

type AgentActivity = {
  id: string;
  status: "running" | "done" | "failed";
  title: string;
  body?: string;
};

export const ThriveAgentFab = () => {
  const { user } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [messages, setMessages] = useState<CopilotMessage[]>([]);
  // Map message index -> orchestrator actions proposed for that assistant turn.
  const [actionsByMsg, setActionsByMsg] = useState<Record<number, OrchAction[]>>({});
  // Map message index -> safe auto-executed result cards for that assistant turn.
  const [resultCardsByMsg, setResultCardsByMsg] = useState<Record<number, AgentResultCardData[]>>({});
  // Map message index -> visible "what Kreto is doing" activity rows.
  const [activityByMsg, setActivityByMsg] = useState<Record<number, AgentActivity[]>>({});
  // Map message index -> multi-step plans proposed for that assistant turn.
  const [plansByMsg, setPlansByMsg] = useState<Record<number, CopilotPlan[]>>({});
  const [conversationId, setConversationId] = useState<string | undefined>();
  const [historyLoaded, setHistoryLoaded] = useState(false);
  const [surfaceContext, setSurfaceContext] = useState<Record<string, unknown>>({});
  const [firstName, setFirstName] = useState<string | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  const [deskTab, setDeskTab] = useState<string>("today");
  const [capsOpen, setCapsOpen] = useState(false);
  // Voice state
  const [recording, setRecording] = useState(false);
  const [voiceBusy, setVoiceBusy] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [voiceMuted, setVoiceMuted] = useState<boolean>(() => {
    if (typeof window === "undefined") return false;
    return localStorage.getItem("thriveVoice:muted") === "1";
  });
  const recordTimerRef = useRef<number | null>(null);
  const [recordSec, setRecordSec] = useState(0);
  const audioElRef = useRef<HTMLAudioElement | null>(null);

  // One floating panel at every size. It sits above the Kreto mascot (never on it), lined up with it, and a small
  // pointer shows where it came from. Where the mascot is not on screen it rests in the bottom corner instead.
  const panelRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const [anchor, setAnchor] = useState<{ bottom: number; right: number; height: number; pointer: number | null } | null>(null);

  const surface: CopilotSurface = inferSurface(location.pathname);

  // Track Desk's active tab so we can hide the FAB when the chat tab is open.
  useEffect(() => {
    const onTab = (e: Event) => {
      const detail = (e as CustomEvent).detail;
      if (typeof detail === "string") setDeskTab(detail);
    };
    window.addEventListener("thrivedesk:set-tab", onTab);
    window.addEventListener("thrivedesk:tab-changed", onTab);
    return () => {
      window.removeEventListener("thrivedesk:set-tab", onTab);
      window.removeEventListener("thrivedesk:tab-changed", onTab);
    };
  }, []);

  // Reset deskTab when leaving /desk
  useEffect(() => {
    if (!location.pathname.startsWith(ROUTES.studio)) setDeskTab("today");
  }, [location.pathname]);

  // Allow any surface to open the Copilot with a preset prompt:
  //   window.dispatchEvent(new CustomEvent("thrive-copilot:open", { detail: { prompt: "..." } }))
  // Or open in explicit plan-and-execute mode:
  //   window.dispatchEvent(new CustomEvent("thrive-copilot:open", { detail: { prompt: "...", mode: "plan" } }))
  useEffect(() => {
    const handle = (detail: { prompt?: string; mode?: "plan" | "chat" | "voice"; context?: Record<string, unknown>; toggle?: boolean } | undefined) => {
      // The mascot asks to toggle: a second click on it puts Kreto away. Every other caller opens.
      if (detail?.toggle && !detail.prompt && !detail.context) {
        setOpen((was) => !was);
        return;
      }
      setOpen(true);

      // Merge in any handoff context (e.g. a selected Scout opportunity) so
      // it's available to the model via surface_context. Client-supplied
      // IDs only — the server re-resolves and authorizes ownership itself,
      // it never trusts these values for anything sensitive.
      if (detail?.context) {
        setSurfaceContext((prev) => ({ ...prev, ...detail.context }));
      }

      // Voice mode: open the drawer and auto-start recording.
      if (detail?.mode === "voice") {
        setTimeout(() => {
          handleStartVoice();
        }, 250);
        return;
      }

      if (!detail?.prompt) return;

      if (detail.mode === "plan") {
        // Skip free-form chat — go straight to the planner and render a PlanCard.
        const goal = detail.prompt;
        setTimeout(() => {
          setMessages((prev) => {
            const userMsg: CopilotMessage = { role: "user", content: `Plan & execute: ${goal}` };
            const assistantMsg: CopilotMessage = {
              role: "assistant",
              content: "Drafting a plan…",
            };
            const next = [...prev, userMsg, assistantMsg];
            const assistantIdx = next.length - 1;
            // Kick the planner asynchronously
            (async () => {
              try {
                const projectId =
                  (surfaceContext as any)?.project_id ??
                  (surfaceContext as any)?.active_project?.id ??
                  null;
                const { data, error } = await supabase.functions.invoke("copilot-planner", {
                  body: { goal, surface, project_id: projectId },
                });
                if (error) throw error;
                if (data?.plan_id) {
                  setPlansByMsg((p) => ({
                    ...p,
                    [assistantIdx]: [
                      ...(p[assistantIdx] ?? []),
                      {
                        id: data.plan_id,
                        goal,
                        summary: data.summary,
                        status: data.status ?? "proposed",
                        steps: data.steps ?? [],
                        autoRun: true,
                      },
                    ],
                  }));
                  setMessages((prev2) =>
                    prev2.map((m, i) =>
                      i === assistantIdx
                        ? { ...m, content: data.summary || "Here's the plan — review the steps below." }
                        : m,
                    ),
                  );
                } else {
                  setMessages((prev2) =>
                    prev2.map((m, i) =>
                      i === assistantIdx
                        ? { ...m, content: data?.summary || "Couldn't draft a plan for that. Try being more specific." }
                        : m,
                    ),
                  );
                }
              } catch (err) {
                console.warn("Plan-mode planner failed", err);
                toast.error("Couldn't draft that plan — try again.");
                setMessages((prev2) =>
                  prev2.map((m, i) =>
                    i === assistantIdx
                      ? { ...m, content: "Sorry — planning failed. Try again." }
                      : m,
                  ),
                );
              }
            })();
            return next;
          });
        }, 50);
        return;
      }

      // Default: just prefill the composer.
      setTimeout(() => setText(detail.prompt!), 50);
    };
    const handler = (e: Event) => {
      // Handled live: the queue must not hand the same request over again.
      clearPendingKretoOpen();
      handle((e as CustomEvent).detail);
    };
    window.addEventListener("thrive-copilot:open", handler);
    // A request made while this assistant was still loading (the mascot clicked early, Pitch right after navigating): deliver it once.
    const early = takePendingKretoOpen();
    if (early) handle(early);
    return () => window.removeEventListener("thrive-copilot:open", handler);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [surface, surfaceContext]);

  // Resolve surface_context from the URL where helpful (project_id from /desk/:id)
  useEffect(() => {
    const ctx: Record<string, unknown> = { pathname: location.pathname };
    if (firstName) ctx.first_name_hint = firstName;
    const deskMatch = location.pathname.match(/^\/studio\/([0-9a-f-]{36})/i);
    if (deskMatch) ctx.project_id = deskMatch[1];
    const eventMatch = location.pathname.match(/^\/event\/([^/]+)/i);
    if (eventMatch) ctx.event_slug_or_id = eventMatch[1];
    setSurfaceContext(ctx);
  }, [location.pathname, firstName]);

  // Pull the user's first name for the personalized greeting + as a hint to
  // the model via surface_context (the server already loads this, but sending
  // it client-side guarantees the empty-state greeting is never "Hey —").
  useEffect(() => {
    if (!user) {
      setFirstName(null);
      return;
    }
    let cancelled = false;
    supabase
      .from("profiles")
      .select("full_name")
      .eq("user_id", user.id)
      .maybeSingle()
      .then(({ data }) => {
        if (cancelled) return;
        const fn = (data?.full_name ?? "").trim().split(/\s+/)[0] || null;
        setFirstName(fn);
      });
    return () => {
      cancelled = true;
    };
  }, [user]);

  // When the drawer opens for the first time, hydrate persisted history.
  // Opening Kreto is the moment to look up the shared thread, so the first message does not wait for it.
  useEffect(() => {
    if (open) warmPrimaryThread(user?.id);
  }, [open, user?.id]);

  useEffect(() => {
    if (!open || historyLoaded || !user) return;
    let cancelled = false;
    loadCopilotHistory()
      .then((rows) => {
        if (cancelled) return;
        setMessages(rows);
        setHistoryLoaded(true);
      })
      .catch(() => {
        if (!cancelled) setHistoryLoaded(true);
      });
    return () => {
      cancelled = true;
    };
  }, [open, historyLoaded, user]);

  // Auto-scroll on new content
  useEffect(() => {
    if (!scrollRef.current) return;
    scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
  }, [messages, sending]);

  // Where the panel goes: above the mascot with a gap, inside the screen, and above the keyboard on a phone.
  useLayoutEffect(() => {
    if (!open) return;
    const GAP = 14;
    const EDGE = 12;
    // Clear of the top bar, so the card's own header is never tucked under it.
    const TOP = 68;
    const measure = () => {
      const vv = window.visualViewport;
      const viewH = vv?.height ?? window.innerHeight;
      const keyboard = vv ? Math.max(0, window.innerHeight - vv.height - vv.offsetTop) : 0;
      const launcher = document.querySelector<HTMLElement>('button[aria-label="Open Kreto"]');
      const rect = launcher?.getBoundingClientRect();
      const shown = !!rect && rect.width > 0 && rect.height > 0;
      const typing = keyboard > 120;
      const right = shown ? Math.max(EDGE, window.innerWidth - rect.right) : EDGE;
      const bottom = typing ? keyboard + EDGE : shown ? window.innerHeight - rect.top + GAP : EDGE + 4;
      const height = Math.max(240, Math.min(580, viewH - (bottom - keyboard) - (typing ? EDGE : TOP)));
      const pointer = shown && !typing ? Math.max(18, window.innerWidth - (rect.left + rect.width / 2) - right - 7) : null;
      setAnchor((prev) =>
        prev && prev.bottom === bottom && prev.right === right && prev.height === height && prev.pointer === pointer
          ? prev
          : { bottom, right, height, pointer },
      );
    };
    measure();
    window.addEventListener("resize", measure);
    window.visualViewport?.addEventListener("resize", measure);
    window.visualViewport?.addEventListener("scroll", measure);
    return () => {
      window.removeEventListener("resize", measure);
      window.visualViewport?.removeEventListener("resize", measure);
      window.visualViewport?.removeEventListener("scroll", measure);
    };
  }, [open, location.pathname]);

  // Not a modal: the page behind stays usable. A click outside or Escape puts Kreto away; the mascot toggles it.
  // Menus, dialogs and toasts opened from the panel are not "outside".
  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target || panelRef.current?.contains(target)) return;
      if (target.closest?.('[aria-label="Open Kreto"], [role="dialog"], [role="menu"], [data-radix-popper-content-wrapper], [data-sonner-toaster]')) return;
      setOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || document.querySelector('[role="dialog"][data-state="open"]')) return;
      setOpen(false);
      document.querySelector<HTMLElement>('button[aria-label="Open Kreto"]')?.focus();
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  // With a mouse or trackpad the composer is ready to type in; on touch that would throw the keyboard up unasked.
  useEffect(() => {
    if (open && window.matchMedia?.("(pointer: fine)").matches) inputRef.current?.focus();
  }, [open]);

  const send = useCallback(
    async (msgText?: string): Promise<string> => {
      const content = (msgText ?? text).trim();
      if (!content || sending) return "";
      // A job search or a page name opens right away: nothing to wait for, no plan to approve, no server call that can fail.
      const instant = matchKretoRoute(content);
      if (instant) {
        setMessages([...messages, { role: "user", content }, { role: "assistant", content: instant.reply }]);
        setText("");
        setOpen(false);
        navigate(instant.path);
        return instant.reply;
      }
      const userMsg: CopilotMessage = { role: "user", content };
      const next = [...messages, userMsg];
      setMessages(next);
      setText("");
      setSending(true);

      // Optimistic empty assistant placeholder so streaming can fill it.
      // Strip <action>/<plan> tags live so the user never sees raw XML/JSON
      // mid-stream — even partial/unclosed tags get hidden.
      let assistantSoFar = "";
      const stripTagsLive = (raw: string) => {
        // Remove fully-closed tags first
        let out = raw
          .replace(/<action>[\s\S]*?<\/action>/g, "")
          .replace(/<plan>[\s\S]*?<\/plan>/g, "");
        // Hide any half-streamed opening tag and everything after it
        const openIdx = Math.min(
          ...["<action", "<plan"].map((t) => {
            const i = out.indexOf(t);
            return i === -1 ? Infinity : i;
          }),
        );
        if (openIdx !== Infinity) out = out.slice(0, openIdx);
        return out;
      };
      const upsertAssistant = (chunk: string) => {
        assistantSoFar += chunk;
        const visible = stripTagsLive(assistantSoFar);
        setMessages((prev) => {
          const last = prev[prev.length - 1];
          if (last?.role === "assistant") {
            return prev.map((m, i) =>
              i === prev.length - 1 ? { ...m, content: visible } : m,
            );
          }
          return [...prev, { role: "assistant", content: visible }];
        });
      };

      const controller = new AbortController();
      abortRef.current = controller;

      try {
        await streamCopilot({
          // Server already has prior history; send only the latest user turn
          messages: [userMsg],
          surface,
          surfaceContext,
          conversationId,
          onConversationId: setConversationId,
          onDelta: upsertAssistant,
          onDone: () => setSending(false),
          onError: (err) => {
            toast.error(err);
            // Roll back the optimistic user message if nothing came back
            if (!assistantSoFar) {
              setMessages((prev) => prev.filter((m) => m !== userMsg));
            }
            setSending(false);
          },
          signal: controller.signal,
        });

        // ---- Cross-surface action extraction ----
        // After streaming completes, scan the assistant text for <action> tags,
        // strip them from the visible bubble, and ask the orchestrator to
        // propose them as approval cards.
        const { visible, actions: parsed, plans: parsedPlans } = extractActions(assistantSoFar);
        if (parsed.length > 0 || parsedPlans.length > 0) {
          const assistantIdx = messages.length + 1;
          setMessages((prev) => {
            const idx = prev.length - 1;
            if (prev[idx]?.role === "assistant") {
              return prev.map((m, i) =>
                i === idx ? { ...m, content: visible || "On it." } : m,
              );
            }
            return prev;
          });

          // Fan out: each parsed action becomes a queued orchestrator run.
          for (const intentObj of parsed) {
            const activityId = `action-${Date.now()}-${Math.random().toString(36).slice(2)}`;
            setActivityByMsg((prev) => ({
              ...prev,
              [assistantIdx]: [
                ...(prev[assistantIdx] ?? []),
                {
                  id: activityId,
                  status: "running",
                  title: "Finding the right tool",
                  body: intentObj.intent,
                },
              ],
            }));
            try {
              const run = await sendAgentIntent(intentObj.intent, {
                surface: intentObj.surface ?? surface,
                ...surfaceContext,
              });
              if (assistantIdx >= 0 && run.actions?.length) {
                const proposed = run.actions.filter((action) => action.status === "proposed");
                const resultCards = run.actions
                  .map(resultCardForAction)
                  .filter(Boolean) as AgentResultCardData[];
                if (proposed.length) {
                  setActionsByMsg((prev) => ({
                    ...prev,
                    [assistantIdx]: [...(prev[assistantIdx] ?? []), ...proposed],
                  }));
                }
                if (resultCards.length) {
                  setResultCardsByMsg((prev) => ({
                    ...prev,
                    [assistantIdx]: [...(prev[assistantIdx] ?? []), ...resultCards],
                  }));
                }
                setActivityByMsg((prev) => ({
                  ...prev,
                  [assistantIdx]: (prev[assistantIdx] ?? []).map((item) =>
                    item.id === activityId
                      ? {
                          ...item,
                          status: "done",
                          title: proposed.length
                            ? "Ready for your approval"
                            : resultCards.length
                              ? "Done — result ready"
                              : "Checked the available tools",
                          body: proposed.length
                            ? `${proposed.length} action${proposed.length === 1 ? "" : "s"} below need your approval.`
                            : resultCards.length
                              ? "Open the result card below to continue."
                              : run.reasoning,
                        }
                      : item,
                  ),
                }));
              }
            } catch (err) {
              console.warn("Copilot action propose failed", err);
              setActivityByMsg((prev) => ({
                ...prev,
                [assistantIdx]: (prev[assistantIdx] ?? []).map((item) =>
                  item.id === activityId
                    ? {
                        ...item,
                        status: "failed",
                        title: "Couldn't queue that action",
                        body: err instanceof Error ? err.message : "Try again.",
                      }
                    : item,
                ),
              }));
              toast.error("Couldn't queue that action — try again.");
            }
          }

          // Fan out: each parsed plan calls the planner directly and renders a PlanCard.
          for (const planReq of parsedPlans) {
            const activityId = `plan-${Date.now()}-${Math.random().toString(36).slice(2)}`;
            setActivityByMsg((prev) => ({
              ...prev,
              [assistantIdx]: [
                ...(prev[assistantIdx] ?? []),
                {
                  id: activityId,
                  status: "running",
                  title: "Building the plan",
                  body: planReq.goal,
                },
              ],
            }));
            try {
              const { data, error } = await supabase.functions.invoke("copilot-planner", {
                body: {
                  goal: planReq.goal,
                  surface: planReq.surface ?? surface,
                  project_id: (surfaceContext as any)?.active_project?.id ?? null,
                },
              });
              if (error) throw error;
              if (assistantIdx >= 0 && data?.plan_id) {
                setPlansByMsg((prev) => ({
                  ...prev,
                  [assistantIdx]: [
                    ...(prev[assistantIdx] ?? []),
                    {
                      id: data.plan_id,
                      goal: planReq.goal,
                      summary: data.summary,
                      status: data.status ?? "proposed",
                      steps: data.steps ?? [],
                      autoRun: false,
                    },
                  ],
                }));
                setActivityByMsg((prev) => ({
                  ...prev,
                  [assistantIdx]: (prev[assistantIdx] ?? []).map((item) =>
                    item.id === activityId
                      ? {
                          ...item,
                          status: "done",
                          title: "Plan ready for approval",
                          body: `${data.steps?.length ?? 0} step${(data.steps?.length ?? 0) === 1 ? "" : "s"} prepared below.`,
                        }
                      : item,
                  ),
                }));
              } else if (data?.summary) {
                setActivityByMsg((prev) => ({
                  ...prev,
                  [assistantIdx]: (prev[assistantIdx] ?? []).map((item) =>
                    item.id === activityId
                      ? { ...item, status: "done", title: "No plan needed", body: data.summary }
                      : item,
                  ),
                }));
                toast.message(data.summary);
              }
            } catch (err) {
              console.warn("Copilot plan propose failed", err);
              setActivityByMsg((prev) => ({
                ...prev,
                [assistantIdx]: (prev[assistantIdx] ?? []).map((item) =>
                  item.id === activityId
                    ? {
                        ...item,
                        status: "failed",
                        title: "Couldn't build the plan",
                        body: err instanceof Error ? err.message : "Try again.",
                      }
                    : item,
                ),
              }));
              toast.error("Couldn't draft that plan — try again.");
            }
          }
        }
      } catch (e) {
        toast.error(e instanceof Error ? e.message : "Something went wrong");
        setSending(false);
      } finally {
        abortRef.current = null;
      }
      return kretoReplyText(assistantSoFar);
    },
    [text, sending, messages, surface, surfaceContext, conversationId, navigate],
  );

  const clearHistory = useCallback(async () => {
    if (!user) return;
    // One-click reset — no confirm dialog. Wipe local state immediately so
    // the next prompt starts fresh, then clean up the server copy in the
    // background.
    setMessages([]);
    setActionsByMsg({});
    setResultCardsByMsg({});
    setActivityByMsg({});
    setPlansByMsg({});
    setConversationId(undefined);
    toast.success("Chat reset — next prompt starts fresh");
    try {
      const { data: convo } = await supabase
        .from("ai_conversations")
        .select("id")
        .eq("user_id", user.id)
        .eq("title", "__copilot__")
        .maybeSingle();
      if (convo?.id) {
        await supabase.from("ai_messages").delete().eq("conversation_id", convo.id);
      }
    } catch (e) {
      console.warn("Background history wipe failed", e);
    }
  }, [user]);

  // ===== Thrive Voice (push-to-talk) =====
  const handleStartVoice = useCallback(async () => {
    if (recording || voiceBusy) return;
    try {
      stopPlayback();
      setSpeaking(false);
      await startRecording();
      setRecording(true);
      setRecordSec(0);
      recordTimerRef.current = window.setInterval(() => {
        setRecordSec((s) => {
          const next = s + 1;
          if (next >= 60) {
            // Hard cap a single utterance at 60s
            handleStopVoice();
          }
          return next;
        });
      }, 1000);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't access microphone");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [recording, voiceBusy]);

  const handleCancelVoice = useCallback(() => {
    cancelRecording();
    if (recordTimerRef.current) {
      clearInterval(recordTimerRef.current);
      recordTimerRef.current = null;
    }
    setRecording(false);
    setRecordSec(0);
  }, []);

  const handleStopVoice = useCallback(async () => {
    if (recordTimerRef.current) {
      clearInterval(recordTimerRef.current);
      recordTimerRef.current = null;
    }
    setRecording(false);
    setVoiceBusy(true);
    try {
      const result = await stopAndSend();
      if (result.ok === false) {
        if (result.code === "voice_daily_limit") {
          if (result.transcript) {
            setMessages((prev) => [...prev, { role: "user", content: `🎙️ ${result.transcript}` }]);
          }
          toast.error(
            result.tier === "free"
              ? "You've hit today's free voice limit (2 min/day). Upgrade for more."
              : "You've hit today's voice limit. Upgrade for more.",
            {
              action: { label: "Upgrade", onClick: () => navigate("/subscription") },
              duration: 8000,
            },
          );
        } else {
          toast.error(result.message);
        }
        return;
      }

      // Route the transcript through the SAME chat agent path so every tool
      // (find_talent, draft_quote, draft_invoice, start_video_call, memory…)
      // and every <action>/<plan> tag fires exactly like a typed message.
      const reply = await send(result.transcript);

      // Speak the assistant reply unless muted.
      if (reply && !voiceMuted) {
        setSpeaking(true);
        try {
          await synthesizeReply(reply);
          // SpeechSynthesis has no clean "ended" hook in fallback path; estimate.
          const ms = Math.max(1500, (reply.split(/\s+/).length / 3) * 1000);
          window.setTimeout(() => setSpeaking(false), ms);
        } catch {
          setSpeaking(false);
        }
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Voice turn failed");
    } finally {
      setVoiceBusy(false);
      setRecordSec(0);
    }
  }, [voiceMuted, navigate, send]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      if (recordTimerRef.current) clearInterval(recordTimerRef.current);
      cancelRecording();
      stopPlayback();
    };
  }, []);

  const toggleMute = useCallback(() => {
    setVoiceMuted((m) => {
      const next = !m;
      try { localStorage.setItem("thriveVoice:muted", next ? "1" : "0"); } catch { /* ignore */ }
      if (next) {
        stopPlayback();
        setSpeaking(false);
      }
      return next;
    });
  }, []);


  // If there's no user at all, don't mount anything (avoids flashing the drawer pre-auth).
  if (!user) return null;

  const quickPrompts = QUICK_PROMPTS_BY_SURFACE[surface] ?? QUICK_PROMPTS_BY_SURFACE.home!;
  const surfaceLabel = SURFACE_LABEL[surface];

  const onKretoPage = location.pathname.startsWith(ROUTES.kreto);
  const headerButton =
    "inline-flex h-8 w-8 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

  // One row: who this is and where it is looking, then the two ways out (the full page, or put it away).
  const chatHeader = (
    <div className="flex shrink-0 items-center gap-3 border-b border-border px-4 py-3">
      <KretoMark size="sm" state={sending || voiceBusy ? "active" : "idle"} />
      <div className="min-w-0 flex-1">
        <h2 className="text-[17px] font-bold leading-tight tracking-[-0.02em] text-foreground">
          <span className="k-gradient-text">{BRAND.agentName}.</span>
        </h2>
        <p className={cn(CARD_LABEL, "truncate")}>{BRAND.agentRole} · On {surfaceLabel}</p>
      </div>
      <div className="flex items-center gap-0.5">
        {!onKretoPage && (
          <button
            type="button"
            className={headerButton}
            onClick={() => { setOpen(false); navigate(ROUTES.kreto); }}
            aria-label="Open the full Kreto page"
            title="Open the full Kreto page"
          >
            <Maximize2 className="h-3.5 w-3.5" aria-hidden />
          </button>
        )}
        <button type="button" className={headerButton} onClick={() => setOpen(false)} aria-label="Close Kreto" title="Put Kreto away">
          <ChevronDown className="h-4 w-4" aria-hidden />
        </button>
      </div>
    </div>
  );

  const messagesArea = (
          <div
            ref={scrollRef}
            role="log"
            aria-label={`Conversation with ${BRAND.agentName}`}
            aria-busy={sending}
            className="min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain px-4 py-4"
          >
            {!historyLoaded && messages.length === 0 && (
              <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <KretopiaSpinner className="h-3 w-3" /> Loading your conversation…
              </div>
            )}
            {messages.length === 0 && historyLoaded && !sending && (
              <div className="flex min-h-full flex-col justify-center gap-4">
                <div>
                  <p className="text-sm font-semibold text-foreground">
                    {firstName ? `${firstName}, what should we work on?` : "What should we work on?"}
                  </p>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    {BRAND.agentName} knows your Passport, projects, money and events, and follows you across Kretopia. Anything that goes out waits for your approval.
                  </p>
                </div>
                <div className="grid grid-cols-1 gap-2">
                  {quickPrompts.map((p) => (
                    <button
                      key={p}
                      type="button"
                      onClick={() => send(p)}
                      disabled={sending}
                      className="btn-glass btn-glass-outline rounded-xl px-4 py-2.5 text-left text-sm font-medium"
                    >
                      {p}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => setCapsOpen(true)}
                  className="w-fit rounded-md text-xs font-semibold text-muted-foreground underline-offset-4 hover:text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  See everything {BRAND.agentName} can do
                </button>
              </div>
            )}

            {messages.map((m, i) => (
              <div key={i} className="space-y-2">
                <div
                  className={cn(
                    "w-fit rounded-2xl px-3.5 py-2 text-sm leading-relaxed text-foreground break-words",
                    m.role === "user"
                      ? "ml-auto max-w-[85%] rounded-br-sm border border-[hsl(var(--energy)/0.25)] bg-[hsl(var(--energy)/0.12)]"
                      : "mr-auto max-w-[92%] rounded-bl-sm border border-border bg-muted/40",
                  )}
                >
                  {m.role === "assistant" ? (
                    <div className="whitespace-pre-wrap">{kretoReplyText(stripHtml(extractActions(m.content).visible))}</div>
                  ) : (
                    <div className="whitespace-pre-wrap">{m.content}</div>
                  )}
                </div>
                {/* Visible activity rows so users can see what Kreto is doing before a card appears */}
                {m.role === "assistant" && activityByMsg[i]?.length ? (
                  <div className="space-y-1.5 max-w-[95%]">
                    {activityByMsg[i].map((item) => {
                      const Icon = item.status === "running" ? KretopiaSpinner : item.status === "failed" ? AlertCircle : CheckCircle2;
                      return (
                        <div
                          key={item.id}
                          className="flex items-start gap-2 rounded-xl border border-border bg-card px-3 py-2 text-xs"
                        >
                          <div className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary/10">
                            <Icon
                              className={cn(
                                "h-3.5 w-3.5",
                                item.status === "running" && "text-primary",
                                item.status === "done" && "text-primary",
                                item.status === "failed" && "text-destructive",
                              )}
                            />
                          </div>
                          <div className="min-w-0 flex-1">
                            <p className="font-semibold leading-snug text-foreground">{item.title}</p>
                            {item.body && (
                              <p className="mt-0.5 line-clamp-2 text-muted-foreground">{item.body}</p>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ) : null}
                {/* Approval cards for any actions this assistant turn proposed */}
                {m.role === "assistant" && actionsByMsg[i]?.length ? (
                  <div className="space-y-2 max-w-[95%]">
                    {actionsByMsg[i].map((action) => (
                      <AgentApprovalCard
                        key={action.id}
                        action={action}
                        compact
                        onResolved={(decision, execResult) => {
                          // Mark the local copy as resolved so the card hides itself.
                          setActionsByMsg((prev) => ({
                            ...prev,
                            [i]: (prev[i] ?? []).map((a) =>
                              a.id === action.id
                                ? {
                                    ...a,
                                    status:
                                      decision === "approved"
                                        ? "executed"
                                        : "rejected",
                                    result: execResult ?? a.result,
                                  }
                                : a,
                            ),
                          }));
                          // On approval, surface a tappable result card so the
                          // user can jump straight to the thing Thrive made.
                          if (decision === "approved") {
                            const card = resultCardForAction({
                              ...action,
                              status: "executed",
                              result: execResult ?? action.result,
                            } as OrchAction);
                            if (card) {
                              setResultCardsByMsg((prev) => ({
                                ...prev,
                                [i]: [...(prev[i] ?? []), card],
                              }));
                            }
                          }
                        }}
                      />
                    ))}
                  </div>
                ) : null}
                {/* Result cards for safe auto-runs (e.g. Sponsor Radar) */}
                {m.role === "assistant" && resultCardsByMsg[i]?.length ? (
                  <div className="space-y-2 max-w-[95%]">
                    {resultCardsByMsg[i].map((card) => (
                      <AgentResultCard key={card.id} card={card} compact onOpen={() => setOpen(false)} />
                    ))}
                  </div>
                ) : null}
                {/* Plan cards for multi-step plans this turn proposed */}
                {m.role === "assistant" && plansByMsg[i]?.length ? (
                  <div className="space-y-2 max-w-[95%]">
                    {plansByMsg[i].map((plan) => (
                      <CopilotPlanCard key={plan.id} plan={plan} />
                    ))}
                  </div>
                ) : null}
              </div>
            ))}

            {sending && messages[messages.length - 1]?.role === "user" && (
              <div className="mr-auto flex w-fit items-center gap-2 rounded-2xl rounded-bl-sm border border-border bg-muted/40 px-3.5 py-2 text-sm text-muted-foreground">
                <KretopiaSpinner className="h-3 w-3" />
                {BRAND.agentName} is thinking…
              </div>
            )}
            {voiceBusy && (
              <div className="mr-auto flex w-fit items-center gap-2 rounded-2xl rounded-bl-sm border border-border bg-muted/40 px-3.5 py-2 text-sm text-foreground">
                <KretoMark size="xs" state="pending" />
                Hearing you out…
              </div>
            )}
            {speaking && !voiceMuted && (
              <div className="mr-auto flex w-fit items-center gap-2 rounded-2xl rounded-bl-sm border border-border bg-muted/40 px-3.5 py-2 text-xs text-muted-foreground">
                <KretoMark size="xs" state="active" />
                Kreto is speaking…
                <button
                  type="button"
                  className="ml-1 font-semibold text-foreground underline underline-offset-2"
                  onClick={() => { stopPlayback(); setSpeaking(false); }}
                >
                  stop
                </button>
              </div>
            )}
          </div>
  );

  const composerArea = (
    <div className="shrink-0 border-t border-border px-3 pb-2.5 pt-2.5 transition-colors focus-within:border-[hsl(var(--energy)/0.45)] motion-reduce:transition-none">
      {recording ? (
        <div className="flex items-center gap-2 rounded-xl border border-destructive/40 bg-destructive/10 px-3 py-2">
          <KretoMark size="xs" state="recording" className="shrink-0" />
          <div className="min-w-0 flex-1 text-sm">
            <div className="font-medium text-foreground">Listening…</div>
            <div className="text-[11px] tabular-nums text-muted-foreground">
              {Math.floor(recordSec / 60)}:{(recordSec % 60).toString().padStart(2, "0")} · max 60s
            </div>
          </div>
          <Button variant="ghost" size="sm" className="h-9 px-3 text-muted-foreground" onClick={handleCancelVoice}>
            Cancel
          </Button>
          <Button
            size="sm"
            className="h-9 gap-1.5 bg-destructive px-3 text-destructive-foreground hover:bg-destructive/90"
            onClick={handleStopVoice}
          >
            <Square className="h-3.5 w-3.5 fill-current" /> Send
          </Button>
        </div>
      ) : (
        <form onSubmit={(e) => { e.preventDefault(); send(); }}>
          <textarea
            ref={inputRef}
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                send();
              }
            }}
            rows={2}
            placeholder={`Ask ${BRAND.agentName} anything…`}
            aria-label={`Message ${BRAND.agentName}`}
            className="max-h-32 w-full resize-none bg-transparent px-1 py-1.5 text-sm text-foreground outline-none placeholder:text-muted-foreground focus-visible:!outline-none focus-visible:!ring-0 focus-visible:!ring-offset-0 focus-visible:!shadow-none"
          />
          {/* One quiet control row, as on the Kreto page: talk, voice replies, what Kreto can do, start over, then Send. */}
          <div className="mt-1 flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              className={COMPOSER_CHIP}
              onClick={handleStartVoice}
              disabled={voiceBusy || sending}
              aria-label="Talk to Kreto"
              title="Tap to talk · 60s max"
            >
              {voiceBusy ? <KretopiaSpinner className="h-3.5 w-3.5" /> : <Mic className="h-3.5 w-3.5" aria-hidden />}
              Talk
            </button>
            <button
              type="button"
              className={cn(COMPOSER_CHIP, "w-7 justify-center px-0", voiceMuted && "text-muted-foreground")}
              onClick={toggleMute}
              aria-pressed={!voiceMuted}
              aria-label={voiceMuted ? "Unmute Kreto's voice" : "Mute Kreto's voice"}
              title={voiceMuted ? "Voice replies muted" : "Voice replies on"}
            >
              {voiceMuted ? <VolumeX className="h-3.5 w-3.5" aria-hidden /> : <Volume2 className="h-3.5 w-3.5" aria-hidden />}
            </button>
            <button
              type="button"
              className={cn(COMPOSER_CHIP, "w-7 justify-center px-0")}
              onClick={() => setCapsOpen(true)}
              aria-label="What can Kreto do?"
              title="What Kreto can do"
            >
              <Compass className="h-3.5 w-3.5" aria-hidden />
            </button>
            {messages.length > 0 && (
              <button
                type="button"
                className={cn(COMPOSER_CHIP, "w-7 justify-center px-0")}
                onClick={clearHistory}
                aria-label="Reset chat memory"
                title="Start over — the next message starts fresh"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden />
              </button>
            )}
            <button
              type="submit"
              disabled={!text.trim() || sending}
              className="btn-glass btn-glass-primary ml-auto flex h-8 w-8 shrink-0 items-center justify-center rounded-full disabled:opacity-40"
              aria-label="Send"
            >
              {sending ? <KretopiaSpinner className="h-4 w-4" /> : <ArrowUp className="h-4 w-4" aria-hidden />}
            </button>
          </div>
        </form>
      )}
      {!recording && messages.length === 0 && historyLoaded && (
        <p className="mt-2 text-[10px] text-muted-foreground">Voice: 2 min a day on Free · 15 on Creator · 60 on Creator+</p>
      )}
    </div>
  );

  const panelStyle: CSSProperties | undefined = anchor
    ? { right: anchor.right, bottom: anchor.bottom, height: anchor.height }
    : undefined;

  return (
    <>
      {/* Entry point: the KretoLauncher mascot. Kreto opens as one floating card above it at every size: the Kreto page
          in miniature (same card frame as Scout, same bubbles, same quiet composer row), never a sheet over the mascot. */}
      {open && (
        <div
          ref={panelRef}
          role="dialog"
          aria-label="Kreto chat"
          data-testid="kreto-mini"
          className={cn(
            "fixed bottom-4 right-3 z-40 h-[min(36rem,calc(100dvh-5.5rem))] w-[min(26rem,calc(100vw-1.5rem))] origin-bottom-right",
            "animate-in fade-in zoom-in-95 slide-in-from-bottom-2 duration-200 motion-reduce:animate-none",
          )}
          style={panelStyle}
        >
          <div className={cn("relative z-[1] flex h-full flex-col overflow-hidden border border-border bg-card text-card-foreground", CARD_RADIUS, CARD_SHADOW)}>
            {chatHeader}
            {messagesArea}
            {composerArea}
          </div>
          {anchor?.pointer != null && (
            <span
              aria-hidden
              data-testid="kreto-mini-pointer"
              className="absolute -bottom-[7px] z-[2] h-3.5 w-3.5 rotate-45 rounded-[3px] border-b border-r border-border bg-card"
              style={{ right: anchor.pointer }}
            />
          )}
        </div>
      )}

      <CopilotCapabilities
        open={capsOpen}
        onOpenChange={setCapsOpen}
        onPick={(prompt) => {
          setOpen(true);
          setTimeout(() => send(prompt), 60);
        }}
      />
    </>
  );
};
