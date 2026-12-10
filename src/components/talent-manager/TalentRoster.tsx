import { useMemo, useState } from "react";
import { format } from "date-fns";
import { Link } from "react-router-dom";
import { Copy, ExternalLink, Search, UserPlus } from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { KretopiaSpinner } from "@/components/brand/KretopiaLoader";
import { KREPAY_CTA } from "@/lib/krePayCta";
import { cn } from "@/lib/utils";
import type { Referral, TalentEarning } from "@/lib/talentManagerAnalytics";
import type { TalentProfile } from "./useTalentManager";

type Filter = "all" | "active" | "other";

interface TalentRosterProps {
  referrals: Referral[];
  profiles: Record<string, TalentProfile>;
  profilesLoading: boolean;
  earnings: TalentEarning[];
  formatAmount: (n: number) => string;
  onCopyLink: () => void;
}

const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]?.toUpperCase()).join("") || "?";

/**
 * The roster: every talent who joined through the manager's link, newest first, with the public name and role they chose, when they joined,
 * their status and the commission booked on them. A talent whose profile is not public still shows (by date), never by an invented name.
 */
export function TalentRoster({ referrals, profiles, profilesLoading, earnings, formatAmount, onCopyLink }: TalentRosterProps) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const earned = useMemo(() => new Map(earnings.map((e) => [e.talentId, e])), [earnings]);

  const q = query.trim().toLowerCase();
  const rows = referrals.filter((r) => {
    if (filter === "active" && r.status !== "active") return false;
    if (filter === "other" && r.status === "active") return false;
    if (!q) return true;
    const p = profiles[r.talent_user_id];
    return [p?.full_name, p?.role, p?.username].some((v) => v?.toLowerCase().includes(q));
  });

  if (referrals.length === 0) {
    return (
      <div className="rounded-3xl border border-dashed border-border bg-card px-4 py-12 text-center">
        <span className="mx-auto grid size-12 place-items-center rounded-full bg-primary/10 text-primary"><UserPlus className="h-6 w-6" aria-hidden="true" /></span>
        <p className="k-gradient-text mt-3 inline-block text-lg font-black tracking-tight">Your roster starts with one link</p>
        <p className="mx-auto mt-1 max-w-sm text-sm text-muted-foreground">Talents who sign up through your invite link appear here, with the date they joined and what you earn on their work.</p>
        <Button onClick={onCopyLink} className={cn(KREPAY_CTA, "mt-4")}><Copy className="h-4 w-4" aria-hidden="true" />Copy invite link</Button>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-48 flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
          <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search your talents" aria-label="Search your talents" className="min-h-11 rounded-full pl-9" />
        </div>
        <div className="flex items-center gap-1 rounded-full bg-muted p-1" role="group" aria-label="Filter talents">
          {([["all", "All"], ["active", "Active"], ["other", "Other"]] as const).map(([id, label]) => (
            <button key={id} type="button" aria-pressed={filter === id} onClick={() => setFilter(id)} className={cn("min-h-9 rounded-full px-3 text-xs font-semibold transition-colors", filter === id ? "bg-primary text-primary-foreground shadow-[var(--shadow-glow)]" : "text-muted-foreground")}>{label}</button>
          ))}
        </div>
      </div>
      {profilesLoading && <p className="flex items-center gap-2 text-xs text-muted-foreground" role="status"><KretopiaSpinner className="h-3.5 w-3.5" />Reading profiles</p>}

      {rows.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-border px-4 py-8 text-center text-sm text-muted-foreground">No talent matches this search.</p>
      ) : (
        <ul className="grid gap-2 sm:grid-cols-2">
          {rows.map((r) => {
            const p = profiles[r.talent_user_id];
            const e = earned.get(r.talent_user_id);
            const name = p?.full_name || "Talent on Kretopia";
            return (
              <li key={r.id} className="flex items-center gap-3 rounded-2xl border border-border/70 bg-card p-3">
                <Avatar className="size-11">
                  {p?.avatar_url && <AvatarImage src={p.avatar_url} alt="" />}
                  <AvatarFallback className="bg-muted text-xs font-bold">{initials(name)}</AvatarFallback>
                </Avatar>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold">{name}</p>
                  <p className="truncate text-xs text-muted-foreground">{[p?.role, `Joined ${format(new Date(r.referred_at), "MMM d, yyyy")}`].filter(Boolean).join(" · ")}</p>
                  <div className="mt-1 flex items-center gap-2">
                    <Badge variant={r.status === "active" ? "default" : "secondary"} className="rounded-full text-[10px] capitalize">{r.status.replace(/_/g, " ")}</Badge>
                    {e && <span className="k-gradient-text font-mono text-xs font-black tabular-nums">{formatAmount(e.amount)}<span className="font-sans font-normal text-muted-foreground"> · {e.bookings} booking{e.bookings === 1 ? "" : "s"}</span></span>}
                  </div>
                </div>
                {p && (
                  <Button asChild variant="ghost" size="icon" className="size-11 shrink-0 rounded-full" aria-label={`Open ${name}'s profile`}>
                    <Link to={`/profile/${r.talent_user_id}`}><ExternalLink className="h-4 w-4" aria-hidden="true" /></Link>
                  </Button>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
