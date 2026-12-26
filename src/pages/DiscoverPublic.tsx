import { useEffect, useRef, useState, type ReactNode } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { SEO } from "@/components/SEO";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { safeHref } from "@/lib/safeUrl";
import { getEventTiming } from "@/lib/eventTime";
import { WrappedShell } from "@/components/wrapped/WrappedShell";
import { KretopiaIcon } from "@/components/pricing/KretopiaIcon";
import { DEFAULT_SEARCH_SCOPE, type SearchScope } from "@/lib/heroSearchScope";
import { hasRealCompensation } from "@/lib/scoutPay";
import { FeaturePageHeader } from "@/components/public/PublicPageHeader";
import { GlassCta, JOIN_LABEL, OutlineCta } from "@/components/public/PublicCta";
import { SectionHead } from "@/components/landing/kretopia/SectionHead";
import { ClosingCta } from "@/components/landing/kretopia/ClosingCta";
import { UnifiedSearchDropdown } from "@/components/search/UnifiedSearchDropdown";
import { ScoutGigCard, ScoutPill, compactDetails } from "@/components/scout/ScoutGigCard";
import { CreatorPassportCard } from "@/components/discover/CreatorPassportCard";
import { EventCard, type EventItem } from "@/pages/Events";
import { Skeleton } from "@/components/ui/skeleton";
import "@/components/landing/kretopia/landing-sections.css";
import "./DiscoverPublic.css";

/** The search's own topics (heroSearchScope): "scout" is the one for open opportunities. */
const SCOPES: readonly SearchScope[] = ["all", "scout", "people", "events", "soundstages"];
const SHOWN = 4;
const FORMATS = [
  { icon: "soundstage", name: "Live Rooms", text: "Meet, exchange and collaborate in real time." },
  { icon: "chat", name: "Speed Sessions", text: "Make new professional connections through short live conversations." },
  { icon: "microphone", name: "Auditions", text: "Present your work or discover talent for your next project." },
] as const;

// The public feeds do not expose a test flag. Exclude explicitly labelled fixtures.
const publicLabel = (label: string | null) =>
  !!label?.trim() && !/^(?:\[|\()?(?:test|testing|demo|dummy|fixture|e2e|sample|placeholder)(?:\d+)?(?:\b|_)/i.test(label.trim());

/** Only what a signed-out visitor can already read: the same public sources as Scout's feed, the landing's creators and the Events page. */
const usePublicOpportunities = () =>
  useQuery({
    queryKey: ["discover-public", "opportunities"],
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const today = new Date().toISOString().slice(0, 10);
      const { data, error } = await supabase
        .from("opportunities")
        .select("id, title, description, type, compensation, location, skills, duration, barter_offering, barter_requesting, application_deadline, image_url, scouted_by, claim_status")
        .in("status", ["active", "open"])
        .or(`application_deadline.is.null,application_deadline.gte.${today}`)
        .order("created_at", { ascending: false })
        .limit(SHOWN * 2);
      if (error) throw error;
      return (data ?? [])
        .filter((row) => publicLabel(row.title) && (!row.application_deadline || row.application_deadline >= today))
        .map((row) => ({ ...row, cover: safeHref(row.image_url) }))
        .sort((a, b) => Number(!!b.cover) - Number(!!a.cover))
        .slice(0, SHOWN);
    },
  });

const usePublicCreators = () =>
  useQuery({
    queryKey: ["discover-public", "creators"],
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("get_public_creator_showcase", { _limit: SHOWN * 2 });
      if (error) throw error;
      const people = (data ?? []).filter((person) => publicLabel(person.full_name));
      if (!people.length) return [];

      // Keep the showcase's eligibility rules. Only the public view supplies the optional covers.
      const { data: covers } = await supabase.from("public_profiles_safe")
        .select("user_id, cover_image_url, location, id_verified")
        .in("user_id", people.map((person) => person.user_id));
      return people.map((person) => {
        const profile = covers?.find((row) => row.user_id === person.user_id);
        return { ...person, cover_image_url: profile?.cover_image_url, location: profile?.location ?? null, id_verified: profile?.id_verified ?? null };
      }).sort((a, b) => Number(!!b.cover_image_url) - Number(!!a.cover_image_url)).slice(0, SHOWN);
    },
  });

const usePublicEvents = () =>
  useQuery({
    queryKey: ["discover-public", "events"],
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const now = new Date().toISOString();
      const { data, error } = await supabase
        .from("creative_jams")
        .select("id, title, description, category, venue_name, venue_address, start_time, end_time, timezone, max_participants, created_by, is_ticketed, ticket_price, ticket_currency, event_type, cover_image_url, status, event_mode")
        .eq("is_public", true)
        .in("status", ["upcoming", "active"])
        .or(`end_time.gt.${now},and(end_time.is.null,start_time.gte.${now})`)
        .order("start_time", { ascending: true })
        .limit(SHOWN * 2);
      if (error) throw error;
      const rows = (data ?? []).filter((row) => {
        const timing = getEventTiming(row);
        return publicLabel(row.title) && (timing.upcoming || (timing.active && row.end_time));
      }).slice(0, SHOWN);
      if (!rows.length) return [];
      const ids = rows.map((row) => row.id);
      const counts: Record<string, number> = {};
      const [{ data: going, error: countError }, { data: hosts }] = await Promise.all([
        supabase.from("jam_participants").select("jam_id").in("jam_id", ids).eq("status", "going"),
        supabase.from("public_profiles_safe").select("user_id, full_name").in("user_id", rows.map((row) => row.created_by)),
      ]);
      if (countError) throw countError;
      (going ?? []).forEach((row) => {
        counts[row.jam_id] = (counts[row.jam_id] || 0) + 1;
      });
      return rows.map((row) => ({
        ...row,
        participant_count: counts[row.id] || 0,
        creator_name: hosts?.find((host) => host.user_id === row.created_by)?.full_name || "Kretopia member",
        my_status: null,
      })) as unknown as EventItem[];
    },
  });

const Cards = ({ loading, error, count, empty, children }: { loading: boolean; error: boolean; count: number; empty: string; children: ReactNode }) => {
  if (loading) {
    return (
      <div className="kt-disc-grid" aria-busy="true" aria-label="Loading">
        {Array.from({ length: SHOWN }, (_, i) => (
          <Skeleton key={i} className="kt-disc-skeleton" />
        ))}
      </div>
    );
  }
  if (error || count === 0) {
    return (
      <p className="kt-disc-note" role="status">
        {error ? "This list could not be loaded right now. Please try again in a moment." : empty}
      </p>
    );
  }
  return <ul className="kt-disc-grid">{children}</ul>;
};

const Actions = ({ children, accountNote }: { children: ReactNode; accountNote?: string }) => {
  const { user } = useAuth();
  return (
    <div className="kt-disc-actions">
      {children}
      {!user && accountNote && <p className="w-full text-sm text-muted-foreground">{accountNote}</p>}
    </div>
  );
};

const DiscoverPublic = () => {
  const navigate = useNavigate();
  const { hash, key } = useLocation();
  const searchRef = useRef<HTMLDivElement>(null);
  const [query, setQuery] = useState("");
  const [scope, setScope] = useState<SearchScope>(DEFAULT_SEARCH_SCOPE);
  const opportunities = usePublicOpportunities();
  const creators = usePublicCreators();
  const events = usePublicEvents();

  useEffect(() => {
    if (hash !== "#discover-search") return;
    searchRef.current?.scrollIntoView({ block: "center" });
    searchRef.current?.querySelector("input")?.focus({ preventScroll: true });
  }, [hash, key]);

  return (
    <div className="landing-theme isolate">
      <SEO
        title="Discover — Kretopia"
        description="Discover creative professionals, open opportunities, events and live sessions across the creative economy."
      />
      <FeaturePageHeader
        eyebrow="DISCOVER KRETOPIA"
        title="What are you"
        accentTitle="looking for?"
        subtitle="Explore creative opportunities, discover people, find events and connect through live creative sessions. See what's happening across the creative economy."
        editorial
        allowOverflow
        tabs={
          <div id="discover-search" ref={searchRef} className="relative z-[1000] mx-auto w-full max-w-[48rem] text-left">
            <UnifiedSearchDropdown
              variant="hero"
              className="max-sm:[&_[data-scope-pill]]:px-2"
              intentSearch
              scopeSearch
              scopes={SCOPES}
              scoutLabel="Opportunities"
              scope={scope}
              onScopeChange={setScope}
              placeholder="Search Kretopia..."
              value={query}
              onValueChange={setQuery}
            />
          </div>
        }
      />

      <div className="kt kt-discover">
        <section className="kt-sec kt-after-hero" aria-labelledby="disc-opp-title">
          <div className="kt-wrap">
            <SectionHead
              id="disc-opp-title"
              eyebrow="I — Opportunities"
              title="Explore open"
              accent="opportunities."
              side="Discover creative jobs, commissions, project briefs and open calls. Find work that fits your expertise or share your next project with the creative community."
            />
            <Cards loading={opportunities.isLoading} error={opportunities.isError} count={opportunities.data?.length ?? 0} empty="There are no open opportunities to show right now.">
              {(opportunities.data ?? []).map((opp) => (
                <li key={opp.id}>
                  <ScoutGigCard
                    title={opp.title}
                    company={null}
                    art={{ title: opp.title, excerpt: opp.description }}
                    coverImageUrl={opp.cover}
                    href={`/opportunity/${opp.id}`}
                    pills={<ScoutPill tone="origin">Kretopia</ScoutPill>}
                    pay={opp.compensation}
                    location={opp.location}
                    tags={
                      <>
                        {opp.type && <ScoutPill tone="type">{opp.type}</ScoutPill>}
                        {(opp.skills ?? []).slice(0, 3).map((skill) => (
                          <ScoutPill key={skill}>{skill}</ScoutPill>
                        ))}
                      </>
                    }
                    trust={
                      <ScoutPill tone="origin">
                        {opp.scouted_by && (opp.claim_status ?? "unclaimed") === "unclaimed" ? "Scouted · not claimed yet" : "Kretopia listing"}
                      </ScoutPill>
                    }
                    apply={{ label: "View gig", to: `/opportunity/${opp.id}` }}
                    brief={{ text: opp.description }}
                    details={compactDetails([
                      opp.location && { label: "Location", value: opp.location },
                      hasRealCompensation(opp.compensation) && { label: "Pay", value: opp.compensation },
                      opp.type && { label: "Type", value: opp.type },
                      opp.duration && { label: "Duration", value: opp.duration },
                      (opp.skills ?? []).length > 0 && { label: "Skills", value: (opp.skills ?? []).join(" · ") },
                      opp.barter_offering && { label: "Offering", value: opp.barter_offering },
                      opp.barter_requesting && { label: "Looking for", value: opp.barter_requesting },
                    ])}
                    opportunity={{
                      title: opp.title,
                      company: null,
                      location: opp.location,
                      pay: hasRealCompensation(opp.compensation) ? opp.compensation : null,
                      category: opp.type,
                      source: "Kretopia",
                      description: opp.description,
                    }}
                  />
                </li>
              ))}
            </Cards>
            <Actions>
              <GlassCta to="/scout?tab=all">View all opportunities</GlassCta>
              <OutlineCta to="/post-opportunity">Post an opportunity</OutlineCta>
            </Actions>
          </div>
        </section>

        <section className="kt-sec" aria-labelledby="disc-people-title">
          <div className="kt-wrap">
            <SectionHead
              id="disc-people-title"
              eyebrow="II — People"
              title="Discover who's"
              accent="behind the work."
              side="Explore Creative Passports, discover professional experience, portfolios and credits. Meet potential collaborators, find relevant expertise and connect with people whose work complements your own."
            />
            <Cards loading={creators.isLoading} error={creators.isError} count={creators.data?.length ?? 0} empty="There are no public Creative Passports to show right now.">
              {(creators.data ?? []).map((person) => (
                <li key={person.user_id}>
                  <CreatorPassportCard
                    profile={{ ...person, cover_image_url: person.cover_image_url || person.avatar_url }}
                    onOpen={() => navigate(`/profile/${person.user_id}`)}
                  />
                </li>
              ))}
            </Cards>
            <Actions accountNote="Sign in to use Find talent.">
              <GlassCta to="/match?tab=browse&view=grid">Explore people</GlassCta>
              <OutlineCta to="/talent-finder">Find talent</OutlineCta>
            </Actions>
          </div>
        </section>

        <section className="kt-sec" aria-labelledby="disc-events-title">
          <div className="kt-wrap">
            <SectionHead
              id="disc-events-title"
              eyebrow="III — Events"
              title="See what's"
              accent="happening."
              side="Discover festivals, exhibitions, workshops, screenings and industry gatherings. Find events worth attending, meet creative communities or bring people together around an event of your own."
            />
            <Cards loading={events.isLoading} error={events.isError} count={events.data?.length ?? 0} empty="There are no public events to show right now.">
              {(events.data ?? []).map((event) => (
                <li key={event.id}>
                  <EventCard event={event} onClick={() => navigate(`/event/${event.id}`)} />
                </li>
              ))}
            </Cards>
            <Actions accountNote="Sign in to host an event.">
              <GlassCta to="/events">View all events</GlassCta>
              <OutlineCta to="/events/manage">Host an event</OutlineCta>
            </Actions>
          </div>
        </section>

        <section className="kt-sec" aria-labelledby="disc-stages-title">
          <div className="kt-wrap">
            <SectionHead
              id="disc-stages-title"
              eyebrow="IV — SoundStages"
              title="Make connections"
              accent="in real time."
              side="Meet creative professionals through live sessions, conversations and auditions. Introduce your work, discover talent and turn meaningful exchanges into future collaborations."
            />
            <WrappedShell titleId="disc-formats" title="SoundStages formats" eyebrow="SoundStages" showHeader={false} brandFooter={false}>
              <dl className="grid gap-6 md:grid-cols-3">
                {FORMATS.map(({ icon, name, text }) => (
                  <div key={name}>
                    <dt className="flex items-center gap-2 text-lg font-bold text-foreground">
                      <KretopiaIcon name={icon} aria-hidden />
                      {name}
                    </dt>
                    <dd className="mt-2 text-sm leading-relaxed text-muted-foreground">{text}</dd>
                  </div>
                ))}
              </dl>
            </WrappedShell>
            <Actions accountNote="Sign in to see and join live sessions.">
              <GlassCta to="/stages">Explore SoundStages</GlassCta>
            </Actions>
          </div>
        </section>

        <ClosingCta
          lead="Be part of"
          phrases={["what happens next."]}
          text="Whether you're creating, collaborating, hiring or bringing people together, find your place in Kretopia's creative ecosystem."
          primary={{ label: JOIN_LABEL, to: "/auth?tab=signup" }}
          secondary={{ label: "Keep exploring", to: "#discover-search" }}
        />
      </div>
    </div>
  );
};

export default DiscoverPublic;
