import { supabase } from "@/integrations/supabase/client";
import { notifyUser } from "@/lib/notifyUser";

/**
 * Where two people stand, from the viewer's side:
 *  - pending   the viewer asked, the other person has not accepted;
 *  - received  the other person asked, and the answer is the viewer's;
 *  - connected one of them accepted the other's request.
 */
export type ConnectionState = "none" | "pending" | "received" | "connected";

export interface ConnectionRow {
  user_id: string;
  connected_user_id: string;
  status: string | null;
}

/** There can be a row in each direction. An accepted one wins, then a request waiting for the viewer's answer. */
export function connectionStateFrom(rows: readonly ConnectionRow[], viewerId: string): ConnectionState {
  if (rows.some((r) => r.status === "accepted")) return "connected";
  if (rows.some((r) => r.connected_user_id === viewerId && (r.status ?? "pending") === "pending")) return "received";
  // A request the other person turned down still reads as sent: they were told the sender would not be notified.
  return rows.some((r) => r.user_id === viewerId) ? "pending" : "none";
}

// Asking needs no notification from here: the database sends one for every new request (notify_connection_request_trigger).

/** Throws when the connections could not be read: "unknown" must not be shown as "none". */
export async function readConnectionState(viewerId: string, otherId: string): Promise<ConnectionState> {
  const { data, error } = await supabase
    .from("connections")
    .select("user_id, connected_user_id, status")
    .or(`and(user_id.eq.${viewerId},connected_user_id.eq.${otherId}),and(user_id.eq.${otherId},connected_user_id.eq.${viewerId})`);
  if (error) throw error;
  return connectionStateFrom((data ?? []) as ConnectionRow[], viewerId);
}

export interface ReceivedRequest {
  userId: string;
  name: string;
  role: string | null;
  location: string | null;
  avatarUrl: string | null;
  askedAt: string | null;
}

/**
 * The people waiting for the viewer's answer, latest first. Someone the viewer is already connected with through their own request is
 * not waiting. Throws when anything could not be read: "unknown" must not be shown as "nobody is waiting".
 */
export async function readReceivedRequests(viewerId: string): Promise<ReceivedRequest[]> {
  const { data: waiting, error } = await supabase
    .from("connections")
    .select("user_id, created_at")
    .eq("connected_user_id", viewerId)
    .eq("status", "pending")
    .order("created_at", { ascending: false });
  if (error) throw error;
  if (!waiting?.length) return [];

  const ids = waiting.map((r) => r.user_id);
  const [accepted, people] = await Promise.all([
    supabase.from("connections").select("connected_user_id").eq("user_id", viewerId).eq("status", "accepted").in("connected_user_id", ids),
    supabase.from("profiles").select("user_id, full_name, role, location, avatar_url").in("user_id", ids),
  ]);
  if (accepted.error || people.error) throw accepted.error ?? people.error;
  const connected = new Set((accepted.data ?? []).map((r) => r.connected_user_id));
  const byId = new Map((people.data ?? []).map((p) => [p.user_id, p]));

  return waiting.flatMap((r) => {
    const person = byId.get(r.user_id);
    if (!person || connected.has(r.user_id)) return [];
    return [{ userId: r.user_id, name: person.full_name, role: person.role, location: person.location, avatarUrl: person.avatar_url, askedAt: r.created_at }];
  });
}

/** The viewer's answer to a request sent to them. False when nothing was recorded (the request is gone, or the write failed). */
export async function answerConnectionRequest(viewerId: string, requesterId: string, accept: boolean): Promise<boolean> {
  const { data, error } = await supabase
    .from("connections")
    .update(accept ? { status: "accepted" } : { status: "rejected", declined_at: new Date().toISOString() })
    .eq("user_id", requesterId)
    .eq("connected_user_id", viewerId)
    .eq("status", "pending")
    .select("id");
  if (error || !data?.length) {
    if (error) console.error("[connections] answer not recorded:", error.message);
    return false;
  }
  if (!accept) return true;

  // Some screens read only the member's own direction, so the other one is added. The connection already holds without it.
  const { error: mirrorError } = await supabase.rpc("create_bidirectional_connection", {
    user1_uuid: viewerId,
    user2_uuid: requesterId,
    connection_status: "accepted",
  });
  if (mirrorError) console.warn("[connections] second direction not added:", mirrorError.message);
  await notifyUser({
    userId: requesterId,
    title: "Connection accepted",
    message: "Your connection request was accepted.",
    type: "connection",
    link: `/profile/${viewerId}`,
    actionUrl: `/profile/${viewerId}`,
    actionText: "View Passport",
  });
  return true;
}
