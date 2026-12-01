import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Search, X } from "lucide-react";

import { KretopiaSpinner } from "@/components/brand/KretopiaLoader";
import { PersonAvatar } from "@/components/media/PersonAvatar";
import { searchScoutPeople, scoutSearchTarget, type ScoutPerson } from "@/lib/scoutPeopleSearch";
import { whyPerson } from "@/lib/searchResultView";

/** Fewer characters than this is not a search: it would match half the community and tell nobody anything. */
export const CREATIVE_SEARCH_MIN_CHARS = 2;
const DEBOUNCE_MS = 300;
const SHOWN = 6;

type Phase = "idle" | "loading" | "ready" | "error";

/**
 * Search inside Discover Creatives: by name, professional title (role), craft or place, through the same public-safe people search the hero
 * and Scout use (the `public_profiles_safe` view: nothing private is read). One compact input; results replace the carousel while there is a query.
 */
export function CreativeSearch({ onActiveChange }: { onActiveChange?: (active: boolean) => void }) {
  const [value, setValue] = useState("");
  const [phase, setPhase] = useState<Phase>("idle");
  const [people, setPeople] = useState<ScoutPerson[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const latest = useRef(0);

  const query = value.trim();
  const active = query.length >= CREATIVE_SEARCH_MIN_CHARS;

  useEffect(() => { onActiveChange?.(active); }, [active, onActiveChange]);

  useEffect(() => {
    if (!active) { setPhase("idle"); setPeople([]); return; }
    const ticket = ++latest.current;
    setPhase("loading");
    const timer = window.setTimeout(() => {
      searchScoutPeople(query, 0).then(
        (r) => { if (ticket !== latest.current) return; setPeople(r.users); setHasMore(r.hasMore || r.users.length > SHOWN); setPhase("ready"); },
        () => { if (ticket !== latest.current) return; setPhase("error"); },
      );
    }, DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
  }, [query, active, attempt]);

  return (
    <div className="space-y-2">
      <form role="search" aria-label="Search creatives" onSubmit={(e) => e.preventDefault()} className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
        <input
          type="search"
          value={value}
          onChange={(e) => setValue(e.target.value.slice(0, 80))}
          placeholder="Search by name, title, craft or city"
          aria-label="Search creatives by name, title, craft or city"
          className="h-11 w-full rounded-full border border-border bg-background pl-9 pr-10 text-sm text-foreground placeholder:text-muted-foreground focus-visible:border-[hsl(var(--energy)/0.6)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[hsl(var(--energy)/0.4)]"
        />
        {value ? (
          <button type="button" onClick={() => setValue("")} aria-label="Clear search" className="absolute right-1.5 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[hsl(var(--energy)/0.6)]">
            <X className="h-4 w-4" aria-hidden />
          </button>
        ) : null}
      </form>

      <div aria-live="polite">
        {query.length > 0 && !active ? <p className="px-1 text-xs text-muted-foreground">Type at least {CREATIVE_SEARCH_MIN_CHARS} characters.</p> : null}
        {active && phase === "loading" ? <p className="flex items-center gap-2 px-1 text-xs text-muted-foreground"><KretopiaSpinner className="h-3.5 w-3.5" />Searching Passports…</p> : null}
        {active && phase === "error" ? (
          <p className="flex flex-wrap items-center gap-2 rounded-xl border border-dashed border-border p-3 text-xs text-muted-foreground">
            Search is unavailable right now.
            <button type="button" onClick={() => setAttempt((n) => n + 1)} className="font-semibold text-foreground underline underline-offset-2">Try again</button>
          </p>
        ) : null}
        {active && phase === "ready" && people.length === 0 ? (
          <p className="rounded-xl border border-dashed border-border p-3 text-xs text-muted-foreground">
            No public Passport matches “{query}”. Try a craft (“photographer”), a title or a city.
          </p>
        ) : null}
      </div>

      {active && phase === "ready" && people.length > 0 ? (
        <ul aria-label={`Creatives matching ${query}`} className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-card">
          {people.slice(0, SHOWN).map((p) => {
            const name = p.full_name || "Kretopia creative";
            const why = whyPerson(query, { name: p.full_name, role: p.role, bio: p.bio, location: p.location });
            return (
              <li key={p.user_id}>
                <Link to={`/profile/${p.user_id}`} className="flex min-h-14 items-center gap-3 px-3 py-2 transition-colors hover:bg-muted/40 focus-visible:bg-muted/40 focus-visible:outline-none">
                  <PersonAvatar src={p.avatar_url} name={name} className="h-10 w-10 shrink-0" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-semibold text-foreground">{name}</span>
                    <span className="block truncate text-xs text-muted-foreground">{[p.role, p.location].filter(Boolean).join(" · ") || "Kretopia Passport"}</span>
                    {why ? <span className="block truncate text-[11px] text-muted-foreground">{why}</span> : null}
                  </span>
                  <span className="shrink-0 text-xs font-semibold text-foreground">View</span>
                </Link>
              </li>
            );
          })}
          {hasMore ? (
            <li><Link to={scoutSearchTarget(query)} className="flex min-h-11 items-center justify-center px-3 text-xs font-semibold text-foreground hover:bg-muted/40">See all results</Link></li>
          ) : null}
        </ul>
      ) : null}
    </div>
  );
}

export default CreativeSearch;
