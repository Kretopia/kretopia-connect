import { Skeleton } from "@/components/ui/skeleton";
import type { KeyboardEvent, ReactNode } from "react";
import { ArrowLeft, ArrowRight, Briefcase, Building2, CalendarDays, ChevronRight, Clapperboard, Music, Palette, Radio, Search, Wand2, type LucideIcon } from "lucide-react";

import { resultsSummary } from "@/lib/searchResultView";
import { SearchResultRow } from "@/components/search/SearchResultRow";
import type { PublicSearchResult } from "@/lib/publicSearch";
import {
  EXPLORE_BY,
  exploreByCategory,
  searchExploreBy,
  searchIntentMeta,
  type ExploreByCategoryId,
  type ExploreByItem,
  type SearchIntent,
} from "@/lib/searchIntent";
import { scopeSources, searchScopeMeta, type SearchScope } from "@/lib/heroSearchScope";
import { cn } from "@/lib/utils";

/** What the panel needs of a result row: people, opportunities, work and events share one shape (see publicSearch.ts). */
export type IntentResult = PublicSearchResult;

/** The trailing arrow of a row. */
function Go({ className }: { className?: string }) {
  return <ArrowRight className={cn("h-4 w-4 shrink-0 text-primary", className)} aria-hidden />;
}

const CATEGORY_ICON: Record<ExploreByCategoryId, LucideIcon> = {
  disciplines: Palette,
  crew: Clapperboard,
  skills: Wand2,
  studios: Building2,
  music: Music,
};

interface HeroIntentPanelProps {
  query: string;
  people: IntentResult[];
  opportunities: IntentResult[];
  loading: boolean;
  error: boolean;
  /** The "Explore by" category that is open, or null for the list of categories. */
  category: ExploreByCategoryId | null;
  onCategoryChange: (id: ExploreByCategoryId | null) => void;
  /** Keyboard handler shared with the results, so the arrow keys walk the whole panel. */
  onKeyDown: (e: KeyboardEvent<HTMLButtonElement>) => void;
  onSelectResult: (result: IntentResult) => void;
  onExplore: (item: ExploreByItem) => void;
  /** Open one section's full search (the Grid for People and Skills, Scout for Opportunities). */
  onSeeAll: (intent: SearchIntent) => void;
  onRetry: () => void;
  /**
   * The search scope. Left out, the panel answers in its three sections as it always did. Given, only the sources of that scope are
   * shown, Events has its own section, and SoundStages offers its search (its live list opens on its own page).
   */
  scope?: SearchScope;
  scoutLabel?: string;
  events?: IntentResult[];
  /** Open the full search behind a scope (its own page, with the words in its search bar). */
  onSeeAllScope?: (scope: SearchScope) => void;
  /** Public work records (projects and the credits on them). */
  work?: IntentResult[];
  /** Opens the Search Page with the same words and topic: every family, grouped, with more rows. */
  onSeeAllResults?: () => void;
  /** "Try a broader role or skill": the host clears the words and shows the vocabulary again. */
  onBroaden?: () => void;
}

const row =
  "group flex w-full items-center gap-3 px-4 py-2.5 text-left transition-colors hover:bg-muted/50 focus-visible:bg-muted/50 focus-visible:outline-none";
const iconTile =
  "flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-border bg-muted/40 text-foreground/80 transition-colors group-hover:border-primary/40 group-hover:text-primary";

function Section({ intent, caption, children }: { intent: SearchIntent; caption?: string; children: ReactNode }) {
  const meta = searchIntentMeta(intent);
  return (
    <section aria-label={meta.label} className="border-b border-border last:border-b-0">
      <header className="flex items-baseline justify-between gap-3 px-4 pb-1 pt-3">
        <h3 className="text-[10px] font-semibold uppercase tracking-[0.2em] text-muted-foreground">{meta.label}</h3>
        <span className="truncate text-[10px] text-muted-foreground/80">{caption ?? meta.caption}</span>
      </header>
      {children}
    </section>
  );
}

/** A section that is not one of the three intents (Events): same header, same rows. */
function PlainSection({ label, caption, children }: { label: string; caption: string; children: ReactNode }) {
  return (
    <section aria-label={label} className="border-b border-border last:border-b-0">
      <header className="flex items-baseline justify-between gap-3 px-4 pb-1 pt-3">
        <h3 className="text-[10px] font-semibold uppercase tracking-[0.2em] text-muted-foreground">{label}</h3>
        <span className="truncate text-[10px] text-muted-foreground/80">{caption}</span>
      </header>
      {children}
    </section>
  );
}

/** The shape of the answer while it is on its way: three rows, so the panel does not jump when the first one arrives. */
function ResultSkeleton() {
  return (
    <div role="status" aria-busy="true" aria-label="Searching Kretopia" className="space-y-1 px-2 py-2">
      <span className="sr-only">Searching Kretopia</span>
      {[0, 1, 2].map((i) => (
        <div key={i} className="flex items-center gap-3 rounded-lg px-2 py-1.5" aria-hidden>
          <Skeleton className="h-9 w-9 shrink-0 rounded-full" />
          <span className="min-w-0 flex-1 space-y-1.5">
            <Skeleton className="h-3 w-2/5" />
            <Skeleton className="h-2.5 w-3/5" />
          </span>
        </div>
      ))}
    </div>
  );
}

/** Nothing typed yet in a scope that has no vocabulary to browse: say what the scope searches. */
function ScopeHint({ scope, scoutLabel }: { scope: SearchScope; scoutLabel?: string }) {
  const meta = searchScopeMeta(scope);
  const Icon = scope === "events" ? CalendarDays : scope === "soundstages" ? Radio : scope === "scout" ? Briefcase : Search;
  return (
    <div className="flex items-start gap-3 px-4 py-4">
      <span className={iconTile}><Icon className="h-3.5 w-3.5" aria-hidden /></span>
      <span className="min-w-0">
        <span className="block text-sm font-medium text-foreground">Searching {scope === "scout" && scoutLabel ? scoutLabel : meta.label}</span>
        <span className="block text-xs text-muted-foreground">{meta.description}. Type a name, a skill, a discipline or a keyword.</span>
      </span>
    </div>
  );
}

function SeeAll({ label, onClick, onKeyDown }: { label: string; onClick: () => void; onKeyDown: HeroIntentPanelProps["onKeyDown"] }) {
  return (
    <button type="button" data-search-result onKeyDown={onKeyDown} onClick={onClick} className={cn(row, "py-2")}>
      <Search className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
      <span className="min-w-0 flex-1 break-words text-xs font-medium text-primary">{label}</span>
      <Go />
    </button>
  );
}

/** Nothing typed yet: "Explore by", five ways into the professionals on Kretopia, each one opening its own list. */
function ExploreBy({ category, onCategoryChange, onKeyDown, onExplore }: Pick<HeroIntentPanelProps, "category" | "onCategoryChange" | "onKeyDown" | "onExplore">) {
  const open = exploreByCategory(category);
  if (open) {
    return (
      <>
        <button type="button" data-search-result onKeyDown={onKeyDown} onClick={() => onCategoryChange(null)} className={cn(row, "border-b border-border py-2")}>
          <ArrowLeft className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
          <span className="min-w-0 flex-1">
            <span className="block text-[10px] font-semibold uppercase tracking-[0.2em] text-muted-foreground">Explore by</span>
            <span className="block truncate text-sm font-semibold text-foreground">{open.label}</span>
          </span>
        </button>
        <div className="grid sm:grid-cols-2">
          {open.items.map((item) => (
            <button key={item.label} type="button" data-search-result onKeyDown={onKeyDown} onClick={() => onExplore(item)} className={row}>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium text-foreground">{item.label}</span>
                <span className="block truncate text-[11px] text-muted-foreground">{item.description}</span>
              </span>
              <Go className="opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100" />
            </button>
          ))}
        </div>
      </>
    );
  }
  return (
    <>
      <header className="px-4 pb-1 pt-3">
        <h3 className="text-[10px] font-semibold uppercase tracking-[0.2em] text-muted-foreground">Explore by</h3>
        <p className="mt-0.5 text-xs text-muted-foreground">Pick an area to meet the professionals in it, or start typing.</p>
      </header>
      {EXPLORE_BY.map((c) => {
        const Icon = CATEGORY_ICON[c.id];
        return (
          <button key={c.id} type="button" data-search-result onKeyDown={onKeyDown} onClick={() => onCategoryChange(c.id)} className={row}>
            <span className={iconTile}>
              <Icon className="h-3.5 w-3.5" aria-hidden />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-medium text-foreground">{c.label}</span>
              <span className="block truncate text-[11px] text-muted-foreground">{c.description}</span>
            </span>
            <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
          </button>
        );
      })}
    </>
  );
}

/**
 * The hero search's answers. One field, no mode: with nothing typed it offers "Explore by"; once there are words it answers in
 * up to three sections (People, Skills, Opportunities), each only if it has something, each saying which feature it belongs to.
 * Real, public-safe records for a guest; semantic tokens only; the loader is the shared K mark.
 */
function HeroIntentPanelBody({ query, people, opportunities, loading, error, category, onCategoryChange, onKeyDown, onSelectResult, onExplore, onSeeAll, onRetry, scope, scoutLabel, events = [], work = [], onSeeAllScope, onBroaden, onSeeAllResults }: HeroIntentPanelProps) {
  const typed = query.trim();
  const sources = scope ? scopeSources(scope) : { people: true, skills: true, opportunities: true, events: false, work: false, stages: false };
  // The vocabulary ("Explore by") is for All and Match; the other scopes have none to browse.
  if (!typed) {
    return !scope || sources.skills ? <ExploreBy category={category} onCategoryChange={onCategoryChange} onKeyDown={onKeyDown} onExplore={onExplore} /> : <ScopeHint scope={scope} scoutLabel={scoutLabel} />;
  }

  const skills = sources.skills ? searchExploreBy(typed, 4) : [];
  const shownPeople = sources.people ? people : [];
  const shownOpportunities = sources.opportunities ? opportunities : [];
  const shownEvents = sources.events ? events : [];
  const shownWork = sources.work ? work : [];
  const hasAny = shownPeople.length > 0 || skills.length > 0 || shownOpportunities.length > 0 || shownEvents.length > 0 || shownWork.length > 0;

  return (
    <>
      {/* Neutral words: the visitor is not assumed to want a job. */}
      {hasAny ? (
        <div className="flex items-center justify-between gap-3 border-b border-border px-4 py-2">
          <p className="min-w-0 truncate text-xs font-medium text-muted-foreground">{resultsSummary(typed)}</p>
          {onSeeAllResults ? (
            <button type="button" data-search-result onKeyDown={onKeyDown} onClick={onSeeAllResults} className="shrink-0 rounded text-xs font-semibold text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
              See all results
            </button>
          ) : null}
        </div>
      ) : null}

      {shownPeople.length > 0 && scope === "match" ? (
        <PlainSection label="Match" caption="Creatives to match with">
          {shownPeople.map((p) => <SearchResultRow key={`creator-${p.id}`} result={p} onSelect={onSelectResult} onKeyDown={onKeyDown} />)}
          <SeeAll label={`Match with professionals for “${typed}”`} onClick={() => onSeeAll("skills")} onKeyDown={onKeyDown} />
        </PlainSection>
      ) : null}

      {shownPeople.length > 0 && scope !== "match" ? (
        <Section intent="people">
          {shownPeople.map((p) => <SearchResultRow key={`creator-${p.id}`} result={p} onSelect={onSelectResult} onKeyDown={onKeyDown} />)}
          <SeeAll label={`See everyone for “${typed}”`} onClick={() => onSeeAll("people")} onKeyDown={onKeyDown} />
        </Section>
      ) : null}

      {skills.length > 0 ? (
        <Section intent="skills">
          {skills.map(({ category: c, item }) => {
            const Icon = CATEGORY_ICON[c.id];
            return (
              <button key={`${c.id}-${item.label}`} type="button" data-search-result onKeyDown={onKeyDown} onClick={() => onExplore(item)} className={row}>
                <span className={iconTile}><Icon className="h-3.5 w-3.5" aria-hidden /></span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium text-foreground">{item.label}</span>
                  <span className="block truncate text-[11px] text-muted-foreground">{c.label} · {item.description}</span>
                </span>
                <Go />
              </button>
            );
          })}
          <SeeAll label={`Find professionals for “${typed}”`} onClick={() => onSeeAll("skills")} onKeyDown={onKeyDown} />
        </Section>
      ) : null}

      {shownOpportunities.length > 0 ? (
        <Section intent="opportunities" caption={scoutLabel ? "Open now" : undefined}>
          {shownOpportunities.map((o) => <SearchResultRow key={`gig-${o.id}`} result={o} onSelect={onSelectResult} onKeyDown={onKeyDown} />)}
          <SeeAll label={`Search ${scoutLabel ?? "Scout"} for “${typed}”`} onClick={() => onSeeAll("opportunities")} onKeyDown={onKeyDown} />
        </Section>
      ) : null}

      {shownWork.length > 0 ? (
        <PlainSection label="Work" caption="Projects and credits on Kretopia">
          {shownWork.map((w) => <SearchResultRow key={`work-${w.id}`} result={w} onSelect={onSelectResult} onKeyDown={onKeyDown} />)}
        </PlainSection>
      ) : null}

      {shownEvents.length > 0 ? (
        <PlainSection label="Events" caption="Coming up on Kretopia">
          {shownEvents.map((e) => <SearchResultRow key={`event-${e.id}`} result={e} onSelect={onSelectResult} onKeyDown={onKeyDown} />)}
          <SeeAll label={`Search Events for “${typed}”`} onClick={() => onSeeAllScope?.("events")} onKeyDown={onKeyDown} />
        </PlainSection>
      ) : null}

      {sources.stages ? (
        <PlainSection label="SoundStages" caption="Live creative rooms">
          <SeeAll label={`Search SoundStages for “${typed}”`} onClick={() => onSeeAllScope?.("soundstages")} onKeyDown={onKeyDown} />
        </PlainSection>
      ) : null}

      {loading && !hasAny && !sources.stages ? <ResultSkeleton /> : null}

      {!loading && error && !hasAny ? (
        <div className="px-4 py-4 text-center">
          <p className="text-sm text-destructive">The search could not finish</p>
          <p className="mt-0.5 text-xs text-muted-foreground">Check your connection and try again.</p>
          <button type="button" onClick={onRetry} className="mt-2 rounded text-xs font-semibold text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
            Try again
          </button>
        </div>
      ) : null}

      {!loading && !error && !hasAny && !sources.stages ? (
        <div>
          {/* Truthful, and still useful: no exact match is claimed, and the next steps are adjacent ones. */}
          <p className="px-4 pb-1 pt-3 text-sm text-foreground">We couldn’t find an exact match for “{typed}”.</p>
          <p className="px-4 pb-1 text-xs text-muted-foreground">Here is where to go next.</p>
          {scope !== "people" ? <SeeAll label={`Explore people for “${typed}”`} onClick={() => onSeeAll("people")} onKeyDown={onKeyDown} /> : null}
          {scope !== "scout" ? <SeeAll label={`See related opportunities for “${typed}”`} onClick={() => onSeeAll("opportunities")} onKeyDown={onKeyDown} /> : null}
          {scope === "events" || scope === "all" ? <SeeAll label={`Search events for “${typed}”`} onClick={() => onSeeAllScope?.("events")} onKeyDown={onKeyDown} /> : null}
          {onBroaden ? <SeeAll label="Try a broader role or skill" onClick={onBroaden} onKeyDown={onKeyDown} /> : null}
        </div>
      ) : null}
    </>
  );
}

export function HeroIntentPanel(props: HeroIntentPanelProps) {
  return <HeroIntentPanelBody {...props} />;
}

export default HeroIntentPanel;
