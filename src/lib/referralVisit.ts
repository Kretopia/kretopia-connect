// Counts a visit to a talent manager's /join/<CODE> link, at most once per code per browser per day. Best effort: any failure (offline, the function
// not applied yet) is ignored and never affects sign-up. Sends the code only: no person, no page, no address.
import { supabase } from "@/integrations/supabase/client";

const KEY = "referral_visit_sent";

export function shouldCountVisit(code: string, today: string, store: Pick<Storage, "getItem" | "setItem"> | null): boolean {
  try {
    const sent = JSON.parse(store?.getItem(KEY) ?? "{}") as Record<string, string>;
    if (sent[code] === today) return false;
    store?.setItem(KEY, JSON.stringify({ ...sent, [code]: today }));
  } catch { /* storage unavailable: count it */ }
  return true;
}

export function recordReferralVisit(code: string): void {
  const clean = code.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 40);
  if (!clean) return;
  let store: Storage | null = null;
  try { store = window.localStorage; } catch { /* private mode */ }
  if (!shouldCountVisit(clean, new Date().toISOString().slice(0, 10), store)) return;
  void Promise.resolve(supabase.rpc("record_referral_visit" as never, { p_code: clean } as never)).catch(() => undefined);
}
