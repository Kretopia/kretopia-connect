import { ScoutedGigsByCraft } from "@/components/scout/ScoutedGigsByCraft";
import { GROUPING_THRESHOLD } from "@/lib/scoutGigGroups";
import { useMemo, useState } from "react";
import { KREPAY_CTA, KREPAY_CTA_QUIET } from "@/lib/krePayCta";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import {
  Globe, Linkedin, Instagram, Sparkles, MapPin, ExternalLink,
  RefreshCw, Mail, Bookmark, X, Send, ShieldCheck, Briefcase, SlidersHorizontal,
  CheckCircle2, Trophy, Banknote,
} from "lucide-react";
import { ScoutPreferencesDialog } from "./ScoutPreferencesDialog";
import { ScoutEvidence, ScoutMatchDetail } from "./ScoutEvidence";
import { ScoutScanProvider } from "@/components/scout/ScoutScanProvider";
import { useOptionalScoutScan, useScoutScan } from "@/components/scout/scoutScanContext";
import type { ScoutedGig } from "@/components/scout/scout.types";
import { gigStatesById, type GigState } from "@/components/scout/gigState";
import { useToast } from "@/hooks/use-toast";
import { formatDistanceToNow } from "date-fns";
import { Carousel, CarouselContent, CarouselItem, CarouselPrevious, CarouselNext, type CarouselApi } from "@/components/ui/carousel";
import { CarouselPositionDots } from "@/components/ui/glass/CarouselPositionDots";
import { useReducedMotion } from "@/hooks/useReducedMotion";
import { Link, useNavigate } from "react-router-dom";
import { OPPORTUNITY_PUBLIC_COLUMNS } from "@/lib/opportunityColumns";
import { KretoMark } from "@/components/brand/KretoMark";
import { KretopiaSpinner } from "@/components/brand/KretopiaLoader";
import { cn } from "@/lib/utils";
import { applyPayFilter, countPaid, hasRealCompensation, type PayFilter } from "@/lib/scoutPay";
import { SmartWidget } from "@/components/ui/smart-widget";
import { KretoScene } from "@/components/brand/KretoScene";
import { ScoutGigCard, ScoutPill, ScoutSaveButton, compactDetails } from "@/components/scout/ScoutGigCard";
import { CardIconButton } from "@/components/cards/CardShell";
import { buildApplicationPrompt, draftWithKreto, loadPassportContext, type OpportunityFacts } from "@/lib/kretoDraft";
import { freshnessOf, rawDates } from "../../../supabase/functions/_shared/scoutFreshness";

const SOURCE_ICON: Record<string, React.ComponentType<{ className?: string }>> = {
  web: Globe, linkedin: Linkedin, instagram: Instagram, ats: Briefcase, gigboard: Briefcase,
};

/** What Kreto is given about a scouted gig: only what the listing really has. */
function factsFor(g: ScoutedGig): OpportunityFacts {
  return {
    title: g.title,
    company: g.company,
    location: [g.location, g.remote ? "Remote" : null].filter(Boolean).join(" · ") || null,
    pay: hasRealCompensation(g.compensation) ? g.compensation : null,
    source: g.source_name || g.source,
    description: g.full_description ?? g.description,
    whyShown: g.fit_reason,
  };
}

// Where a gig came from and how old that fact is, computed now: the date on
// the card is the board's own `posted_at` when it gave one, otherwise the time
// Scout found it. (The stored fit sentence used to carry "posted yesterday",
// which stayed "yesterday" forever.)
function SourceLine({ gig, className }: { gig: ScoutedGig; className?: string }) {
  const Icon = SOURCE_ICON[gig.source] || Globe;
  return (
    <div className={cn("flex min-w-0 flex-wrap items-center gap-1.5 text-[10px] text-muted-foreground", className)}>
      <Icon className="h-3 w-3 shrink-0" />
      <span className="truncate">via {gig.source_name || gig.source}</span>
      <span>·</span>
      {/* Found outside Kretopia: not registered, partnered or verified, and nobody has claimed it. */}
      <span className="shrink-0 rounded border border-border px-1 py-px text-[9px] font-medium uppercase tracking-wide">External · Unclaimed</span>
      <span>·</span>
      <span className="shrink-0">
        {gig.posted_at ? "posted" : "found"} {formatDistanceToNow(new Date(gig.posted_at || gig.scouted_at), { addSuffix: true }).replace("about ", "")}
      </span>
      {freshnessOf(gig).tier === "week" && gig.posted_at ? (
        <span className="shrink-0 rounded border border-border px-1 py-px text-[9px] font-semibold uppercase tracking-wide text-foreground">New this week</span>
      ) : null}
    </div>
  );
}

// Where this gig stands for the person, from what they did with it. It speaks
// only of their own actions: Scout has no receipt from any source.
function StateChip({ state, className }: { state: GigState | undefined; className?: string }) {
  if (!state) return null;
  return (
    <Badge variant="outline" title={state.hint} className={cn("px-2 py-0.5 text-[10px] font-semibold bg-background/90 border-border", className)}>
      {state.label}
    </Badge>
  );
}

// Lightweight markdown renderer for the brief (headings + paragraphs + lists)
function MiniMarkdown({ md }: { md: string }) {
  const blocks = md.split(/\n{2,}/);
  return (
    <div className="space-y-3 text-sm leading-relaxed text-foreground/90">
      {blocks.map((b, i) => {
        const trimmed = b.trim();
        if (/^#{1,6}\s/.test(trimmed)) {
          const text = trimmed.replace(/^#{1,6}\s/, "");
          return <h4 key={i} className="text-sm font-bold text-foreground mt-2">{text}</h4>;
        }
        if (/^[-*]\s/m.test(trimmed)) {
          const items = trimmed.split(/\n/).map((l) => l.replace(/^[-*]\s/, "").trim()).filter(Boolean);
          return (
            <ul key={i} className="list-disc pl-5 space-y-1">
              {items.map((it, j) => <li key={j}>{it.replace(/\*\*(.+?)\*\*/g, "$1")}</li>)}
            </ul>
          );
        }
        return (
          <p key={i} className="whitespace-pre-wrap">
            {trimmed.split(/(\*\*[^*]+\*\*)/).map((seg, k) =>
              seg.startsWith("**") ? <strong key={k}>{seg.slice(2, -2)}</strong> : <span key={k}>{seg}</span>
            )}
          </p>
        );
      })}
    </div>
  );
}

interface ScoutedGigsSectionProps {
  /** When set, only show this many gigs and append a "See all" link to /opportunities. */
  limit?: number;
  /**
   * Where Scan now and its progress live. "inline" (default) draws them in this
   * section's header. "wrapped" means a Scout Wrapped surface above already
   * does, so this section only lists gigs and keeps Tune.
   */
  scanSurface?: "inline" | "wrapped";
}

/**
 * The For You list. The scan state it needs comes from a ScoutScanProvider: the
 * Scout page puts one above both this and the Wrapped surface; anywhere else
 * (Discover, Opportunities, Today's embed) this mounts its own.
 */
export function ScoutedGigsSection(props: ScoutedGigsSectionProps = {}) {
  const inherited = useOptionalScoutScan();
  if (inherited) return <ScoutedGigsBody {...props} />;
  return (
    <ScoutScanProvider embedded={!!props.limit}>
      <ScoutedGigsBody {...props} />
    </ScoutScanProvider>
  );
}

function ScoutedGigsBody({ limit, scanSurface = "inline" }: ScoutedGigsSectionProps) {
  const { user } = useAuth();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  // Chasing down real 404s: image_url values can go stale (source page
  // took the image down, hotlink blocked, etc.) after a gig was already
  // scouted -- the old onError handler just hid the broken <img> outright,
  // leaving a blank gap and a console error with no visible fix. Every
  // scouted gig now gets a real picture: the source image if it loads, a
  // branded Kreto Scout illustration if it never had one or failed to load.
  const [brokenImageIds, setBrokenImageIds] = useState<Set<string>>(new Set());
  const markImageBroken = (id: string) =>
    setBrokenImageIds((prev) => (prev.has(id) ? prev : new Set(prev).add(id)));
  const {
    gigs, loading, listError, queryKey, actions, progress, lastRunAt, scanning, liveRefreshing,
    scanElapsed, scanUnavailable, scanNote, scanNow, profile, passportFields,
  } = useScoutScan();
  const gigStates = useMemo(() => gigStatesById(actions), [actions]);
  const savedIds = useMemo(() => new Set(actions.filter((a) => a.action === "saved").map((a) => a.scouted_gig_id)), [actions]);
  const [payFilter, setPayFilter] = useState<PayFilter>("all");
  const [openGig, setOpenGig] = useState<ScoutedGig | null>(null);
  const paidCount = countPaid(gigs);
  const visibleGigs = applyPayFilter(gigs, payFilter);
  const [prefsOpen, setPrefsOpen] = useState(false);
  const [enriching, setEnriching] = useState(false);
  // One draft per gig, shared by the card's "Apply with Kreto" and this dialog's cover letter.
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const coverLetter = openGig ? drafts[openGig.id] ?? "" : "";
  const setCoverLetter = (next: string) => {
    if (openGig) setDrafts((d) => ({ ...d, [openGig.id]: next }));
  };
  const [briefLoading, setBriefLoading] = useState<Set<string>>(new Set());
  const [drafting, setDrafting] = useState(false);
  const [carouselApi, setCarouselApi] = useState<CarouselApi>();
  const reducedMotion = useReducedMotion();

  // Guarantee the For You tab is never a dead end: when nothing has been
  // scouted yet (new account, first scan running, or scan failed), surface
  // real open gigs from the Kretopia marketplace instead of an empty card.
  const { data: fallbackOpps = [] } = useQuery({
    queryKey: ["scout-fallback-opps"],
    queryFn: async () => {
      const { data } = await supabase
        .from("opportunities")
        .select(OPPORTUNITY_PUBLIC_COLUMNS)
        .in("status", ["active", "open"])
        .order("created_at", { ascending: false })
        .limit(6);
      return (data || []) as {
        id: string; title: string; type: string | null;
        location: string | null; compensation: string | null;
      }[];
    },
    enabled: !limit && !loading && gigs.length === 0,
    staleTime: 5 * 60_000,
  });

  const dismiss = async (gigId: string) => {
    if (!user) return;
    const { error } = await supabase.from("scouted_gig_actions").upsert({ user_id: user.id, scouted_gig_id: gigId, action: "dismissed" });
    if (error) {
      toast({ title: "Couldn't dismiss this gig", description: "Your preference was not saved. Try again.", variant: "destructive" });
      return;
    }
    queryClient.setQueryData<ScoutedGig[]>(queryKey, (prev) => (prev ?? []).filter((g) => g.id !== gigId));
    toast({ title: "Gig dismissed", description: "This choice helps refine what Scout shows you." });
  };

  const save = async (gigId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (!user) return;
    const { error } = await supabase.from("scouted_gig_actions").upsert({ user_id: user.id, scouted_gig_id: gigId, action: "saved" });
    if (error) {
      toast({ title: "Couldn't save this gig", variant: "destructive" });
      return;
    }
    // Shortlist lives in a separate query cache (ShortlistedGigs.tsx) —
    // without this, saving here can leave that tab showing a stale list
    // for up to its 5min staleTime if it was already visited this session.
    queryClient.invalidateQueries({ queryKey: ["shortlisted-gigs", user.id] });
    queryClient.invalidateQueries({ queryKey: ["scout-progress", user.id] });
    toast({ title: "Saved to your shortlist", description: "Scout will use this signal to refine future matches." });
  };

  const openDetail = async (gig: ScoutedGig) => {
    if (!user) return;
    setOpenGig(gig);
    await supabase.from("scouted_gig_actions").upsert({
      user_id: user.id, scouted_gig_id: gig.id, action: "opened",
    }).then(() => {}, () => {});

    // Enrich if we don't have full_description yet
    if (!gig.full_description) {
      setEnriching(true);
      const { data, error } = await supabase.functions.invoke("scout-gig-detail", {
        body: { scouted_gig_id: gig.id },
      });
      setEnriching(false);
      if (!error && data?.gig) {
        setOpenGig(data.gig as ScoutedGig);
        queryClient.setQueryData<ScoutedGig[]>(queryKey, (prev) =>
          (prev ?? []).map((g) => (g.id === gig.id ? (data.gig as ScoutedGig) : g)),
        );
      }
    }
  };

  // The same engine as the card's "Apply with Kreto": the listing plus the person's Passport, drafted by Kreto.
  const draftLetter = async () => {
    if (!openGig || !user) return;
    setDrafting(true);
    try {
      const passport = await loadPassportContext(user.id);
      const text = await draftWithKreto({
        prompt: buildApplicationPrompt({ opportunity: factsFor(openGig), passport }),
        surface: "gigs",
        surfaceContext: { intent: "application_draft", opportunity_title: openGig.title, scouted_gig_id: openGig.id },
      });
      setCoverLetter(text);
      supabase.from("scouted_gig_actions").upsert({
        user_id: user.id, scouted_gig_id: openGig.id, action: "drafted",
      }).then(() => queryClient.invalidateQueries({ queryKey: ["scout-progress", user.id] }), () => {});
    } catch (e) {
      toast({ title: "Couldn't draft letter", description: e instanceof Error ? e.message : undefined, variant: "destructive" });
    } finally {
      setDrafting(false);
    }
  };

  // Quick look on a card: fetch the full listing the first time it is wanted.
  const loadFullBrief = async (gig: ScoutedGig) => {
    if (!user || gig.full_description || briefLoading.has(gig.id)) return;
    setBriefLoading((prev) => new Set(prev).add(gig.id));
    const { data, error } = await supabase.functions.invoke("scout-gig-detail", { body: { scouted_gig_id: gig.id } });
    setBriefLoading((prev) => {
      const next = new Set(prev);
      next.delete(gig.id);
      return next;
    });
    if (!error && data?.gig) {
      queryClient.setQueryData<ScoutedGig[]>(queryKey, (prev) => (prev ?? []).map((g) => (g.id === gig.id ? (data.gig as ScoutedGig) : g)));
    }
  };

  const trackApplyClick = () => {
    if (!user || !openGig) return;
    supabase.from("scouted_gig_actions").upsert({
      user_id: user.id, scouted_gig_id: openGig.id, action: "apply_clicked",
    }).then(() => queryClient.invalidateQueries({ queryKey: ["scout-progress", user.id] }), () => {});
  };

  const markApplied = async () => {
    if (!user || !openGig) return;
    const { error } = await supabase.from("scouted_gig_actions").upsert({
      user_id: user.id, scouted_gig_id: openGig.id, action: "applied",
      cover_letter: coverLetter, outcome: "pending",
    });
    if (error) {
      toast({ title: "Couldn't mark this as applied", description: "Nothing was saved. Try again.", variant: "destructive" });
      return;
    }
    queryClient.invalidateQueries({ queryKey: ["scout-progress", user.id] });
    toast({ title: "Marked as applied", description: "Tap Won / Lost / Ghosted later to track outcome." });
    setOpenGig(null);
  };

  const setOutcome = async (outcome: "won" | "lost" | "ghosted") => {
    if (!user || !openGig) return;
    await supabase.from("scouted_gig_actions").update({ outcome })
      .eq("user_id", user.id).eq("scouted_gig_id", openGig.id).eq("action", "applied");
    queryClient.invalidateQueries({ queryKey: ["scout-progress", user.id] });
    toast({ title: outcome === "won" ? "Congrats — booked!" : `Marked ${outcome}` });
    setOpenGig(null);
  };

  const renderGigCard = (g: ScoutedGig) => {
    const saved = savedIds.has(g.id);
    const brief = g.full_description ?? g.description;
    const found = formatDistanceToNow(new Date(g.posted_at || g.scouted_at), { addSuffix: true }).replace("about ", "");
    const verifiedAt = rawDates(g.raw).verified_at;
    // Only the fields this gig really has.
    const details = compactDetails([
      g.company && { label: "Company", value: g.company },
      (g.location || g.remote) && { label: "Location", value: [g.location, g.remote ? "Remote" : null].filter(Boolean).join(" · ") },
      hasRealCompensation(g.compensation) && { label: "Pay", value: g.compensation },
      { label: "Source", value: `${g.source_name || g.source} (external, unclaimed)` },
      { label: g.posted_at ? "Posted" : "Found by Scout", value: found },
      // The last time the posting's own page was seen open. A different fact from when it was posted, and said as such.
      verifiedAt && { label: "Last seen open", value: formatDistanceToNow(new Date(verifiedAt), { addSuffix: true }).replace("about ", "") },
      g.deadline && { label: "Closes", value: g.deadline },
      g.match && { label: "Matched to your Passport", value: <ScoutMatchDetail match={g.match} /> },
    ]);
    return (
      <ScoutGigCard
        title={g.title}
        company={g.company}
        art={{ title: g.title, excerpt: g.description }}
        onOpen={() => void openDetail(g)}
        pills={<><ScoutPill tone="origin"><Sparkles className="h-3 w-3" aria-hidden />Scouted</ScoutPill><StateChip state={gigStates.get(g.id)} /></>}
        save={<ScoutSaveButton saved={saved} label={saved ? `${g.title} is saved` : `Save ${g.title}`} onToggle={(e) => save(g.id, e)} />}
        pay={g.compensation}
        location={g.location ?? (g.remote ? "Remote" : null)}
        tags={g.remote && g.location ? <ScoutPill>Remote</ScoutPill> : null}
        evidence={<ScoutEvidence gig={g} inline />}
        trust={<SourceLine gig={g} />}
        utility={<>
          <CardIconButton action={{ icon: <ExternalLink className="h-4 w-4" aria-hidden />, label: `Open source for ${g.title}`, href: g.source_url }} />
          <CardIconButton action={{ icon: <X className="h-4 w-4" aria-hidden />, label: `Dismiss ${g.title}`, onClick: () => dismiss(g.id) }} />
        </>}
        apply={{ label: "Apply", onClick: () => void openDetail(g) }}
        brief={{ text: brief, node: g.full_description ? <MiniMarkdown md={g.full_description} /> : undefined, loading: briefLoading.has(g.id), originalUrl: g.source_url }}
        details={details}
        opportunity={factsFor(g)}
        onQuickLook={() => void loadFullBrief(g)}
        draft={{ value: drafts[g.id] ?? "", onChange: (next) => setDrafts((d) => ({ ...d, [g.id]: next })) }}
      />
    );
  };

  if (loading) {
    return (
      <div className="space-y-3">
        <Skeleton className="h-6 w-48" />
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Skeleton className="h-72 w-full rounded-2xl" />
          <Skeleton className="h-72 w-full rounded-2xl" />
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h2 className="inline-flex items-center gap-2 text-base font-black tracking-tight text-foreground">
            <Sparkles className="h-4 w-4 text-primary" aria-hidden="true" />
            Scouted for you
          </h2>
          <p className="text-[11px] text-muted-foreground mt-0.5">Gigs from job boards, matched to your Passport</p>
          {scanSurface === "inline" && (liveRefreshing || lastRunAt) && (
            <p className="mt-0.5 flex items-center gap-1.5 text-[11px] text-muted-foreground" aria-live="polite">
              {liveRefreshing ? (
                <>
                  <KretopiaSpinner className="h-3 w-3" />
                  Checking the job boards…
                </>
              ) : (
                <>
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" aria-hidden />
                  Live · checked {formatDistanceToNow(new Date(lastRunAt!), { addSuffix: true }).replace("about ", "")}
                </>
              )}
            </p>
          )}
        </div>
        <div className="flex items-center gap-1.5">
          <Button size="sm" variant="ghost" className="min-h-11 min-w-11" onClick={() => setPrefsOpen(true)} title="Tune scout preferences" aria-label="Tune scout preferences">
            <SlidersHorizontal className="h-3.5 w-3.5" />
            <span className="ml-1.5 text-xs hidden sm:inline">Tune</span>
          </Button>
          {scanSurface === "inline" && (
            <Button size="sm" variant="outline" onClick={() => void scanNow()} disabled={scanning || liveRefreshing}>
              {scanning ? <KretoMark size="xs" state="active" /> : <RefreshCw className="h-3.5 w-3.5" />}
              <span className="ml-1.5 text-xs">Scan now</span>
            </Button>
          )}
        </div>
      </div>

      <ScoutPreferencesDialog
        open={prefsOpen}
        onOpenChange={setPrefsOpen}
        onSaved={() => { /* user can hit Scan now to re-run */ }}
      />

      {(progress.saved > 0 || progress.applied > 0 || progress.won > 0) && (
        <div className="flex flex-wrap gap-x-5 gap-y-2 border-y border-border/60 py-3" aria-label="Scout progress">
          <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
            <Bookmark className="h-3.5 w-3.5 text-energy" /> <strong className="text-foreground">{progress.saved}</strong> shortlisted
          </span>
          <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
            <CheckCircle2 className="h-3.5 w-3.5 text-energy" /> <strong className="text-foreground">{progress.applied}</strong> applied
          </span>
          <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
            <Trophy className="h-3.5 w-3.5 text-energy" /> <strong className="text-foreground">{progress.won}</strong> booked
          </span>
        </div>
      )}

      {gigs.length > 0 && (
        <div role="group" aria-label="Pay filter" className="flex flex-wrap items-center gap-2">
          {([
            { id: "all" as const, label: `All ${gigs.length}` },
            { id: "paid" as const, label: `Pay listed ${paidCount}` },
          ]).map((f) => (
            <Button
              key={f.id}
              type="button"
              size="sm"
              variant="ghost"
              aria-pressed={payFilter === f.id}
              onClick={() => setPayFilter(f.id)}
              className={cn(
                "min-h-11 rounded-full border px-3.5 text-xs font-semibold",
                payFilter === f.id
                  ? "border-energy/40 bg-energy/10 text-foreground"
                  : "border-border text-muted-foreground hover:text-foreground",
              )}
            >
              {f.id === "paid" && <Banknote className="mr-1 h-3.5 w-3.5" />}
              {f.label}
            </Button>
          ))}
        </div>
      )}

      {scanSurface === "inline" && scanUnavailable && !scanning && (
        <p className="rounded-xl border border-border bg-card px-3 py-2 text-[11px] text-muted-foreground" role="status">
          {scanUnavailable}
        </p>
      )}

      {scanSurface === "inline" && !scanUnavailable && scanNote && !scanning && (
        <p className="rounded-xl border border-border bg-card px-3 py-2 text-[11px] text-muted-foreground" role="status">
          {scanNote}
        </p>
      )}

      {scanSurface === "inline" && scanning && (
        <SmartWidget interactive={false} className="p-3">
          <div className="flex items-center gap-3">
            <KretoMark size="xs" state="active" className="shrink-0" />
            <div className="min-w-0">
              <p className="text-xs font-semibold text-foreground">Checking the job boards for roles that match your Passport…</p>
              <p className="text-[11px] text-muted-foreground">{scanElapsed}s elapsed — new gigs appear below as they're found</p>
            </div>
          </div>
        </SmartWidget>
      )}

      {gigs.length === 0 && !scanning ? (
        fallbackOpps.length > 0 ? (
          <div className="space-y-3">
            <p className="text-[11px] text-muted-foreground">
              Your first scan is still warming up. Meanwhile, these are the latest open gigs on Kretopia:
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {fallbackOpps.map((o) => (
                <button
                  key={o.id}
                  type="button"
                  onClick={() => navigate("/scout?tab=marketplace")}
                  className="text-left rounded-2xl border border-border bg-card p-4 transition-all hover:border-energy/40 hover:shadow-lg hover:shadow-energy/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-energy"
                >
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="font-bold text-sm leading-tight line-clamp-2 text-foreground">{o.title}</h3>
                    {o.type && (
                      <Badge className="h-5 text-[10px] bg-energy/15 text-energy border-energy/30 shrink-0 capitalize">
                        {o.type}
                      </Badge>
                    )}
                  </div>
                  <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-muted-foreground">
                    {o.location && (
                      <span className="inline-flex items-center gap-1">
                        <MapPin className="h-3 w-3" />{o.location}
                      </span>
                    )}
                    {hasRealCompensation(o.compensation) && <span>· {o.compensation}</span>}
                  </div>
                  <span className="mt-3 inline-flex items-center gap-1 text-[11px] font-semibold text-energy">
                    View in Open Gigs <ExternalLink className="h-3 w-3" />
                  </span>
                </button>
              ))}
            </div>
          </div>
        ) : (
          <Card className="p-6 text-center text-sm text-muted-foreground border-dashed">
            {listError ? (
              <>
                Couldn't load your scouted gigs.{" "}
                <button type="button" className="font-semibold text-foreground underline underline-offset-2" onClick={() => void queryClient.invalidateQueries({ queryKey })}>
                  Try again
                </button>
              </>
            ) : (
              <>
                No gigs match your Passport right now. Tap <span className="font-semibold text-foreground">Scan now</span> to check the job boards for roles that match your skills.
                <span className="mt-2 block text-xs">
                  Scout only lists gigs that fit your Passport, so nothing is added to fill the list.{" "}
                  {profile && (!profile.role?.trim() || passportFields.length === 0) && (
                    <>
                      <Link to="/profile" className="font-semibold text-foreground underline underline-offset-2">Add your role and professional skills</Link> to your Passport so Scout knows what work is yours. Every opening stays in All Sources meanwhile.
                    </>
                  )}
                </span>
              </>
            )}
          </Card>
        )
      ) : limit ? (
        <>
        {/* Compact embed (e.g. Today's "More from today") — carousel only, no hero. */}
        <Carousel opts={{ align: "start", dragFree: true, duration: reducedMotion ? 0 : 20 }} className="w-full" aria-label="Scouted gigs">
          <CarouselContent className="-ml-3">
            {gigs.slice(0, limit).map((g) => (
              <CarouselItem key={g.id} className="pl-3 basis-[85%] sm:basis-[60%]">
                {renderGigCard(g)}
              </CarouselItem>
            ))}
          </CarouselContent>
        </Carousel>
        {gigs.length > limit && (
          <a
            href="/opportunities"
            className="mt-1 inline-flex items-center justify-center w-full rounded-xl border border-border bg-card hover:border-energy/40 hover:bg-energy/[0.04] transition-colors px-4 py-3 text-sm font-semibold text-foreground gap-2"
          >
            See all {gigs.length} scouted gigs
            <ExternalLink className="h-3.5 w-3.5 text-energy" />
          </a>
        )}
        </>
      ) : visibleGigs.length === 0 ? (
        <Card className="p-6 text-center text-sm text-muted-foreground border-dashed">
          None of your {gigs.length} scouted gigs state their pay.{" "}
          <button type="button" className="font-semibold text-foreground underline underline-offset-2" onClick={() => setPayFilter("all")}>
            Show all
          </button>
        </Card>
      ) : (
        <>
        {/* Every gig, one card each, in a carousel rather than a card wall. */}
        {visibleGigs.length > GROUPING_THRESHOLD && <ScoutedGigsByCraft gigs={visibleGigs} renderCard={renderGigCard} own={passportFields} />}
        {visibleGigs.length > 0 && visibleGigs.length <= GROUPING_THRESHOLD && (
          <div className="relative">
            <Carousel setApi={setCarouselApi} opts={{ align: "start", dragFree: true, duration: reducedMotion ? 0 : 20 }} className="w-full" aria-label="More scouted gigs">
              <CarouselContent className="-ml-3">
                {visibleGigs.map((g) => (
                  <CarouselItem key={g.id} className="pl-3 basis-[85%] sm:basis-[46%] lg:basis-[31%]">
                    {renderGigCard(g)}
                  </CarouselItem>
                ))}
              </CarouselContent>
              <CarouselPrevious variant="glass" className="hidden sm:flex -left-3" aria-label="Previous — scouted gigs" />
              <CarouselNext variant="glass" className="hidden sm:flex -right-3" aria-label="Next — scouted gigs" />
            </Carousel>
            <CarouselPositionDots api={carouselApi} label="Scouted gigs" className="mt-2" />
          </div>
        )}
        </>
      )}

      {/* In-app detail modal — compact, centered, no big hero/whitespace */}
      <Dialog open={!!openGig} onOpenChange={(o) => !o && setOpenGig(null)}>
        <DialogContent className="max-w-lg p-0">
          {openGig && (
            <>
              <DialogHeader className="p-4 pb-3 border-b border-border">
                <div className="flex items-start gap-3">
                  <div className="h-11 w-11 rounded-xl overflow-hidden shrink-0 bg-gradient-to-br from-energy/30 via-primary/10 to-background flex items-center justify-center">
                    {openGig.image_url && !brokenImageIds.has(openGig.id) ? (
                      <img
                        src={openGig.image_url}
                        alt={openGig.title}
                        className="h-full w-full object-cover"
                        onError={() => markImageBroken(openGig.id)}
                      />
                    ) : (
                      <KretoScene scene="scout" size="thumb" className="h-full w-full" />
                    )}
                  </div>
                  <div className="min-w-0 flex-1 text-left">
                    <DialogTitle className="text-base font-black leading-tight text-foreground line-clamp-2 pr-6">
                      {openGig.title}
                    </DialogTitle>
                    <div className="flex items-center gap-1.5 flex-wrap mt-1 text-xs text-muted-foreground">
                      {openGig.company && <span className="font-medium text-foreground/80">{openGig.company}</span>}
                      {openGig.location && (
                        <span className="flex items-center gap-0.5">
                          <MapPin className="h-3 w-3" />{openGig.location}
                        </span>
                      )}
                      {openGig.remote && <Badge variant="outline" className="h-4 text-[9px] px-1">Remote</Badge>}
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-2">
                      <SourceLine gig={openGig} />
                      <StateChip state={gigStates.get(openGig.id)} />
                    </div>
                  </div>
                </div>
              </DialogHeader>

              <div className="p-4 space-y-3.5">
                <ScoutEvidence gig={openGig} />

                <div>
                  {enriching ? (
                    <div className="space-y-2">
                      <Skeleton className="h-3.5 w-full" />
                      <Skeleton className="h-3.5 w-full" />
                      <Skeleton className="h-3.5 w-3/4" />
                    </div>
                  ) : openGig.full_description ? (
                    <MiniMarkdown md={openGig.full_description} />
                  ) : openGig.description ? (
                    <p className="text-sm text-foreground/90 whitespace-pre-wrap">{openGig.description}</p>
                  ) : (
                    <p className="text-sm text-muted-foreground italic">No additional details available.</p>
                  )}
                </div>

                {hasRealCompensation(openGig.compensation) && (
                  <div className="rounded-lg border border-border bg-muted/30 px-3 py-1.5 text-xs">
                    <span className="text-[9px] uppercase font-bold text-muted-foreground tracking-wider mr-2">Comp</span>
                    {openGig.compensation}
                  </div>
                )}

                {/* Cover letter — collapsed until drafted, keeps the modal short by default */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-xs font-bold">Cover letter</h3>
                    <div className="flex items-center gap-1.5">
                      <Button
                        size="sm"
                        variant="ghost"
                        className="min-h-11 text-xs px-3"
                        onClick={() => {
                          window.dispatchEvent(new CustomEvent("thrive-copilot:open", {
                            detail: {
                              prompt: `Help me think through this opportunity: "${openGig.title}"${openGig.company ? ` at ${openGig.company}` : ""}. What's the strongest angle for my pitch?`,
                              context: {
                                scouted_gig_id: openGig.id,
                                opportunity_title: openGig.title,
                                opportunity_source: openGig.source_name || openGig.source,
                                opportunity_source_url: openGig.source_url,
                              },
                            },
                          }));
                        }}
                      >
                        <Sparkles className="h-3 w-3 mr-1" />
                        Open in Kreto
                      </Button>
                      {!coverLetter && (
                        <Button size="sm" variant="outline" className="min-h-11 text-xs px-3" onClick={draftLetter} disabled={drafting}>
                          {drafting ? <KretoMark size="xs" state="active" className="mr-1" /> : <Sparkles className="h-3 w-3 mr-1" />}
                          Draft
                        </Button>
                      )}
                    </div>
                  </div>
                  {drafting ? (
                    <div className="space-y-1.5"><Skeleton className="h-3.5 w-full" /><Skeleton className="h-3.5 w-3/4" /></div>
                  ) : coverLetter ? (
                    <Textarea value={coverLetter} onChange={(e) => setCoverLetter(e.target.value)} rows={5} className="text-sm" />
                  ) : null}
                </div>
              </div>

              {/* Footer actions */}
              <div className="p-4 pt-0 space-y-2">
                <div className="grid grid-cols-2 gap-2">
                  {openGig.contact_email ? (
                    <Button asChild size="sm" variant="default" className={KREPAY_CTA} onClick={trackApplyClick}>
                      <a href={`mailto:${openGig.contact_email}?subject=${encodeURIComponent(`RE: ${openGig.title}`)}&body=${encodeURIComponent(coverLetter)}`}>
                        <Mail className="h-3.5 w-3.5 mr-1.5" />Email apply
                      </a>
                    </Button>
                  ) : (
                    <Button asChild size="sm" variant="default" className={KREPAY_CTA} onClick={trackApplyClick}>
                      <a href={openGig.apply_url || openGig.source_url} target="_blank" rel="noopener noreferrer">
                        <Send className="h-3.5 w-3.5 mr-1.5" />Apply on site
                      </a>
                    </Button>
                  )}
                  <Button size="sm" onClick={markApplied} variant="outline" className={KREPAY_CTA_QUIET}>
                    <ShieldCheck className="h-3.5 w-3.5 mr-1.5" />I applied
                  </Button>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <Button size="sm" variant="ghost" className="min-h-11 text-xs" onClick={() => setOutcome("won")}>Won</Button>
                  <Button size="sm" variant="ghost" className="min-h-11 text-xs" onClick={() => setOutcome("lost")}>Lost</Button>
                  <Button size="sm" variant="ghost" className="min-h-11 text-xs" onClick={() => setOutcome("ghosted")}>Ghosted</Button>
                </div>
                <a
                  href={openGig.source_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center justify-center gap-1.5 text-[10px] text-muted-foreground hover:text-foreground transition pt-0.5"
                >
                  <ExternalLink className="h-3 w-3" />
                  Verify on {openGig.source_name || openGig.source}
                </a>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
