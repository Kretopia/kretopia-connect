import { useEffect, useState } from "react";
import { formatCountdown } from "@/lib/foundingCircle/candidate";

/**
 * A visible countdown that starts from the SECONDS THE SERVER SENT, not from the device's date, so a wrong phone clock cannot show a wrong
 * deadline. It re-syncs whenever the server's number changes, and calls onZero once so the page can ask the server what happened.
 */
export function InvitationClock({ serverSeconds, label, onZero }: { serverSeconds: number; label: string; onZero?: () => void }) {
  const [left, setLeft] = useState(serverSeconds);
  useEffect(() => { setLeft(serverSeconds); }, [serverSeconds]);
  useEffect(() => {
    if (left <= 0) { onZero?.(); return; }
    const t = window.setTimeout(() => setLeft((n) => n - 1), 1000);
    return () => window.clearTimeout(t);
  }, [left, onZero]);
  return (
    <div role="timer" aria-label={label} className="rounded-2xl border border-border bg-card p-4">
      <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{label}</p>
      <p className="mt-1 font-mono text-3xl font-semibold tabular-nums text-foreground" aria-live="off">{formatCountdown(left)}</p>
    </div>
  );
}
