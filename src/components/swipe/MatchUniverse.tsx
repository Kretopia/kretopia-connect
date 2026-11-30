import { useCallback, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { ArrowRight, EyeOff, Globe2, Handshake, Heart, MessageCircle, RotateCcw, ShieldCheck, Sparkles, UserPlus, Users, type LucideIcon } from "lucide-react";
import { toast } from "sonner";
import { BrandLogo } from "@/components/BrandLogo";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ROLE_OPTIONS } from "@/components/profile/ProfileEditDialog";
import { DEFAULT_SWIPE_FILTERS, type SwipeFiltersState } from "@/components/circle/SwipeFilters";
import { MatchDeck } from "./MatchDeck";
import { useAuth } from "@/hooks/useAuth";
import { cn } from "@/lib/utils";

/** What Match promises, each one true of how the deck behaves. */
const PROMISES: { Icon: LucideIcon; label: string }[] = [
  { Icon: ShieldCheck, label: "Real Passports" },
  { Icon: Handshake, label: "Mutual only" },
  { Icon: EyeOff, label: "Private passes" },
];

/** The three steps, in words that match the deck: Connect and Pass are its two actions, a match opens messaging. */
const STEPS: { Icon: LucideIcon; title: string; body: string; color: [string, string] }[] = [
  { Icon: Sparkles, title: "Discover real Passports", body: "Your deck follows craft, city, past collaborations and shared interests. Nobody is hidden for scoring low.", color: ["--k-g-1", "--k-g-2"] },
  { Icon: Heart, title: "Connect or Pass", body: "Connect shows interest. Pass is private: nobody is told when you pass, and a pass can come back later.", color: ["--k-g-2", "--k-g-3"] },
  { Icon: MessageCircle, title: "Match and talk", body: "When the interest is mutual you are connected, and messaging opens. Nothing is ever sent without you.", color: ["--k-g-3", "--k-g-4"] },
];

/** Who you want to meet, as the intent values the deck already filters on (see SwipeFilters). */
const INTENTS: { value: string; label: string }[] = [
  { value: "all", label: "Everyone" },
  { value: "seeking_collaborators", label: "Collaborators" },
  { value: "looking_to_hire", label: "Hiring" },
  { value: "available_for_hire", label: "Available" },
  { value: "open_to_trade", label: "Trading skills" },
  { value: "just_networking", label: "Networking" },
];

const ANY_CRAFT = "__any";

/**
 * One Match component: the brand and the way you steer discovery on the left, the live deck on the right, in a single Kretopia surface.
 * The lenses (who you want to meet, which craft) only narrow the deck the member already has -- the same client-side filters Match always
 * had -- so nothing is hidden for good, nothing is refetched, and clearing a lens brings everyone back. No AI request, no credits.
 */
export function MatchUniverse() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const [filters, setFilters] = useState<SwipeFiltersState>(DEFAULT_SWIPE_FILTERS);
  const [count, setCount] = useState<number | null>(null);

  const craft = filters.roles[0] ?? ANY_CRAFT;
  const active = filters.collabIntent !== "all" || filters.roles.length > 0;

  const setIntent = useCallback((value: string) => setFilters((f) => ({ ...f, collabIntent: value })), []);
  const setCraft = useCallback((value: string) => setFilters((f) => ({ ...f, roles: value === ANY_CRAFT ? [] : [value] })), []);
  const reset = useCallback(() => setFilters(DEFAULT_SWIPE_FILTERS), []);

  /** Invite someone: the share sheet where there is one, otherwise the link on the clipboard. */
  const invite = useCallback(async () => {
    const url = `${window.location.origin}/auth?tab=signup`;
    try {
      if (navigator.share) {
        await navigator.share({ title: "Join me on Kretopia", text: "Real creatives, real Passports. Meet the people behind the work.", url });
        return;
      }
      await navigator.clipboard.writeText(url);
      toast.success("Invite link copied", { description: "Send it to a creative you would love to meet." });
    } catch {
      /* the share sheet was dismissed */
    }
  }, []);

  const status = useMemo(() => {
    // A visitor has no deck to count: say what Match is, never "you have met everyone".
    if (!user || count === null) return "Real people. Mutual interest. Worldwide discovery.";
    if (count === 0) return active ? "No one matches these lenses right now. Widen them to see more people." : "You have met everyone for now. New creators join every day.";
    return `${count} creator${count === 1 ? "" : "s"} to discover${active ? " with these lenses" : ""}`;
  }, [count, active, user]);

  return (
    <section aria-label="Kretopia Match" className="relative min-w-0 overflow-hidden rounded-3xl border border-border bg-card">
      <span aria-hidden className="pointer-events-none absolute inset-x-0 top-0 z-[1] h-px" style={{ background: "linear-gradient(90deg, var(--k-g-1), var(--k-g-2) 35%, var(--k-g-3) 65%, var(--k-g-4))" }} />
      <span aria-hidden className="pointer-events-none absolute -left-24 -top-24 h-64 w-64 rounded-full opacity-30 blur-3xl" style={{ background: "radial-gradient(closest-side, var(--k-g-2), transparent)" }} />

      <div className="relative grid min-w-0 items-start lg:grid-cols-[minmax(0,1fr)_minmax(0,500px)]">
        {/* Left: who Match is, and the lenses that steer it. */}
        <div className="min-w-0 space-y-5 p-5 sm:p-6 lg:p-8">
          <header className="min-w-0">
            <div className="mb-3 flex items-center gap-2"><BrandLogo iconOnly size="sm" /><span className="text-[11px] font-bold uppercase tracking-[0.2em] text-muted-foreground">Kretopia Match</span></div>
            <h2 className="font-display text-2xl font-bold leading-tight text-foreground sm:text-3xl lg:text-4xl">Your Creative <span className="k-gradient-text">Universe</span></h2>
            <p className="mt-2 flex items-center gap-2 text-sm text-muted-foreground"><Globe2 className="h-4 w-4 shrink-0 text-primary" aria-hidden />Across borders. Across disciplines.</p>
            <p className="mt-3 hidden max-w-prose text-sm leading-relaxed text-foreground/80 sm:block">
              Match introduces you to real creatives, one Passport at a time. You decide who to connect with, and messaging opens only when the interest is mutual.
            </p>
            <ul className="mt-4 hidden flex-wrap gap-2 sm:flex" aria-label="What Match promises">
              {PROMISES.map(({ Icon, label }) => (
                <li key={label} className="inline-flex items-center gap-1.5 rounded-full border border-border bg-muted/40 px-3 py-1 text-xs font-medium text-foreground/80">
                  <Icon className="h-3.5 w-3.5 text-primary" aria-hidden />{label}
                </li>
              ))}
            </ul>
          </header>

          {/* The lenses: meet more of the people you want to meet. */}
          <div className="min-w-0 space-y-3 rounded-2xl border border-border bg-muted/30 p-4" role="group" aria-label="Discovery lenses">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-[11px] font-bold uppercase tracking-[0.2em] text-muted-foreground">Who do you want to meet?</h3>
              {active ? (
                <button type="button" onClick={reset} className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold text-primary hover:bg-primary/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                  <RotateCcw className="h-3 w-3" aria-hidden />Clear
                </button>
              ) : null}
            </div>
            <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Collaboration intent">
              {INTENTS.map(({ value, label }) => {
                const on = filters.collabIntent === value;
                return (
                  <button key={value} type="button" role="radio" aria-checked={on} onClick={() => setIntent(value)}
                    className={cn("h-8 rounded-full border px-3 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                      on ? "border-transparent text-white" : "border-border bg-card text-foreground/80 hover:border-primary/40 hover:bg-primary/5")}
                    style={on ? { background: "linear-gradient(135deg, var(--k-g-1), var(--k-g-2) 40%, var(--k-g-3) 75%, var(--k-g-4))" } : undefined}>
                    {label}
                  </button>
                );
              })}
            </div>
            <Select value={craft} onValueChange={setCraft}>
              <SelectTrigger aria-label="Craft" className="h-10 bg-card text-sm"><SelectValue placeholder="Any craft" /></SelectTrigger>
              <SelectContent className="max-h-72">
                <SelectItem value={ANY_CRAFT}>Any craft</SelectItem>
                {ROLE_OPTIONS.map((role) => <SelectItem key={role.value} value={role.value}>{role.label}</SelectItem>)}
              </SelectContent>
            </Select>
            <p className="text-xs leading-relaxed text-muted-foreground" aria-live="polite" data-match-status>{status}</p>
          </div>

          {/* Beyond the deck: every creator, and bringing someone in. */}
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="outline" className="h-10 gap-2 text-xs" onClick={() => navigate("/match?tab=browse&view=grid")}>
              <Users className="h-4 w-4 text-primary" aria-hidden />Explore every creator<ArrowRight className="h-3.5 w-3.5" aria-hidden />
            </Button>
            <Button type="button" variant="outline" className="h-10 gap-2 text-xs" onClick={() => void invite()}>
              <UserPlus className="h-4 w-4 text-primary" aria-hidden />Invite a creative
            </Button>
          </div>

          <details className="group rounded-2xl border border-border px-4 py-3">
            <summary className="flex cursor-pointer list-none items-center justify-between text-[11px] font-bold uppercase tracking-[0.2em] text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
              How Match works<ArrowRight className="h-3.5 w-3.5 transition-transform group-open:rotate-90" aria-hidden />
            </summary>
            <ol className="mt-4 space-y-4">
              {STEPS.map(({ Icon, title, body, color }, i) => (
                <li key={title} className="flex gap-3">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-white shadow-sm" style={{ background: `linear-gradient(135deg, var(${color[0]}), var(${color[1]}))` }}>
                    <Icon className="h-5 w-5" aria-hidden />
                  </span>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-foreground"><span className="mr-1.5 text-muted-foreground">{i + 1}.</span>{title}</p>
                    <p className="mt-0.5 text-sm leading-relaxed text-muted-foreground">{body}</p>
                  </div>
                </li>
              ))}
            </ol>
            <p className="mt-4 rounded-xl bg-muted/40 px-3 py-2 text-xs leading-relaxed text-muted-foreground">
              Tip: flip a card to read the full public Passport. On a keyboard, ← passes and → connects.
            </p>
          </details>
        </div>

        {/* Right: the live deck, on its own quiet ground. */}
        <div className="min-w-0 border-t border-border bg-muted/20 p-4 sm:p-6 lg:border-l lg:border-t-0">
          <MatchDeck cardVariant="shell" filters={filters} onProfilesCountChange={setCount} onClearFilters={reset} />
        </div>
      </div>
    </section>
  );
}

export default MatchUniverse;
