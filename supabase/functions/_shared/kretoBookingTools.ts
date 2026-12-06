// What Kreto's two booking tools say, built from a professional's own booking data. Pure and dependency-free so a test can run it without Deno.
// Nothing here sends, changes or confirms anything: the summary only counts and names, and a reply is a DRAFT the professional reads, edits and
// sends themselves. A client's email address, phone number and private notes are never read into either; a client is named by first name only.

export type DraftIntent = "quote_followup" | "payment_reminder" | "reschedule";
export const DRAFT_INTENTS: readonly DraftIntent[] = ["quote_followup", "payment_reminder", "reschedule"];

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (v: unknown): v is string => typeof v === "string" && UUID_RE.test(v);

/** The tools this endpoint serves. Any other name (a locked one included) is refused by the caller, never run. */
export const SERVED_TOOLS: ReadonlySet<string> = new Set(["booking_attention_summary", "booking_draft_client_reply"]);

/** `Dewi Sari` -> `Dewi`. A single word is kept; anything empty becomes "there" so a draft never starts with a blank. */
export function firstName(full: unknown): string {
  const word = typeof full === "string" ? full.trim().split(/\s+/)[0] ?? "" : "";
  const clean = word.replace(/[^\p{L}\p{M}'’-]/gu, "").slice(0, 40);
  return clean || "there";
}

const rupiah = (n: unknown) => typeof n === "number" && Number.isFinite(n) ? "Rp " + Math.round(n).toLocaleString("id-ID") : "";

function when(iso: unknown, zone: unknown): string {
  if (typeof iso !== "string") return "";
  const d = new Date(iso);
  if (!Number.isFinite(d.getTime())) return "";
  const timeZone = typeof zone === "string" && zone ? zone : "Asia/Makassar";
  try {
    return new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit", hour12: false, timeZone }).format(d);
  } catch {
    return d.toISOString();
  }
}

type Row = Record<string, unknown>;
const rows = (v: unknown): Row[] => Array.isArray(v) ? v.filter((x): x is Row => !!x && typeof x === "object") : [];

export interface AttentionItem { kind: "enquiry" | "waiting_for_client" | "payment_to_check" | "payment_exception" | "upcoming" | "to_close"; project_id: string | null; title: string; client: string }
export interface AttentionSummary { counts: Record<string, number>; items: AttentionItem[]; text: string }

const KINDS: Array<[string, AttentionItem["kind"], string, string]> = [
  ["claims", "payment_to_check", "payment to check", "payments to check"],
  ["exceptions", "payment_exception", "payment that needs a decision", "payments that need a decision"],
  ["enquiries", "enquiry", "enquiry to answer", "enquiries to answer"],
  ["to_close", "to_close", "finished session to close", "finished sessions to close"],
  ["awaiting_client", "waiting_for_client", "booking waiting for the client", "bookings waiting for the client"],
  ["upcoming", "upcoming", "upcoming session", "upcoming sessions"],
];

/** Counts, plus up to five of the most pressing items with titles and first names. The inbox from `booking_owner_inbox` is the only input. */
export function summariseAttention(inbox: unknown): AttentionSummary {
  const src = (inbox && typeof inbox === "object" ? inbox : {}) as Row;
  const counts: Record<string, number> = {};
  const items: AttentionItem[] = [];
  const parts: string[] = [];
  for (const [key, kind, one, many] of KINDS) {
    const list = rows(src[key]);
    counts[kind] = list.length;
    if (list.length) parts.push(`${list.length} ${list.length === 1 ? one : many}`);
    for (const r of list) {
      if (items.length >= 5) break;
      items.push({ kind, project_id: isUuid(r.project_id) ? r.project_id : null, title: typeof r.title === "string" ? r.title.slice(0, 120) : "Booking", client: firstName(r.client_name) });
    }
  }
  const text = parts.length ? `You have ${parts.join(", ")}.` : "Nothing needs your attention right now.";
  return { counts, items, text };
}

export type DraftResult = { ok: true; intent: DraftIntent; to: string; subject: string; body: string; note: string } | { ok: false; reason: "no_open_quote" | "no_open_payment" | "no_session" | "bad_intent" | "not_found" };

/** A short, plain reply for one booking. Built from the project the professional owns; nothing leaves the workspace and nothing is sent. */
export function draftClientReply(detail: unknown, intent: unknown): DraftResult {
  if (typeof intent !== "string" || !(DRAFT_INTENTS as readonly string[]).includes(intent)) return { ok: false, reason: "bad_intent" };
  const which = intent as DraftIntent;
  const d = (detail && typeof detail === "object" ? detail : null) as Row | null;
  const project = (d?.project && typeof d.project === "object" ? d.project : null) as Row | null;
  if (!project) return { ok: false, reason: "not_found" };
  const name = firstName((d?.client as Row | undefined)?.name);
  const title = typeof project.title === "string" ? project.title.slice(0, 120) : "your booking";
  const note = "This is a draft. Nothing was sent.";
  const sign = "\n\nThank you!";

  if (which === "quote_followup") {
    const quote = rows(d?.quotes).filter((q) => q.status === "sent").pop();
    if (!quote) return { ok: false, reason: "no_open_quote" };
    const until = when(quote.valid_until, "Asia/Makassar");
    const amount = rupiah(quote.amount_idr);
    return { ok: true, intent: which, to: name, subject: `Your quote for ${title}`, note,
      body: `Hi ${name},\n\nJust checking in on the quote I sent for ${title}${amount ? ` (${amount})` : ""}. ${until ? `It is open until ${until}. ` : ""}If you'd like to go ahead, you can accept it from your booking page, and I'm happy to answer any questions first.${sign}` };
  }
  if (which === "payment_reminder") {
    const open = rows(d?.requests).find((r) => r.status === "DUE");
    if (!open) return { ok: false, reason: "no_open_payment" };
    const amount = rupiah(open.amount_idr);
    const due = when(open.due_at, "Asia/Makassar");
    const kind = open.kind === "deposit" ? "deposit" : open.kind === "balance" ? "balance" : "payment";
    return { ok: true, intent: which, to: name, subject: `Your ${kind} for ${title}`, note,
      body: `Hi ${name},\n\nA small reminder about the ${kind}${amount ? ` of ${amount}` : ""} for ${title}${due ? `, due ${due}` : ""}. The payment details are on your booking page. Once you've paid, use "I have paid" there and I'll check my account and confirm.${sign}` };
  }
  const session = rows(d?.sessions).find((s) => s.status === "HELD" || s.status === "CONFIRMED");
  if (!session) return { ok: false, reason: "no_session" };
  const at = when(session.start_at, session.time_zone);
  return { ok: true, intent: which, to: name, subject: `Changing the time for ${title}`, note,
    body: `Hi ${name},\n\nI need to move your session${at ? ` on ${at}` : ""} for ${title}. I'm sorry for the change. You can choose a new time from your booking page, or reply with what suits you and I'll find a slot.${sign}` };
}
