import { useState, useEffect, useCallback, useRef } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { useToast } from "@/hooks/use-toast";
import { escapePostgrestValue } from "@/lib/postgrestFilter";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card } from "@/components/ui/card";
import { ScoutFieldCarousel } from "@/components/scout/ScoutFieldCarousel";
import { CreatorPassportCard } from "./CreatorPassportCard";
import { groupCreatorsByCraft } from "./creatorCategories";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import {
  Search, SlidersHorizontal, Sparkles,
  Bell, BellOff, Bookmark, X,
} from "lucide-react";
import { KretopiaSpinner } from "@/components/brand/KretopiaLoader";
import { cn } from "@/lib/utils";
import { ProfileActivationGate } from "@/components/ProfileActivationGate";
import { getDiscoveryMissingFields } from "@/lib/profileCompletion";
import { buildMyMatchContext, computeMatchScore, extractCity, extractSkillsArray, fetchPastCollaboratorIds } from "@/lib/matchScoring";
import { buildMatchReasons, type MatchReason } from "@/lib/matchReasons";
import { isPositivelyRealMember, orderCandidates } from "@/lib/matchRanking";

interface CreatorRow {
  user_id: string;
  full_name: string;
  avatar_url: string | null;
  cover_image_url: string | null;
  role: string | null;
  sub_roles?: string[] | null;
  location: string | null;
  verification_tier: string | null;
  average_rating: number | null;
  professional_skills: any;
  last_active_date?: string | null;
  updated_at?: string | null;
  collab_intent?: string | null;
  bio?: string | null;
  /** Ranking weight only (see matchScoring.ts): decides the order, is never shown as a percentage. */
  match_rank?: number;
  /** Why this person was suggested, from real fields and signals (see matchReasons.ts). */
  match_reasons?: MatchReason[];
}

interface SavedSearch {
  id: string;
  name: string;
  query: string | null;
  filters: any;
  alerts_enabled: boolean;
}

interface Filters {
  role: string;
  location: string;
  skill: string;
  verifiedOnly: boolean;
  minRating: number;
}

type SortKey = "recommended" | "nearest" | "most_active";

const EMPTY_FILTERS: Filters = { role: "", location: "", skill: "", verifiedOnly: false, minRating: 0 };

export function BrowseCreators() {
  const { user } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();
  // A search term can arrive with the link (?q=, the hero's Skills search): it is typed into this search bar and searched on arrival.
  const [searchParams] = useSearchParams();
  const linkedQuery = searchParams.get("q")?.trim() ?? "";

  const [query, setQuery] = useState(linkedQuery);
  const [aiMode, setAiMode] = useState(false);
  const [filters, setFilters] = useState<Filters>(EMPTY_FILTERS);
  const [sort, setSort] = useState<SortKey>("recommended");
  const [prioritizeSector, setPrioritizeSector] = useState(true);
  // Bumped by the empty-state "Clear filters" action so the effect below
  // re-runs with the just-cleared filters/query -- setTimeout(runFilterSearch)
  // (the pattern applySaved uses elsewhere in this file) would instead
  // call the stale pre-clear closure, since the callback reference is
  // captured before the state update is applied.
  const [refreshToken, setRefreshToken] = useState(0);
  /** Presentation only: "all" keeps one ranked rail, a craft id shows just that craft. */
  const [craft, setCraft] = useState<string>("all");
  const [results, setResults] = useState<CreatorRow[]>([]);
  const [backfilled, setBackfilled] = useState(false);
  const [loading, setLoading] = useState(false);
  const [savedSearches, setSavedSearches] = useState<SavedSearch[]>([]);
  const [showSaveDialog, setShowSaveDialog] = useState(false);
  const [saveName, setSaveName] = useState("");
  const [saveAlerts, setSaveAlerts] = useState(false);
  const [visibility, setVisibility] = useState<{ isVisible: boolean; missingFields: string[] }>({ isVisible: true, missingFields: [] });
  const [visibilityChecked, setVisibilityChecked] = useState(false);

  // Keep visibility guidance current after profile edits without blocking browsing.
  const checkVisibility = useCallback(async () => {
      if (!user?.id) { setVisibilityChecked(true); return; }
      try {
        const { data: profile } = await supabase
          .from("profiles").select("avatar_url, bio").eq("user_id", user.id).single();
        const { count } = await supabase
          .from("credits").select("id", { count: "exact", head: true }).eq("user_id", user.id);
        if (profile) {
          const missing = getDiscoveryMissingFields(profile as any, count || 0);
          setVisibility({ isVisible: missing.length === 0, missingFields: missing });
        }
      } finally { setVisibilityChecked(true); }
  }, [user?.id]);

  useEffect(() => {
    checkVisibility();
    window.addEventListener("focus", checkVisibility);
    window.addEventListener("kretopia:profile-updated", checkVisibility);
    return () => {
      window.removeEventListener("focus", checkVisibility);
      window.removeEventListener("kretopia:profile-updated", checkVisibility);
    };
  }, [checkVisibility]);
  const loadSaved = useCallback(async () => {
    if (!user) return;
    const { data } = await supabase
      .from("saved_creator_searches")
      .select("*")
      .eq("user_id", user.id)
      .order("created_at", { ascending: false });
    setSavedSearches((data || []) as SavedSearch[]);
  }, [user]);

  useEffect(() => { loadSaved(); }, [loadSaved]);

  // `override` is the backfill: the same search with no criteria, run when the criteria matched nobody.
  const runFilterSearch = useCallback(async (override?: { query: string; filters: Filters; backfill: boolean }) => {
    const searchText = override?.query ?? query;
    const crit = override?.filters ?? filters;
    setLoading(true);
    setBackfilled(!!override?.backfill);
    try {
      let q = supabase
        .from("profiles")
        .select("user_id, full_name, avatar_url, cover_image_url, role, sub_roles, location, verification_tier, average_rating, professional_skills, bio, is_claimed, badge, last_active_date, collab_intent")
        .eq("onboarding_completed", true)
        .not("full_name", "is", null)
        .not("avatar_url", "is", null)
        .neq("avatar_url", "")
        .limit(120);
      // Pre-existing gap: this query never excluded the signed-in user's
      // own profile, so the grid could show you as a match for yourself
      // (found live while testing the new scoring — a real account showed
      // up in its own "Recommended" results at a high score).
      if (user?.id) q = q.neq("user_id", user.id);

      if (crit.role) q = q.ilike("role", `%${crit.role}%`);
      if (crit.location) q = q.ilike("location", `%${crit.location}%`);
      if (crit.verifiedOnly) q = (q as any).neq("verification_tier", "none").not("verification_tier", "is", null);
      if (crit.minRating > 0) q = q.gte("average_rating", crit.minRating);
      if (searchText.trim()) {
        const likeQ = escapePostgrestValue(`%${searchText}%`);
        q = q.or(`full_name.ilike.${likeQ},role.ilike.${likeQ},bio.ilike.${likeQ}`);
      }

      // Second tier: `profiles` is owner-only under RLS, so the query above returns little
      // beyond the viewer's own connections. public_profiles_safe is the sanctioned
      // cross-user view; only rows it can vouch for as real members are used (it has no
      // `is_claimed`, and imports finish "onboarding" without any XP or ID check). A
      // minimum-rating filter needs data the view doesn't carry, so it skips this tier.
      const loadSafeTier = async () => {
        if (crit.minRating > 0) return [] as Record<string, any>[];
        let sq = supabase
          .from("public_profiles_safe")
          .select("user_id, full_name, avatar_url, cover_image_url, role, location, verification_tier, professional_skills, bio, badge, onboarding_completed, xp, id_verified, updated_at")
          .eq("onboarding_completed", true)
          .not("full_name", "is", null)
          .not("avatar_url", "is", null)
          .neq("avatar_url", "")
          .limit(120);
        if (user?.id) sq = sq.neq("user_id", user.id);
        if (crit.role) sq = sq.ilike("role", `%${crit.role}%`);
        if (crit.location) sq = sq.ilike("location", `%${crit.location}%`);
        if (crit.verifiedOnly) sq = (sq as any).neq("verification_tier", "none").not("verification_tier", "is", null);
        if (searchText.trim()) {
          const likeQ = escapePostgrestValue(`%${searchText}%`);
          sq = sq.or(`full_name.ilike.${likeQ},role.ilike.${likeQ},bio.ilike.${likeQ}`);
        }
        const { data: safeData, error: safeError } = await sq;
        if (safeError) { console.warn("[BrowseCreators] safe-view tier unavailable:", safeError.message); return []; }
        return ((safeData || []) as Record<string, any>[]).filter(isPositivelyRealMember);
      };

      const [{ data, error }, safeRows] = await Promise.all([q, loadSafeTier()]);
      // One tier failing is fine; the grid only errors when there is nothing from either.
      if (error && safeRows.length === 0) throw error;
      const byUser = new Map<string, any>();
      safeRows.forEach((r) => byUser.set(r.user_id, r));
      ((data || []) as any[]).forEach((r) => byUser.set(r.user_id, r));
      let rows = Array.from(byUser.values()) as (CreatorRow & { bio?: string | null; is_claimed?: boolean; badge?: string | null })[];

      // "Is there anything real to show" gate -- NOT an experience/activity
      // gate. A brand new user with zero credits must still be
      // discoverable (no artificial gating), so bio length and work-item
      // count are gone from here; they used to hard-exclude any thin
      // profile from the grid entirely.
      rows = rows.filter(r => {
        if (!r.full_name || r.full_name === "New User" || r.full_name.trim() === "") return false;
        // role === "Creator" removed from this exclusion -- it's the exact
        // default Onboarding.tsx assigns when role is left blank, not a
        // "never set up" placeholder. Excluding it directly contradicted
        // this filter's own "no artificial gating" stance (see
        // src/hooks/useSwipeProfiles.ts's matching fix for the full story).
        if (!r.role || r.role.trim() === "") return false;
        if (!r.avatar_url) return false;
        if (r.is_claimed === false && r.badge !== "odos") return false;
        return true;
      });

      if (crit.skill) {
        const s = crit.skill.toLowerCase();
        rows = rows.filter(r => {
          const skills = Array.isArray(r.professional_skills) ? r.professional_skills : [];
          return skills.some((sk: any) => String(sk).toLowerCase().includes(s));
        });
      }

      // Same scoring algorithm the deck uses (src/lib/matchScoring.ts) --
      // "Recommended" here means the same thing "top of the deck" does.
      if (user?.id && rows.length > 0) {
        const [{ data: meProfile }, pastCollabIds] = await Promise.all([
          supabase.from("profiles").select("role, sub_roles, location, professional_skills, passion_skills").eq("user_id", user.id).maybeSingle(),
          fetchPastCollaboratorIds(user.id),
        ]);
        const myContext = buildMyMatchContext(meProfile || {}, pastCollabIds, user.id);

        rows = rows.map(r => {
          const { score, ...signals } = computeMatchScore(myContext, {
            userId: r.user_id,
            role: r.role,
            subRoles: r.sub_roles,
            location: r.location,
            skills: extractSkillsArray(r.professional_skills),
          });
          const sectorBoost = prioritizeSector && signals.sameSector ? 0 : (signals.sameSector ? -40 : 0);
          const reasons = buildMatchReasons({
            signals,
            role: r.role,
            location: r.location,
            lastActiveAt: r.last_active_date ?? r.updated_at,
            collabIntent: r.collab_intent,
            max: 2,
          });
          return { ...r, match_rank: Math.round(score + sectorBoost), match_reasons: reasons };
        });

        if (sort === "recommended") {
          // Same final ordering as the deck (lib/matchRanking.ts): relevance, a boost for recent activity, ties broken
          // by freshness then id, and no run of three of the same role when another is close behind.
          rows = orderCandidates(
            rows.map((r) => ({ ...r, score: r.match_rank ?? 0, updated_at: r.last_active_date ?? r.updated_at ?? null })),
          );
        } else if (sort === "nearest") {
          const myCity = extractCity(meProfile?.location);
          rows = rows.sort((a, b) => {
            const aNear = myCity && extractCity(a.location) === myCity ? 1 : 0;
            const bNear = myCity && extractCity(b.location) === myCity ? 1 : 0;
            return bNear - aNear || (b.match_rank || 0) - (a.match_rank || 0);
          });
        } else {
          rows = rows.sort((a, b) => {
            const aTime = a.last_active_date ? new Date(a.last_active_date).getTime() : 0;
            const bTime = b.last_active_date ? new Date(b.last_active_date).getTime() : 0;
            return bTime - aTime;
          });
        }
      }

      // Criteria that match nobody must not leave an empty feed while real members exist: run the same search
      // without them and say so. (Only once: the backfill itself never backfills.)
      const hasCriteria = !!(searchText.trim() || crit.role || crit.location || crit.skill || crit.verifiedOnly || crit.minRating > 0);
      if (rows.length === 0 && hasCriteria && !override) {
        await runFilterSearch({ query: "", filters: EMPTY_FILTERS, backfill: true });
        return;
      }

      setResults(rows.slice(0, 60));
    } catch (e: any) {
      toast({ title: "Search failed", description: e.message, variant: "destructive" });
    } finally { setLoading(false); }
  }, [filters, query, toast, user?.id, sort, prioritizeSector]);

  const runAiSearch = useCallback(async () => {
    if (!query.trim() || query.trim().length < 3) {
      toast({ title: "Type a longer query", description: "Describe who you're looking for in 3+ characters" });
      return;
    }
    setLoading(true);
    try {
      const { data, error } = await supabase.functions.invoke("discover-creators", {
        body: { query: query.trim() },
      });
      if (error) throw error;
      setResults((data?.results || []) as CreatorRow[]);
    } catch (e: any) {
      toast({ title: "Smart search failed", description: e.message, variant: "destructive" });
    } finally { setLoading(false); }
  }, [query, toast]);

  const handleSearch = () => { aiMode ? runAiSearch() : runFilterSearch(); };

  // Initial load, and re-run whenever sort/prioritize change so those
  // controls feel immediate (unlike the advanced filter popover, which
  // still requires an explicit "Apply"). user?.id is included so the
  // self-exclusion filter actually re-applies once auth resolves --
  // without it, a search fired before `user` loads would run once with
  // no self-exclusion and never automatically retry.
  useEffect(() => {
    if (aiMode) return;
    runFilterSearch();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sort, prioritizeSector, refreshToken, user?.id]);

  // The same grid opened again with a different term (a new link while this one is mounted): fill the bar and search.
  const seenLinkedQuery = useRef(linkedQuery);
  useEffect(() => {
    if (seenLinkedQuery.current === linkedQuery) return;
    seenLinkedQuery.current = linkedQuery;
    setQuery(linkedQuery);
    setAiMode(false);
    setRefreshToken((t) => t + 1);
  }, [linkedQuery]);

  const saveCurrentSearch = async () => {
    if (!user || !saveName.trim()) return;
    const { error } = await supabase.from("saved_creator_searches").insert({
      user_id: user.id,
      name: saveName.trim(),
      query: query || null,
      filters: filters as any,
      alerts_enabled: saveAlerts,
    });
    if (error) { toast({ title: "Couldn't save", description: error.message, variant: "destructive" }); return; }
    toast({ title: "Search saved", description: saveAlerts ? "We'll notify you of new matches" : undefined });
    setShowSaveDialog(false); setSaveName(""); setSaveAlerts(false);
    loadSaved();
  };

  const applySaved = (s: SavedSearch) => {
    setQuery(s.query || "");
    setFilters({ ...EMPTY_FILTERS, ...(s.filters || {}) });
    setAiMode(false);
    setTimeout(() => runFilterSearch(), 0);
  };

  const deleteSaved = async (id: string) => {
    await supabase.from("saved_creator_searches").delete().eq("id", id);
    loadSaved();
  };

  const toggleAlerts = async (s: SavedSearch) => {
    await supabase.from("saved_creator_searches").update({ alerts_enabled: !s.alerts_enabled }).eq("id", s.id);
    loadSaved();
  };

  const activeFilterCount =
    (filters.role ? 1 : 0) + (filters.location ? 1 : 0) + (filters.skill ? 1 : 0) +
    (filters.verifiedOnly ? 1 : 0) + (filters.minRating > 0 ? 1 : 0);

  return (
    <div className="space-y-3">
      <ProfileActivationGate
        isVisible={!visibilityChecked || visibility.isVisible}
        missingFields={visibility.missingFields}
        surfaceLabel="Browse"
      >
      <>
      {/* Search bar */}
      <div className="space-y-2">
        <div className="flex gap-2">
          <div className="relative flex-1">
            {aiMode ? (
              <Sparkles className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-primary" />
            ) : (
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            )}
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && handleSearch()}
              placeholder={aiMode ? "e.g. cinematographer in Lagos who's done music videos" : "Search by name, role, bio…"}
              className="pl-9 h-9"
            />
          </div>
          <Popover>
            <PopoverTrigger asChild>
              <Button variant="outline" size="icon" className="h-9 w-9 shrink-0 relative" aria-label="Open creator filters">
                <SlidersHorizontal className="h-4 w-4" />
                {activeFilterCount > 0 && (
                  <span className="absolute -top-1 -right-1 h-4 w-4 rounded-full bg-primary text-primary-foreground text-[10px] flex items-center justify-center">
                    {activeFilterCount}
                  </span>
                )}
              </Button>
            </PopoverTrigger>
            <PopoverContent className="w-72 space-y-3" align="end">
              <div>
                <Label className="text-xs">Role</Label>
                <Input value={filters.role} onChange={(e) => setFilters(f => ({ ...f, role: e.target.value }))} placeholder="e.g. Photographer" className="h-8 text-sm mt-1" />
              </div>
              <div>
                <Label className="text-xs">Location</Label>
                <Input value={filters.location} onChange={(e) => setFilters(f => ({ ...f, location: e.target.value }))} placeholder="e.g. Trinidad" className="h-8 text-sm mt-1" />
              </div>
              <div>
                <Label className="text-xs">Skill</Label>
                <Input value={filters.skill} onChange={(e) => setFilters(f => ({ ...f, skill: e.target.value }))} placeholder="e.g. color grading" className="h-8 text-sm mt-1" />
              </div>
              <div className="flex items-center justify-between">
                <Label className="text-xs">Verified only</Label>
                <Switch checked={filters.verifiedOnly} onCheckedChange={(v) => setFilters(f => ({ ...f, verifiedOnly: v }))} />
              </div>
              <div>
                <Label className="text-xs">Min rating: {filters.minRating || "Any"}</Label>
                <div className="flex gap-1 mt-1">
                  {[0, 3, 4, 4.5].map(r => (
                    <Button key={r} size="sm" variant={filters.minRating === r ? "default" : "outline"} className="h-7 text-xs flex-1"
                      onClick={() => setFilters(f => ({ ...f, minRating: r }))}>
                      {r === 0 ? "Any" : `${r}+`}
                    </Button>
                  ))}
                </div>
              </div>
              <div className="flex gap-2 pt-2 border-t">
                <Button size="sm" variant="ghost" className="flex-1 text-xs" onClick={() => { setFilters(EMPTY_FILTERS); }}>
                  Clear
                </Button>
                <Button size="sm" className="flex-1 text-xs" onClick={() => runFilterSearch()}>Apply</Button>
              </div>
            </PopoverContent>
          </Popover>
          <Button onClick={handleSearch} disabled={loading} size="sm" variant="gradient" className="h-9 px-3">
            {loading ? <KretopiaSpinner className="h-4 w-4" /> : "Go"}
          </Button>
        </div>

        {/* One compact row: mode, sort, sector priority and save, so the controls take a single line of height. */}
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <Button variant="ghost"
            aria-pressed={aiMode}
            onClick={() => setAiMode(v => !v)}
            className={cn(
              "flex h-8 items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs transition-colors",
              aiMode ? "bg-primary/10 border-primary/30 text-primary" : "border-border text-muted-foreground hover:bg-muted"
            )}
          >
            <Sparkles className="h-3 w-3" />
            {aiMode ? "Smart search on" : "Try Smart search"}
          </Button>
          {/* Sort + sector priority apply immediately, unlike the advanced filter popover which needs an explicit "Apply". */}
          {!aiMode && (
            <>
              <Select value={sort} onValueChange={(v) => setSort(v as SortKey)}>
                <SelectTrigger className="h-8 w-[140px] text-xs" aria-label="Sort creators">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="recommended" className="text-xs">Recommended</SelectItem>
                  <SelectItem value="nearest" className="text-xs">Nearest</SelectItem>
                  <SelectItem value="most_active" className="text-xs">Most active</SelectItem>
                </SelectContent>
              </Select>
              <div className="flex items-center gap-1.5">
                <Label htmlFor="prioritize-sector" className="text-xs text-muted-foreground">Prioritize my sector</Label>
                <Switch id="prioritize-sector" checked={prioritizeSector} onCheckedChange={setPrioritizeSector} />
              </div>
            </>
          )}
          <Button size="sm" variant="ghost" className="ml-auto h-8 text-xs" onClick={() => setShowSaveDialog(true)}>
            <Bookmark className="h-3 w-3 mr-1" /> Save search
          </Button>
        </div>
      </div>

      {/* Saved searches chips */}
      {savedSearches.length > 0 && (
        <div className="flex gap-1.5 overflow-x-auto pb-1 scrollbar-hide">
          {savedSearches.map(s => (
            <div key={s.id} className="shrink-0 flex items-center gap-1 bg-muted/60 rounded-full pl-2.5 pr-1 py-0.5">
              <button onClick={() => applySaved(s)} className="text-xs font-medium">{s.name}</button>
              <button onClick={() => toggleAlerts(s)} className="p-1 hover:bg-background rounded-full" title={s.alerts_enabled ? "Alerts on" : "Alerts off"} aria-label={s.alerts_enabled ? `Turn off alerts for "${s.name}"` : `Turn on alerts for "${s.name}"`}>
                {s.alerts_enabled ? <Bell className="h-3 w-3 text-primary" /> : <BellOff className="h-3 w-3 text-muted-foreground" />}
              </button>
              <button onClick={() => deleteSaved(s.id)} className="p-1 hover:bg-background rounded-full" aria-label={`Delete saved search "${s.name}"`}>
                <X className="h-3 w-3 text-muted-foreground" />
              </button>
            </div>
          ))}
        </div>
      )}

      {/* Results grid */}
      {loading ? (
        <div className="flex justify-center py-12"><KretopiaSpinner className="h-6 w-6 text-primary" /></div>
      ) : results.length === 0 ? (
        <Card className="py-12 px-6 text-center space-y-3">
          <p className="text-sm text-muted-foreground">
            {query || filters.role || filters.location || filters.skill
              ? "No creators match those filters. Try widening your search."
              : "New here? Discover creators from your sector and city — clear any filters to see the full Kretopia network."}
          </p>
          {(query || filters.role || filters.location || filters.skill) && (
            <Button
              size="sm"
              variant="outline"
              onClick={() => { setQuery(""); setFilters(EMPTY_FILTERS); setRefreshToken(t => t + 1); }}
            >
              Clear filters
            </Button>
          )}
        </Card>
      ) : (
        <>
        {backfilled && (
          <p className="text-xs text-muted-foreground" role="status">
            Nobody matches that search exactly. Here are other real members you may want to meet.
          </p>
        )}
        {(() => {
          const groups = groupCreatorsByCraft(results);
          const shown = craft === "all" ? null : groups.find(g => g.id === craft) ?? null;
          const list = shown ? shown.creators : results;
          const label = shown ? `${shown.label} creators` : "All creators";
          return (
            <div className="min-w-0 space-y-3">
              {/* The crafts as chips: choose one and its people fill a single rail, instead of stacking a rail per craft down the page. */}
              {groups.length > 1 ? (
                <div role="radiogroup" aria-label="Craft" className="flex gap-2 overflow-x-auto pb-1 [scrollbar-width:none]">
                  {[{ id: "all", label: "All", count: results.length }, ...groups.map(g => ({ id: g.id as string, label: g.label, count: g.creators.length }))].map(chip => {
                    const on = (shown ? craft : "all") === chip.id;
                    return (
                      <button key={chip.id} type="button" role="radio" aria-checked={on} onClick={() => setCraft(chip.id)}
                        className={cn("k-grid-chip inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border px-3 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                          on ? "border-transparent text-white" : "border-border bg-card text-foreground/80 hover:border-primary/40 hover:bg-primary/5")}
                        style={on ? { background: "linear-gradient(135deg, var(--k-g-1), var(--k-g-2) 40%, var(--k-g-3) 75%, var(--k-g-4))" } : undefined}>
                        {chip.label}<span className={cn("tabular-nums", on ? "text-white/80" : "text-muted-foreground")}>{chip.count}</span>
                      </button>
                    );
                  })}
                </div>
              ) : null}
              <section aria-label={label} className="min-w-0">
                <ScoutFieldCarousel key={shown?.id ?? "all"} label={label} railClassName="k-grid-rail" heading={<h2 className="flex items-center gap-2 text-sm font-bold text-foreground">{shown ? shown.label : "Creators for you"}<span className="text-xs font-normal tabular-nums text-muted-foreground">{list.length}</span></h2>}>
                  {list.map((c, i) => <li key={c.user_id} style={{ "--i": Math.min(i, 12) } as React.CSSProperties}><CreatorPassportCard profile={c} onOpen={() => navigate(`/profile/${c.user_id}`)} /></li>)}
                </ScoutFieldCarousel>
              </section>
            </div>
          );
        })()}
        </>
      )}

      {/* Save dialog */}
      <Dialog open={showSaveDialog} onOpenChange={setShowSaveDialog}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader><DialogTitle>Save this search</DialogTitle></DialogHeader>
          <div className="space-y-3">
            <div>
              <Label className="text-xs">Name</Label>
              <Input value={saveName} onChange={(e) => setSaveName(e.target.value)} placeholder="e.g. Cinematographers Lagos" className="mt-1" />
            </div>
            <div className="flex items-center justify-between">
              <Label className="text-xs">Notify me of new matches</Label>
              <Switch checked={saveAlerts} onCheckedChange={setSaveAlerts} />
            </div>
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setShowSaveDialog(false)}>Cancel</Button>
            <Button onClick={saveCurrentSearch} disabled={!saveName.trim()}>Save</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      </>
      </ProfileActivationGate>
    </div>
  );
}
