// Which URL parameter names open a conversation in /messages. Several screens link with `to`, `with` or `user`; the page used
// to read only `user`/`userId`, so those links opened the inbox instead of the person. Keep every producer inside this list
// (messagesDeepLink.guard.test.ts fails otherwise).
export const MESSAGES_PEER_PARAMS = ["user", "userId", "with", "to"] as const;
export const MESSAGES_OTHER_PARAMS = ["tab", "group", "groupInvite", "from"] as const;

export function peerIdFromSearch(params: Pick<URLSearchParams, "get">): string | null {
  for (const key of MESSAGES_PEER_PARAMS) {
    const v = params.get(key)?.trim();
    if (v) return v;
  }
  return null;
}
