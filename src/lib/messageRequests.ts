import { supabase } from "@/integrations/supabase/client";
import { answerConnectionRequest, readConnectionState } from "@/lib/connectionRequests";

/** A message from someone the viewer is not connected with: one per sender, their latest. */
export interface MessageRequest {
  senderId: string;
  content: string;
  /** When the latest message was written, exactly as the database gives it: declining covers the messages up to this one. */
  sentAt: string;
  name: string;
  avatarUrl: string | null;
  role: string | null;
}

/**
 * The people waiting in the viewer's message requests, latest first. Left out: anyone the viewer is connected or matched with (their messages
 * are in the inbox), anyone the viewer blocked, and a request the viewer declined until that person writes again.
 * Throws when it could not be read: "unknown" must not be shown as "no message requests".
 */
export async function readMessageRequests(viewerId: string): Promise<MessageRequest[]> {
  const mine = (a: string, b: string) => `${a}.eq.${viewerId},${b}.eq.${viewerId}`;
  const [messages, connections, matches, blocks, declines] = await Promise.all([
    supabase.from("messages").select("sender_id, content, created_at").eq("receiver_id", viewerId).order("created_at", { ascending: false }),
    supabase.from("connections").select("user_id, connected_user_id").or(mine("user_id", "connected_user_id")).eq("status", "accepted"),
    supabase.from("matches").select("user1_id, user2_id").or(mine("user1_id", "user2_id")).eq("status", "active"),
    supabase.from("user_blocks").select("blocked_user_id").eq("blocker_id", viewerId),
    supabase.from("message_request_declines").select("sender_id, declined_up_to").eq("user_id", viewerId),
  ]);
  const error = messages.error ?? connections.error ?? matches.error ?? blocks.error;
  if (error) throw error;
  // A declined request shown again is a smaller harm than hiding every request.
  if (declines.error) console.warn("[message requests] declined requests not read:", declines.error.message);

  const elsewhere = new Set<string>([viewerId]);
  connections.data?.forEach((c) => elsewhere.add(c.user_id === viewerId ? c.connected_user_id : c.user_id));
  matches.data?.forEach((m) => elsewhere.add(m.user1_id === viewerId ? m.user2_id : m.user1_id));
  blocks.data?.forEach((b) => elsewhere.add(b.blocked_user_id));
  const declinedUpTo = new Map((declines.data ?? []).map((d) => [d.sender_id, Date.parse(d.declined_up_to)]));

  const latest = new Map<string, { content: string; sentAt: string }>();
  for (const m of messages.data ?? []) {
    if (!m.created_at || elsewhere.has(m.sender_id) || latest.has(m.sender_id)) continue;
    latest.set(m.sender_id, { content: m.content, sentAt: m.created_at });
  }
  for (const [senderId, m] of latest) {
    if (Date.parse(m.sentAt) <= (declinedUpTo.get(senderId) ?? -Infinity)) latest.delete(senderId);
  }
  if (latest.size === 0) return [];

  const people = await supabase.from("profiles").select("user_id, full_name, avatar_url, role").in("user_id", [...latest.keys()]);
  if (people.error) throw people.error;
  const byId = new Map((people.data ?? []).map((p) => [p.user_id, p]));
  return [...latest].map(([senderId, m]) => {
    const person = byId.get(senderId);
    return { senderId, ...m, name: person?.full_name || "Unknown", avatarUrl: person?.avatar_url ?? null, role: person?.role ?? null };
  });
}

/** Accepting connects the two people. True only once the connection is read back: the write can be refused, or changed into a request, without an error. */
export async function acceptMessageRequest(viewerId: string, senderId: string): Promise<boolean> {
  // The sender may also have asked to connect: that request is the one to answer.
  if (await answerConnectionRequest(viewerId, senderId, true)) return true;
  const { error } = await supabase.rpc("create_bidirectional_connection", { user1_uuid: viewerId, user2_uuid: senderId, connection_status: "accepted" });
  if (error) {
    console.error("[message requests] not accepted:", error.message);
    return false;
  }
  try {
    return (await readConnectionState(viewerId, senderId)) === "connected";
  } catch (e) {
    console.error("[message requests] could not confirm the connection:", e);
    return false;
  }
}

/** Declining keeps the message on the sender's side and only hides it here. False when it was not recorded. */
export async function declineMessageRequest(viewerId: string, request: Pick<MessageRequest, "senderId" | "sentAt">): Promise<boolean> {
  const { data, error } = await supabase
    .from("message_request_declines")
    .upsert({ user_id: viewerId, sender_id: request.senderId, declined_up_to: request.sentAt }, { onConflict: "user_id,sender_id" })
    .select("sender_id");
  if (error) console.error("[message requests] not declined:", error.message);
  return !error && !!data?.length;
}
