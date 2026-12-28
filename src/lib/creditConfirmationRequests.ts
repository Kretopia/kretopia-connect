import { supabase } from "@/integrations/supabase/client";
import { cosignRequestPath, notifyCosignRequest } from "@/lib/cosignNotifications";
import { trackCosignRequested } from "@/lib/productAnalytics";
import { getShareUrl } from "@/lib/constants";

export interface ConfirmationOutcome {
  /** Requests saved and handed over: a member's notification, or an email the server accepted. */
  sent: number;
  /** Requests saved, but no email is confirmed for them. The person can still be sent the link. */
  toShare: { name: string; link: string }[];
  /** People whose request was not saved: nobody asked them anything. */
  notAsked: string[];
}

/** The email step may hang; the credit is already saved, so it is never waited for longer than this. */
const INVITE_TIMEOUT_MS = 15_000;

/** The addresses the server says it accepted for sending. Anything it does not state is not counted. */
async function emailInvites(body: Record<string, unknown>): Promise<Set<string>> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const result = await Promise.race([
      supabase.functions.invoke("send-credit-invite", { body }),
      new Promise<null>((resolve) => { timer = setTimeout(() => resolve(null), INVITE_TIMEOUT_MS); }),
    ]);
    if (!result || result.error) return new Set();
    const invites = (result.data as { invites?: { email?: string | null; email_sent?: boolean }[] } | null)?.invites ?? [];
    return new Set(invites.filter((i) => i.email && i.email_sent === true).map((i) => i.email!.toLowerCase()));
  } catch {
    return new Set();
  } finally {
    clearTimeout(timer);
  }
}

/** Asks everyone named on a saved credit to confirm it, and reports what really happened for each of them. Never throws. */
export async function requestCreditConfirmations(params: {
  creditId: string;
  userId: string;
  projectName: string;
  role: string;
  members: { user_id: string; full_name: string }[];
  externals: { name: string; email: string }[];
}): Promise<ConfirmationOutcome> {
  const { creditId, userId, projectName, role, members, externals } = params;
  const outcome: ConfirmationOutcome = { sent: 0, toShare: [], notAsked: [] };

  /** The new row's token, "" when it was saved without one, null when it was not saved. */
  const ask = async (who: Record<string, string>): Promise<string | null> => {
    try {
      const { data, error } = await supabase.from("credit_endorsements").insert({
        credit_id: creditId, requested_by: userId, status: "pending", relationship: "collaborator", ...who,
      }).select("token").maybeSingle();
      if (error) return null;
      void trackCosignRequested(userId, creditId);
      return data?.token ?? "";
    } catch {
      return null;
    }
  };

  for (const member of members) {
    const token = await ask({ endorser_id: member.user_id, endorser_name: member.full_name });
    if (token === null) { outcome.notAsked.push(member.full_name); continue; }
    // Nothing else tells a member they were asked (the only DB trigger fires on acceptance). The notification and the push open
    // this exact request (its token), not the member's profile.
    void notifyCosignRequest({ endorserId: member.user_id, requesterId: userId, projectName, token });
    outcome.sent += 1;
  }

  const saved: { name: string; email: string; token: string }[] = [];
  for (const ext of externals) {
    const token = await ask({ endorser_name: ext.name, endorser_email: ext.email });
    if (token === null) outcome.notAsked.push(ext.name);
    else saved.push({ ...ext, token });
  }
  if (saved.length === 0) return outcome;

  const emailed = await emailInvites({
    credit_id: creditId, project_name: projectName, role,
    external_collaborators: saved.map(({ name, email }) => ({ name, email })),
  });
  const unsent = saved.filter((s) => !emailed.has(s.email.toLowerCase()));
  outcome.sent += saved.length - unsent.length;
  if (unsent.length === 0) return outcome;

  // The invite step can replace a request's token, so the link to share is read after it.
  const current = new Map<string, string>();
  try {
    const { data } = await supabase.from("credit_endorsements").select("endorser_email, token").eq("credit_id", creditId).eq("requested_by", userId);
    for (const row of data ?? []) if (row.endorser_email && row.token) current.set(row.endorser_email.toLowerCase(), row.token);
  } catch { /* the token returned when the request was saved is used instead */ }
  for (const s of unsent) {
    const token = current.get(s.email.toLowerCase()) ?? s.token;
    if (token) outcome.toShare.push({ name: s.name, link: getShareUrl(cosignRequestPath(token)) });
    else outcome.notAsked.push(s.name);
  }
  return outcome;
}

/** What the member reads after saving a credit. It never announces a request that was not sent. */
export function creditAddedMessage({ sent, toShare, notAsked }: ConfirmationOutcome): { title: string; description?: string; complete: boolean } {
  const requests = `${sent} confirmation request${sent === 1 ? "" : "s"} sent.`;
  if (toShare.length === 0 && notAsked.length === 0) {
    return { title: sent > 0 ? `Credit added. ${requests}` : "Credit added. Now get it confirmed so it counts.", complete: true };
  }
  const lines = [
    sent > 0 ? requests : "",
    toShare.length > 0 ? `No email confirmed for ${toShare.map((p) => p.name).join(", ")}. Send the link yourself.` : "",
    notAsked.length > 0 ? `${notAsked.join(", ")} could not be asked. Try again from your credits.` : "",
  ];
  return { title: "Credit added, but not everyone was asked.", description: lines.filter(Boolean).join(" "), complete: false };
}
