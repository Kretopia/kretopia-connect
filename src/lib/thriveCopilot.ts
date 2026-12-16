// Thrive Copilot — unified chat client.
// Talks to the upgraded `thrive-ai-chat` edge function with surface awareness
// + cross-surface persisted memory. Used by ThriveAgentFab everywhere.
//
// The edge function persists turns server-side when persist=true, so the
// client only needs to send the latest user message — server hydrates the
// rest from ai_messages.

import { ROUTES } from "@/lib/routes";
import type { OrchAction } from "@/lib/agentOrchestrator";
import { supabase } from "@/integrations/supabase/client";
import { describeKretoNetworkFailure } from "@/lib/importFailure";

export type CopilotSurface =
  | "desk"
  | "pay"
  | "match"
  | "gigs"
  | "home"
  | "profile"
  | "credit"
  | "event";

/** One outcome under a reply, shown as a status chip and plain words. `info` has no chip (a plan, nothing to do). */
export interface KretoActionNote {
  tone: "done" | "failed" | "unknown" | "blocked" | "dismissed" | "info";
  title: string;
  detail?: string;
}

import type { CopilotPlan } from "@/components/agent/CopilotPlanCard";

export interface CopilotMessage {
  id?: string;
  role: "user" | "assistant";
  content: string;
  attachments?: ParsedAttachment[];
  /** The Kreto model and effort that answered (e.g. "Kreto Forge · Balanced"), from the server's response. */
  kreto?: string;
  /** Live replies only: the Kretopia data the reply drew on, e.g. "Projects, Money, 3 memories". */
  sources?: string;
  /** Live replies only: actions this reply proposed, waiting for the person's approval. */
  actions?: OrchAction[];
  /** Live replies only: what happened to this reply's actions (done, blocked, didn't go through). */
  notes?: KretoActionNote[];
  /** Live replies only: actions still being prepared. */
  preparing?: number;
  /** Live replies only: multi-step plans this reply proposed, each reviewed on its own card before anything runs. */
  plans?: CopilotPlan[];
}

/** What the server says about the reply it is streaming: the Kreto model and effort that ran. Never the model behind them. */
export interface KretoRouteInfo {
  profile: string;
  effort: number;
  /** Auto would have liked a higher effort: offered, never taken. */
  suggestEffort: number | null;
  /** A plain line when the route differs from what was asked (e.g. a tier that is not switched on yet). */
  notice: string | null;
  /** Share of what is left today that this request reserved, when the server could measure it. */
  sharePct: number | null;
  /** What the reply drew on (sections seen in detail, memories used, the project's facts). Null when the server sent none. */
  sources: KretoSources | null;
}

export interface KretoSources {
  sections: string[];
  memories: number;
  projectFacts: boolean;
}

/** Parses X-Kreto-Context ("projects,money,memory:3,project-facts"). Unknown tokens are ignored. */
export function parseKretoSources(raw: string | null): KretoSources | null {
  if (!raw) return null;
  const out: KretoSources = { sections: [], memories: 0, projectFacts: false };
  for (const token of raw.split(",").map((t) => t.trim()).filter(Boolean)) {
    if (token === "project-facts") out.projectFacts = true;
    else if (/^memory:\d+$/.test(token)) out.memories = Number(token.slice(7));
    else if (/^[a-z]+$/.test(token)) out.sections.push(token);
  }
  return out;
}

/** The server would rather ask first: this request needs a large share of what is left. */
export interface KretoConfirmRequest {
  message: string;
  sharePct: number | null;
  basis: "today" | "week";
}

/** Reads the Kreto route headers of a chat response (exposed by thrive-ai-chat). Null when the server sent none. */
export function readKretoRoute(headers: Headers): KretoRouteInfo | null {
  const profile = headers.get("X-Kreto-Profile");
  if (!profile) return null;
  const num = (v: string | null) => (v && /^\d+$/.test(v) ? Number(v) : null);
  let notice: string | null = null;
  try {
    const raw = headers.get("X-Kreto-Notice");
    notice = raw ? decodeURIComponent(raw) : null;
  } catch {
    notice = null;
  }
  return {
    profile,
    effort: num(headers.get("X-Kreto-Effort")) ?? 2,
    suggestEffort: num(headers.get("X-Kreto-Suggest-Effort")),
    notice,
    sharePct: num(headers.get("X-Kreto-Share")),
    sources: parseKretoSources(headers.get("X-Kreto-Context")),
  };
}

/** An attachment already parsed server-side — only the extracted text is
 *  ever sent with a chat message, never the raw file. */
export interface ParsedAttachment {
  id: string;
  name: string;
  text: string;
  expires_at?: string;
  expired?: boolean;
}

// Cloud control plane only; production profiles, conversations, and auth remain legacy.
const CHAT_URL = "https://czpucbhnmcudggydwxlg.supabase.co/functions/v1/kreto-resources";
const CLOUD_PUBLIC_KEY = "sb_publishable_ssXNn-GlHaO9CYIjNj_URg_jQFG1Vep";

async function kretoResource(payload: Record<string, unknown>): Promise<any> {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) throw new Error("Please sign in again to use Kreto.");
  const response = await fetch(CHAT_URL, { method: "POST", headers: { "Content-Type": "application/json", apikey: CLOUD_PUBLIC_KEY, Authorization: `Bearer ${session.access_token}` }, body: JSON.stringify(payload) });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error ?? "Kreto is temporarily unavailable.");
  return result;
}

export const deleteKretoAttachment = (id: string) => kretoResource({ mode: "delete", id });
export async function openKretoAttachment(id: string): Promise<void> {
  const { url } = await kretoResource({ mode: "open", id });
  if (typeof url !== "string") throw new Error("Original unavailable.");
  const link = document.createElement("a");
  link.href = url;
  link.rel = "noopener noreferrer";
  link.target = "_blank";
  link.click();
}

/**
 * Where the time went on the last Kreto message, in ms from the moment the request left: until the server answered (headers) and until the
 * first word arrived. Read it in the console as `window.__kretoTiming`, next to the server's own phases in DevTools > Network > Timing
 * (Server-Timing). Durations only: nothing of the message is kept.
 */
export interface KretoTiming { headersMs: number | null; firstTokenMs: number | null; serverTiming: string | null }
let lastTiming: KretoTiming = { headersMs: null, firstTokenMs: null, serverTiming: null };
export const lastKretoTiming = (): KretoTiming => lastTiming;
const publishTiming = (t: KretoTiming) => {
  lastTiming = t;
  if (typeof window !== "undefined") (window as unknown as { __kretoTiming?: KretoTiming }).__kretoTiming = t;
};

interface StreamCopilotArgs {
  /** Latest turn(s) the client wants the model to see. Server hydrates prior history. */
  messages: CopilotMessage[];
  surface: CopilotSurface;
  surfaceContext?: Record<string, unknown>;
  /** Pin to a specific thread; omit to use the user's canonical Thrive Copilot thread. */
  conversationId?: string;
  onDelta: (text: string) => void;
  onConversationId?: (id: string) => void;
  onDone: () => void;
  onError: (err: string) => void;
  signal?: AbortSignal;
  /** Parsed attachment text to ground the reply on (max 3). */
  attachments?: ParsedAttachment[];
  /** Kreto model ("auto" or a profile id) and effort (1-4). Omitted: Auto, Balanced. */
  profile?: string;
  effort?: number;
  /** This caller can show an estimate and ask before a big request (then onNeedsConfirm is called instead of onError). */
  confirmSupported?: boolean;
  /** The person confirmed the estimate. */
  confirmEstimate?: boolean;
  onRoute?: (route: KretoRouteInfo) => void;
  onNeedsConfirm?: (request: KretoConfirmRequest) => void;
  /** What Kreto may see: "auto" or a list of sections (passport, projects, money, events). Omitted: everything, as before. */
  context?: "auto" | string[];
  /** false: Kreto neither uses nor learns from memory for this message. */
  memory?: boolean;
}

/**
 * Stream a Copilot reply. Server persists both the user's latest message
 * AND the assistant's full reply to ai_messages — so the next call from
 * any other surface picks up the conversation seamlessly.
 */
export async function streamCopilot({
  messages,
  surface,
  surfaceContext,
  conversationId,
  onDelta,
  onConversationId,
  onDone,
  onError,
  signal,
  attachments,
  profile,
  effort,
  confirmSupported,
  confirmEstimate,
  context,
  memory,
  onRoute,
  onNeedsConfirm,
}: StreamCopilotArgs) {
  const { data: { session } } = await supabase.auth.getSession();
  const token = session?.access_token;
  if (!token) {
    onError("Please sign in to chat with Kreto.");
    return;
  }
  // Global/desk callers may omit a conversation; resolve the existing legacy
  // primary thread without creating a second canonical history.
  if (!conversationId) {
    conversationId = (await resolvePrimaryThread(session.user.id)) ?? undefined;
    if (!conversationId) { onError("Could not open your conversation. Your draft is kept."); return; }
  }
  const sentAt = typeof performance !== "undefined" ? performance.now() : Date.now();
  const since = () => (typeof performance !== "undefined" ? performance.now() : Date.now()) - sentAt;
  publishTiming({ headersMs: null, firstTokenMs: null, serverTiming: null });

  let resp: Response;
  try {
    resp = await fetch(CHAT_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
        apikey: CLOUD_PUBLIC_KEY,
      },
      body: JSON.stringify({
        mode: "chat",
        messages,
        surface,
        surface_context: surfaceContext,
        conversation_id: conversationId,
        persist: true,
        attachments: attachments?.map(a => ({ id: a.id })),
        ...(profile ? { profile } : {}),
        ...(effort ? { effort } : {}),
        ...(confirmSupported && onNeedsConfirm ? { confirm_supported: true } : {}),
        ...(confirmEstimate ? { confirm_estimate: true } : {}),
        ...(context ? { context } : {}),
        ...(memory === false ? { memory: false } : {}),
      }),
      signal,
    });
  } catch (e) {
    // A request that never got an answer: Safari says "Load failed", which tells nobody what to do.
    onError(describeKretoNetworkFailure(e));
    return;
  }

  publishTiming({ headersMs: Math.round(since()), firstTokenMs: null, serverTiming: resp.headers.get("Server-Timing") });

  // Bump daily Copilot streak (fire-and-forget)
  supabase.rpc("bump_streak", { _streak_type: "copilot" }).then(() => {}, () => {});

  // Capture the canonical thread id from response headers
  const returnedConvId = resp.headers.get("X-Copilot-Conversation-Id");
  if (returnedConvId && onConversationId) onConversationId(returnedConvId);

  if (!resp.ok) {
    const data: any = await resp.json().catch(() => ({}));
    if (resp.status === 409 && data?.code === "KRETO_CONFIRM" && onNeedsConfirm) {
      // Not an error: the server would rather ask before a big request. Nothing was counted, saved or reserved.
      onNeedsConfirm({ message: String(data.error ?? "This needs a large share of what's left. Run it?"), sharePct: typeof data?.estimate?.share_pct === "number" ? data.estimate.share_pct : null, basis: data?.basis === "week" ? "week" : "today" });
    } else if ((resp.status === 429 && data?.code === "KRETO_ALLOWANCE_INSUFFICIENT") || (resp.status === 400 && data?.code === "KRETO_PROFILE_UNAVAILABLE")) {
      // The server's own words: what does not fit or is not available, and what to do instead.
      onError(String(data.error));
    } else if (resp.status === 429 && data?.code === "AI_ALLOWANCE_EXHAUSTED") {
      // Personal allowance: what was used, when it resets.
      onError(`You've used today's ${data.used}/${data.cap} for this. Resets at midnight UTC.`);
    } else if (resp.status === 429 && data?.code === "AI_BUDGET_EXHAUSTED") {
      // Shared daily limit: same honesty, different wording — temporary, not personal.
      onError("Kreto has reached today's limit for everyone. Your draft is kept. It comes back at midnight UTC.");
    } else if (resp.status === 429 && data?.code === "COPILOT_DAILY_LIMIT") {
      onError(typeof data?.error === "string" && data.error ? data.error : `You've used today's ${data.used} of ${data.cap} Kreto messages. They come back at midnight UTC.`);
    } else if (resp.status === 429) {
      onError("Slow down a sec — too many requests. Try again in a moment.");
    } else if (resp.status === 402) {
      onError("Kreto can't answer right now. Your draft is kept. Try again later.");
    } else {
      onError(data?.error || `Request failed (${resp.status})`);
    }
    return;
  }
  // Which Kreto model and effort answered (never the model behind them).
  const route = readKretoRoute(resp.headers);
  if (route && onRoute) onRoute(route);

  if (!resp.body) {
    onError("No response stream");
    return;
  }

  const reader = resp.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let streamDone = false;
  let received = false;

  try {
    while (!streamDone) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      let idx: number;
      while ((idx = buffer.indexOf("\n")) !== -1) {
        let line = buffer.slice(0, idx);
        buffer = buffer.slice(idx + 1);
        if (line.endsWith("\r")) line = line.slice(0, -1);
        if (line.startsWith(":") || line.trim() === "") continue;
        if (!line.startsWith("data: ")) continue;
        const json = line.slice(6).trim();
        if (json === "[DONE]") {
          streamDone = true;
          break;
        }
        try {
          const parsed = JSON.parse(json);
          const c = parsed.choices?.[0]?.delta?.content as string | undefined;
          if (c) {
            if (!received) publishTiming({ ...lastTiming, firstTokenMs: Math.round(since()) });
            received = true;
            onDelta(c);
          }
        } catch {
          buffer = line + "\n" + buffer;
          break;
        }
      }
    }
  } catch (e) {
    // The connection dropped while the reply was arriving. A user's own Stop is an AbortError and is theirs to handle.
    if (signal?.aborted || (e instanceof DOMException && e.name === "AbortError")) throw e;
    // The server saved the person's message before it answered, so say what is true: the question is kept, the reply is not complete.
    onError(received
      ? "The reply was interrupted before it finished. Your message is saved: try again to get the full answer."
      : describeKretoNetworkFailure(e));
    return;
  }

  onDone();
}

// ---------------------------------------------------------------------
// Kreto conversation sessions — list/create/rename/archive/delete, and
// load a SPECIFIC conversation's messages (as opposed to loadCopilotHistory
// below, which always resolves the one hidden cross-surface '__copilot__'
// thread ThriveAgentFab uses). These are additive; nothing above is
// changed, so ThriveAgentFab's existing single-thread behavior is
// untouched.
//
// ai_conversations/ai_messages RLS (20260211172225) already scopes every
// row to auth.uid() = user_id for SELECT/INSERT/UPDATE/DELETE, so all of
// these are safe as plain client-side queries — no RPC needed.
// ---------------------------------------------------------------------

export interface CopilotConversationSummary {
  id: string;
  title: string;
  updated_at: string;
  /** True for the one hidden cross-surface thread ThriveAgentFab also
   *  writes to — pinned first, not renamable/archivable/deletable here so
   *  renaming it can't silently fork history between this page and the
   *  global Copilot (which looks it up by the exact title '__copilot__'). */
  isPrimary: boolean;
}

const PRIMARY_THREAD_TITLE = "__copilot__";

// The shared thread's id is looked up (and created once) per person; the answer does not change, so it is asked for once per page load, and can be
// asked ahead of the first message (warmPrimaryThread) so the first word never waits on it.
const primaryThreads = new Map<string, Promise<string | null>>();
export function resolvePrimaryThread(userId: string): Promise<string | null> {
  const cached = primaryThreads.get(userId);
  if (cached) return cached;
  const pending = (async () => {
    const { data: existing } = await supabase.from("ai_conversations").select("id").eq("user_id", userId).eq("title", PRIMARY_THREAD_TITLE).maybeSingle();
    if (existing?.id) return existing.id as string;
    const { data: created } = await supabase.from("ai_conversations").insert({ user_id: userId, title: PRIMARY_THREAD_TITLE }).select("id").single();
    return (created?.id as string | undefined) ?? null;
  })().then(
    (id) => { if (!id) primaryThreads.delete(userId); return id; },
    () => { primaryThreads.delete(userId); return null; },
  );
  primaryThreads.set(userId, pending);
  return pending;
}
/** Ask for the shared thread ahead of the first message (when Kreto opens). Never throws. */
export function warmPrimaryThread(userId: string | undefined): void {
  if (userId) void resolvePrimaryThread(userId);
}
const PRIMARY_THREAD_LABEL = "Kreto (main)";

export async function listConversations(): Promise<CopilotConversationSummary[]> {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return [];

  const { data, error } = await supabase
    .from("ai_conversations")
    .select("id, title, updated_at")
    .eq("user_id", user.id)
    .is("archived_at", null)
    .order("updated_at", { ascending: false })
    .limit(50);
  if (error || !data) return [];

  const mapped = data.map((c: { id: string; title: string; updated_at: string }) => ({
    id: c.id,
    title: c.title === PRIMARY_THREAD_TITLE ? PRIMARY_THREAD_LABEL : c.title,
    updated_at: c.updated_at,
    isPrimary: c.title === PRIMARY_THREAD_TITLE,
  }));
  // Pin the shared cross-surface thread first; everything else stays in the
  // already-fetched updated_at desc order.
  mapped.sort((a, b) => (a.isPrimary === b.isPrimary ? 0 : a.isPrimary ? -1 : 1));
  return mapped;
}

/** Create a new, empty conversation. Call this lazily — only once the user
 *  actually sends a first message — so navigating to "New conversation"
 *  and changing your mind never leaves an abandoned empty row behind. */
export async function createConversation(): Promise<string | null> {
  // The signed-in person is already in the local session: asking the auth server again (getUser) was a network round trip before the first word.
  const { data: { session } } = await supabase.auth.getSession();
  const user = session?.user;
  if (!user) return null;
  const { data, error } = await supabase
    .from("ai_conversations")
    .insert({ user_id: user.id })
    .select("id")
    .single();
  if (error || !data) return null;
  return data.id;
}

export async function renameConversation(conversationId: string, title: string): Promise<boolean> {
  const trimmed = title.trim().slice(0, 120);
  if (!trimmed) return false;
  const { error } = await supabase
    .from("ai_conversations")
    .update({ title: trimmed })
    .eq("id", conversationId);
  return !error;
}

export async function archiveConversation(conversationId: string): Promise<boolean> {
  // archived_at isn't in the generated types yet — it ships in
  // 20260905130000_kreto_conversation_sessions.sql, applied alongside this
  // feature; types.ts regenerates once that migration runs.
  const { error } = await supabase
    .from("ai_conversations")
    .update({ archived_at: new Date().toISOString() } as never)
    .eq("id", conversationId);
  return !error;
}

/** Deletes the conversation and, via ON DELETE CASCADE, every message in it. */
export async function deleteConversation(conversationId: string): Promise<boolean> {
  try { await kretoResource({ mode: "delete_conversation", conversation_id: conversationId }); } catch { return false; }
  const { error } = await supabase
    .from("ai_conversations")
    .delete()
    .eq("id", conversationId);
  return !error;
}

/** Load a specific conversation's messages (any conversation the caller owns —
 *  RLS enforces that), most-recent 60 turns, chronological order. */
export async function loadConversationMessages(conversationId: string): Promise<CopilotMessage[]> {
  const { data, error } = await supabase
    .from("ai_messages")
    .select("id, role, content, created_at")
    .eq("conversation_id", conversationId)
    .order("created_at", { ascending: false })
    .limit(60);
  if (error || !data) return [];
  const references = await kretoResource({ mode: "list", conversation_id: conversationId }).catch(() => ({ attachments: [] }));
  return [...data].reverse().map((r: { id: string; role: string; content: string }) => ({
    id: r.id,
    role: r.role as "user" | "assistant",
    content: r.content,
    attachments: (references.attachments ?? []).filter((a: { message_id: string }) => a.message_id === r.id).map((a: ParsedAttachment) => ({ ...a, text: "" })),
  }));
}

/** Load the canonical Copilot thread's messages so a fresh open shows full history. */
export async function loadCopilotHistory(): Promise<CopilotMessage[]> {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return [];

  const { data: convo } = await supabase
    .from("ai_conversations")
    .select("id")
    .eq("user_id", user.id)
    .eq("title", "__copilot__")
    .maybeSingle();
  if (!convo?.id) return [];

  const { data: rows } = await supabase
    .from("ai_messages")
    .select("role, content, created_at")
    .eq("conversation_id", convo.id)
    .order("created_at", { ascending: false })
    .limit(60);
  return [...(rows ?? [])].reverse().map((r: { role: string; content: string }) => ({
    role: r.role as "user" | "assistant",
    content: r.content,
  }));
}

/** Best-effort surface inference from current pathname. */
export function inferSurface(pathname: string): CopilotSurface {
  if (pathname.startsWith(ROUTES.studio)) return "desk";
  if (pathname.startsWith(ROUTES.krepay) || pathname.startsWith("/pay") || pathname.startsWith("/accounting")) return "pay";
  if (pathname.startsWith(ROUTES.stages) || pathname.startsWith("/match")) return "match";
  if (pathname.startsWith("/opportunities") || pathname.startsWith("/gigs")) return "gigs";
  if (pathname.startsWith("/profile")) return "profile";
  if (pathname.startsWith("/event") || pathname.startsWith("/sessions")) return "event";
  if (pathname.startsWith("/credits") || pathname.startsWith("/icdb")) return "credit";
  return "home";
}

export const SURFACE_LABEL: Record<CopilotSurface, string> = {
  desk: "Studios",
  pay: "KrePay",
  match: "Match",
  gigs: "Gigs",
  home: "Home",
  profile: "Profile",
  credit: "Credits",
  event: "Events",
};

/**
 * Pull <action>{...}</action> and <plan>{...}</plan> tags out of an assistant message.
 * Returns the cleaned visible text + parsed action/plan payloads.
 */
const ACTION_TAG_RE = /<action>\s*([\s\S]*?)\s*<\/action>/g;
const PLAN_TAG_RE = /<plan>\s*([\s\S]*?)\s*<\/plan>/g;

export interface ParsedAction {
  intent: string;
  surface?: string;
  [k: string]: unknown;
}

export interface ParsedPlan {
  goal: string;
  surface?: string;
}

export function extractActions(raw: string): {
  visible: string;
  actions: ParsedAction[];
  plans: ParsedPlan[];
} {
  const actions: ParsedAction[] = [];
  const plans: ParsedPlan[] = [];
  let visible = raw
    .replace(ACTION_TAG_RE, (_, json) => {
      try {
        const parsed = JSON.parse(json);
        if (parsed && typeof parsed.intent === "string") actions.push(parsed);
      } catch { /* ignore */ }
      return "";
    })
    .replace(PLAN_TAG_RE, (_, json) => {
      try {
        const parsed = JSON.parse(json);
        if (parsed && typeof parsed.goal === "string") plans.push(parsed);
      } catch { /* ignore */ }
      return "";
    });
  visible = visible.replace(/\n{3,}/g, "\n\n").trim();
  return { visible, actions, plans };
}

// ---------------------------------------------------------------------
// Credit-gated side modes on thrive-ai-chat: autocomplete, attachment
// parsing, and the quota overview. Each has its own allowance; all share
// the global daily envelope.
// ---------------------------------------------------------------------

/**
 * Ghost-text completion for the composer. Silent failure by design: any
 * problem (network, gate, timeout) resolves to "" and never surfaces UI.
 */
export async function autocompleteKreto(prefix: string, signal?: AbortSignal): Promise<string> {
  const { data: { session } } = await supabase.auth.getSession();
  const token = session?.access_token;
  if (!token) return "";
  try {
    const resp = await fetch(CHAT_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}`, apikey: CLOUD_PUBLIC_KEY },
      body: JSON.stringify({ mode: "autocomplete", prefix: prefix.slice(-600) }),
      signal,
    });
    if (!resp.ok) return "";
    const j = await resp.json().catch(() => ({}));
    return typeof j?.suggestion === "string" ? j.suggestion : "";
  } catch {
    return "";
  }
}

/** Read a File as base64 (without the data: URL prefix). */
function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error(`Could not read ${file.name}.`));
    reader.onload = () => {
      const url = String(reader.result ?? "");
      resolve(url.slice(url.indexOf(",") + 1));
    };
    reader.readAsDataURL(file);
  });
}

/**
 * Extract text from a PDF, image or plain-text file, server-side. Charged
 * (attachment_parse) at upload, not at send. Throws an Error with a
 * user-facing message on failure — the caller keeps the chip and offers retry.
 */
export async function parseKretoAttachment(file: File, signal?: AbortSignal): Promise<ParsedAttachment> {
  const { data: { session } } = await supabase.auth.getSession();
  const token = session?.access_token;
  if (!token) throw new Error("Sign in to attach files.");
  if (file.size > 10 * 1024 * 1024) throw new Error(`${file.name} is over 10MB.`);
  const data_base64 = await fileToBase64(file);
  const resp = await fetch(CHAT_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}`, apikey: CLOUD_PUBLIC_KEY },
    body: JSON.stringify({
      mode: "parse_attachment",
      attachment: { name: file.name, mime: file.type || "application/octet-stream", data_base64 },
    }),
    signal,
  });
  const j = await resp.json().catch(() => ({}));
  if (!resp.ok) throw new Error(typeof j?.error === "string" ? j.error : `Could not read ${file.name}.`);
  return { id: j.id, name: file.name, text: String(j.text ?? ""), expires_at: j.expires_at };
}

export interface AiCreditOverview {
  envelope: {
    day: string;
    credits_used: number;
    credits_cap: number;
    credits_reserved: number;
    denials_allowance: number;
    denials_budget: number;
  };
  features: Array<{ feature: string; used: number; reserved: number; credits_used: number }>;
  mine: Array<{ feature: string; used: number; cap: number; reserved: number }>;
}

/** Today's credit picture: global envelope, per-feature totals, and the
 *  caller's own usage. Read-only RPC; null when signed out or unavailable. */
export async function loadAiCreditOverview(): Promise<AiCreditOverview | null> {
  try { return await kretoResource({ mode: "overview" }) as AiCreditOverview; } catch { return null; }
}
