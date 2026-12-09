import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { KretopiaSpinner } from "@/components/brand/KretopiaLoader";
import { REFERRAL_STATUS_LABEL, type ReferralList } from "@/lib/foundingCircle/console";

export type ReferralAction =
  | { kind: "record" }
  | { kind: "qualify"; referralId: string }
  | { kind: "reject"; referralId: string };

const day = (iso: string | null) => (iso ? new Date(iso).toISOString().slice(0, 10) : "—");

/**
 * Referrals are documented by a reviewer, one person at a time. There is no link, no code and no automatic credit here:
 * the note says how the introduction happened, and a referral only counts once the person has published a work record.
 */
export function ReferralsPanel({ candidateId, lastActivity, live, busy, load, onAction }: {
  candidateId: string; lastActivity: string | null; live: boolean; busy: boolean;
  load: (id: string) => Promise<ReferralList>; onAction: (a: ReferralAction) => void;
}) {
  const q = useQuery({ queryKey: ["founding-circle", "referrals", candidateId, lastActivity], queryFn: () => load(candidateId) });
  const d = q.data;
  return (
    <section className="space-y-2" aria-label="Referrals">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-xs font-semibold text-foreground">Referrals{d ? ` (${d.used} of ${d.max})` : ""}</h3>
        {live && <Button size="sm" variant="outline" className="min-h-11 sm:min-h-0" disabled={busy || (d ? d.used >= d.max : false)} onClick={() => onAction({ kind: "record" })}>Record a referral</Button>}
      </div>
      {d && !d.connector_open && <p className="text-xs text-muted-foreground">The Connector mission is not open in these rules, so a qualified referral is kept on record but is not counted as mission evidence.</p>}
      {q.isLoading && <KretopiaSpinner />}
      {q.error && <p role="alert" className="text-sm text-destructive">The referrals could not be loaded.</p>}
      {d && d.referrals.length === 0 && <p className="text-xs text-muted-foreground">No referrals recorded.</p>}
      {d && d.referrals.length > 0 && (
        <ul className="space-y-2">
          {d.referrals.map((r) => (
            <li key={r.id} className="space-y-1 rounded-xl border border-border p-3 text-xs" data-testid={`fc-referral-${r.id}`}>
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-medium text-foreground">{r.referred_username ? `@${r.referred_username}` : "Account removed"}</span>
                <Badge variant={r.status === "rejected" ? "outline" : r.status === "qualified" ? "default" : "secondary"}>{REFERRAL_STATUS_LABEL[r.status]}</Badge>
                <span className="text-muted-foreground">attributed {day(r.attributed_at)}{r.status === "qualified" ? `, qualified ${day(r.qualified_at)}` : ""}</span>
              </div>
              <p className="text-muted-foreground">How: {r.note}</p>
              {r.rejection && <p className="text-muted-foreground">Rejected: {r.rejection}</p>}
              {r.status !== "rejected" && live && (
                <div className="flex flex-wrap gap-2 pt-1">
                  {r.status === "pending" && <Button size="sm" variant="outline" className="min-h-11 sm:min-h-0" disabled={busy} onClick={() => onAction({ kind: "qualify", referralId: r.id })}>Qualify</Button>}
                  <Button size="sm" variant="ghost" className="min-h-11 sm:min-h-0" disabled={busy} onClick={() => onAction({ kind: "reject", referralId: r.id })}>Reject</Button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
