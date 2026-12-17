import { useEffect, useState, useRef, useMemo } from "react";
import { PassportServices } from "@/components/booking/PassportServices";
import { Link, useNavigate } from "react-router-dom";
import { useNavigateWithReturn, useRestoreReturnScroll } from "@/hooks/usePassportReturn";
import { Button } from "@/components/ui/button";
import { CtaButton } from "@/components/ui/cta-button";
import { Avatar, AvatarImage, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { MediaPlayerModal } from "@/components/profile/MediaPlayerModal";
import { PassportShowcase } from "@/components/passport/PassportShowcase";
import { ClaimProfileDialog } from "@/components/profile/ClaimProfileDialog";
import { EPKShareToolbar } from "@/components/epk/EPKShareToolbar";
import { PassportExpertise } from "@/components/passport/PassportExpertise";
import { PassportDetails } from "@/components/passport/PassportDetails";
import { buildPassportDetails } from "@/lib/passport/passportDetails";
import { PassportPageHeader } from "@/components/passport/PassportPageHeader";
import { passportNavFor } from "@/lib/passport/passportNav";
import { PassportCreditsTrust } from "@/components/passport/PassportCreditsTrust";
import { summarizeCreditsTrust } from "@/lib/passport/creditsTrust";
import { PassportClaimCreditsDialog } from "@/components/passport/PassportClaimCreditsDialog";
import { useEpkPdfDownload } from "@/hooks/useEpkPdfDownload";
import { PassportOriginalEPK } from "@/components/epk/PassportOriginalEPK";
import { PassportCollaborationActions, PassportCollaborationCta } from "@/components/passport/PassportCollaborationCta";
import { EPKReviews } from "@/components/epk/EPKReviews";
import { PublicPassportHero, type PublicPassportOwner } from "@/components/passport/PublicPassportHero";
import { PublicProfileWrapped } from "@/components/profile/PublicProfileWrapped";
import { PassportHiringGlance } from "@/components/passport/PassportHiringGlance";
import { HireMeTrustBar } from "@/components/passport/HireMeTrustBar";
import { classifyCreditEvidence, creditEvidenceBasis, type CreditEvidenceStatus } from "@/lib/passport/creditEvidence";
import { buildExpertise } from "@/lib/passport/expertise";
import { claimableProjects, projectPagePath } from "@/lib/passport/claimableProjects";
import { publicPassportPath } from "@/lib/passport/passportNav";
import { buildHiringGlance, type GlanceCounts } from "@/lib/passport/hiringGlance";
import { ModelStrip } from "@/components/passport/model/ModelStrip";
import { VideoIntroSection } from "@/components/profile/VideoIntroSection";
import { RateCardSection } from "@/components/profile/RateCardSection";
import { getMediaThumbnail } from "@/lib/mediaUtils";
import { DirectMessageDialog } from "@/components/DirectMessageDialog";
import { StartProjectFromMatchDialog } from "@/components/project/StartProjectFromMatchDialog";
import { InviteToProjectDialog } from "@/components/project/InviteToProjectDialog";
import { PassportLoader } from "@/components/passport/PassportLoader";
import { notifyUser } from "@/lib/notifyUser";
import { toast } from "sonner";
import {
  MapPin, 
  Globe, 
  Calendar, 
  ExternalLink,
  Play,
  Music,
  Image as ImageIcon,
  Star,
  Award,
  Sparkles,
  UserCheck,
  ArrowRight,
  Package,
  Download,
  MessageCircle,
  UserPlus2,
} from "lucide-react";
import { Fingerprint } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { SEO } from "@/components/SEO";
import { APP_URL } from "@/lib/constants";
import { useSharedFooter } from "@/components/layout/sharedFooter";

interface Profile {
  full_name: string;
  role: string;
  bio: string;
  location: string;
  avatar_url: string;
  user_id: string;
  website?: string;
  calendly_url?: string;
  linkedin_url?: string;
  instagram_url?: string;
  twitter_url?: string;
  youtube_url?: string;
  spotify_url?: string;
  behance_url?: string;
  imdb_url?: string;
  soundcloud_url?: string;
  average_rating?: number;
  total_reviews?: number;
  achievement_badges?: string[];
  verification_tier?: string;
  verification_status?: string;
  professional_skills?: any;
  passion_skills?: any;
  collab_intent?: string;
  rate_range?: string;
  is_claimed?: boolean;
  cover_image_url?: string;
  job_title?: string;
  video_intro_url?: string | null;
  headline?: string | null;
  username?: string | null;
  sub_roles?: string[] | null;
  profile_frame?: string | null;
  availability_status?: string | null;
  availability_note?: string | null;
  id_verified?: boolean;
  email_verified?: boolean;
  phone_verified?: boolean;
  payment_verified?: boolean;
  hourly_rate?: number;
  project_rate?: number;
  rate_currency?: string;
  avg_response_hours?: number;
}

interface PortfolioItem {
  id: string;
  title: string;
  description?: string;
  media_url: string;
  media_type: string;
  thumbnail_url?: string;
}

interface Credit {
  id: string;
  project_name?: string;
  title?: string;
  role: string;
  year?: number;
  platform?: string;
  source?: string;
  thumbnail_url?: string;
  primary_media_url?: string;
  credit_category?: string;
  verification_status?: string | null;
  endorsement_count?: number | null;
  /** How the evidence reads (verified / co-signed / publicly sourced / pending / self-declared). */
  evidence?: CreditEvidenceStatus;
  basis?: string;
  isVerified?: boolean;
}

interface IndustryStat {
  id: string;
  title: string;
  value?: string;
  stat_type: string;
  issuer?: string;
}

// Decode HTML entities from scraped data
const decodeHtmlEntities = (text: string): string => {
  if (!text) return text;
  return text
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(parseInt(n)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_, n) => String.fromCharCode(parseInt(n, 16)))
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'");
};

interface PublicPassportViewProps {
  userId?: string;
  /**
   * Drawn inside another page (the owner's own Passport) instead of as a page of its own: no SEO tags, no full-height
   * frame, no site footer. The document itself, and the data it reads, are exactly the public ones.
   */
  embedded?: boolean;
  /** Changes whenever the owner saved something, so the document reloads from the database. */
  refreshKey?: unknown;
  /**
   * The owner's controls, drawn on the Passport card itself (see PublicPassportOwner). Ignored unless the signed-in user is the
   * owner of this Passport, so passing it can never show them to anyone else.
   */
  owner?: PublicPassportOwner;
}

/**
 * The Passport as anyone sees it. The signed-in owner sees this same document, with their own controls added around it, so the
 * two can never drift apart. It reads only public-safe data (`public_profiles_safe`, confirmed press, public credits), so
 * nothing private is fetched into it and hidden afterwards.
 */
export const PublicPassportView = ({ userId, embedded = false, refreshKey, owner }: PublicPassportViewProps) => {
  // Under the app's shared footer the page does not draw its own small one as well.
  const sharedFooter = useSharedFooter();
  const navigate = useNavigate();
  const openWithReturn = useNavigateWithReturn();
  useRestoreReturnScroll();
  const [profile, setProfile] = useState<Profile | null>(null);
  const [portfolioItems, setPortfolioItems] = useState<PortfolioItem[]>([]);
  const [pressLinks, setPressLinks] = useState<any[]>([]);
  const [awards, setAwards] = useState<any[]>([]);
  const [credits, setCredits] = useState<Credit[]>([]);
  // True totals from the database: `credits` only holds the newest 12.
  const [glanceCounts, setGlanceCounts] = useState<GlanceCounts>({});
  const [bookable, setBookable] = useState(false);
  const glance = useMemo(
    () =>
      buildHiringGlance(
        credits
          .filter((c) => c.source !== 'portfolio')
          .map((c) => ({
            id: c.id,
            project_name: c.project_name,
            title: c.title,
            role: c.role,
            year: c.year,
            forcedEvidence: c.evidence,
            forcedBasis: c.basis,
          })),
        glanceCounts,
      ),
    [credits, glanceCounts],
  );
  // Verified and Co-signed first: the totals come from the database, the rest from the credits that were loaded.
  const creditsTrust = useMemo(
    () => summarizeCreditsTrust(credits.filter((c) => c.source !== 'portfolio').map((c) => ({ evidence: (c.evidence ?? 'self_claimed') as CreditEvidenceStatus })), glanceCounts),
    [credits, glanceCounts],
  );
  const [industryStats, setIndustryStats] = useState<IndustryStat[]>([]);
  const [digitalProducts, setDigitalProducts] = useState<any[]>([]);
  const [reviews, setReviews] = useState<any[]>([]);
  const [currentUserId, setCurrentUserId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [selectedItem, setSelectedItem] = useState<PortfolioItem | null>(null);
  const [showClaimDialog, setShowClaimDialog] = useState(false);
  const [bioExpanded, setBioExpanded] = useState(false);
  const [connectionStatus, setConnectionStatus] = useState<'none' | 'pending' | 'connected'>('none');
  const [isConnecting, setIsConnecting] = useState(false);
  const [messageOpen, setMessageOpen] = useState(false);
  const [collaborateOpen, setCollaborateOpen] = useState(false);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [claimOpen, setClaimOpen] = useState(false);
  const [ownProjectNames, setOwnProjectNames] = useState<ReadonlySet<string>>(new Set());
  const shareRef = useRef<HTMLDivElement>(null);
  // What the PDF is made of. Built here, above the early returns, because the download hook that uses it runs on every render.
  const epkPdfData = useMemo(
    () => profile ? {
      profile,
      credits,
      awards,
      pressLinks,
      industryStats,
      reviews: reviews.map((r: any) => ({
        reviewer_name: r.reviewer_name || r.reviewer?.full_name,
        rating: r.rating,
        review_text: r.review_text,
      })),
    } : null,
    [profile, credits, awards, pressLinks, industryStats, reviews],
  );
  const pdf = useEpkPdfDownload(userId, epkPdfData);

  // Check if current user is the profile owner
  useEffect(() => {
    supabase.auth.getUser().then(({ data }) => {
      setCurrentUserId(data.user?.id || null);
    }).catch(() => {});
  }, []);

  useEffect(() => {
    const fetchPublicProfile = async () => {
      if (!userId) {
        setNotFound(true);
        setLoading(false);
        return;
      }

      try {
        // Public read goes through the safe view — RLS on the base `profiles`
        // table is owner-only as of migration 20260502224404 (deliberately
        // hardened; the old "RLS allows public read" assumption this line
        // used to rely on no longer holds). public_profiles_safe is the
        // existing, already-granted-to-anon safe path (same one HandleResolver
        // and Circle's Browse tab already use). Its column list is a subset
        // of what this page used to request — see CreatorEPK's field-gap note
        // in docs/reports/PASSPORT_AND_CONVERSION_AUDIT.md for what's temporarily absent
        // (is_claimed, website, calendly_url, collab_intent, rate_range,
        // average_rating, total_reviews, achievement_badges, passion_skills,
        // icdb_creator_id, job_title, sub_roles, model_stats, mother_agency,
        // model_unions, model_categories) until a follow-up migration extends
        // the view. Every downstream usage of these fields already handles
        // undefined gracefully (optional chaining / conditional rendering),
        // confirmed by reading each call site before making this change.
        const { data: profileData, error: profileError } = await supabase
          .from('public_profiles_safe')
          // Select the active safe-view shape instead of naming columns from a
          // newer schema snapshot. This keeps public Passports available while
          // production migrations propagate, without reading the base table.
          .select('*')
          .eq('user_id', userId)
          .maybeSingle();

        if (profileError || !profileData) {
          console.error('Profile not found:', profileError);
          setNotFound(true);
          setLoading(false);
          return;
        }

        setProfile(profileData as Profile);

        // Fetch all data in parallel
        // A portfolio piece is not a credit, and `source` can be NULL, which `.neq` would silently drop.
        const notPortfolio = 'source.is.null,source.neq.portfolio';
        const [portfolioRes, pressRes, awardsRes, creditsRes, statsRes, productsRes, icdbRes, reviewsRes, totalRes, earliestRes, bookingRes] = await Promise.all([
          // Portfolio items (from credits with source=portfolio)
          supabase
            .from('credits')
            .select('id, project_name, description, primary_media_url, media_type, thumbnail_url')
            .eq('user_id', userId)
            .eq('source', 'portfolio')
            .order('created_at', { ascending: false })
            .limit(9),
          
          // Press links
          supabase
            .from('press_links')
            .select('id, title, publication, url, image_url')
            .eq('user_id', userId)
            // Only what the owner confirmed. If this column does not exist yet the read fails and the list stays empty: closed, not open.
            .not('owner_confirmed_at', 'is', null)
            .limit(4),
          
          // Awards
          supabase
            .from('awards')
            .select('id, title, organization, year')
            .eq('user_id', userId)
            .limit(4),
          
          // All Credits (work history) — include thumbnail + media
          supabase
            .from('credits')
            .select('id, project_name, role, year, platform, verification_status, ai_confidence, endorsement_count, source, thumbnail_url, primary_media_url, credit_category')
            .eq('user_id', userId)
            .order('year', { ascending: false })
            .limit(12),
          
          // Industry stats
          supabase
            .from('industry_stats')
            .select('id, title, value, stat_type, issuer')
            .eq('user_id', userId)
            .limit(6),
          
          // Digital products
          supabase
            .from('digital_products')
            .select('id, title, description, price, currency, product_type, preview_urls, download_count, tags')
            .eq('user_id', userId)
            .eq('is_active', true)
            .order('created_at', { ascending: false })
            .limit(6),

          // ICDB claimed roles
          supabase
            .from('icdb_project_roles')
            .select('id, role_title, person_name, is_claimed, project_id')
            .eq('claimed_by', userId)
            .eq('is_claimed', true),

          // Reviews
          supabase
            .from('company_reviews')
            .select('id, rating, review_text, created_at, reviewer_id')
            .eq('company_id', userId)
            .eq('status', 'published')
            .order('created_at', { ascending: false })
            .limit(5),

          // True record size and earliest dated credit (the list above is capped at 12)
          supabase.from('credits').select('id', { count: 'exact', head: true }).eq('user_id', userId).or(notPortfolio),
          supabase.from('credits').select('year').eq('user_id', userId).not('year', 'is', null).or(notPortfolio).order('year', { ascending: true }).limit(1),
          // Anyone may read a creative's active booking hours (that is what the booking page uses), so this is a safe public signal.
          supabase.from('creator_booking_windows').select('id', { count: 'exact', head: true }).eq('user_id', userId).eq('is_active', true),
        ]);

        setBookable((bookingRes.count ?? 0) > 0);

        setGlanceCounts({
          total: totalRes.count ?? null,
          earliestYear: (earliestRes.data?.[0] as { year?: number } | undefined)?.year ?? null,
        });

        setPortfolioItems((portfolioRes.data || []).map((c: any) => ({ id: c.id, title: c.project_name, description: c.description, media_url: c.primary_media_url, media_type: c.media_type, thumbnail_url: c.thumbnail_url })));
        setPressLinks(pressRes.data || []);
        setAwards(awardsRes.data || []);
        setIndustryStats(statsRes.data || []);
        setDigitalProducts(productsRes.data || []);
        setReviews((reviewsRes.data || []).map((r: any) => ({
          ...r,
          reviewer_name: 'Verified Client',
        })));
        
        // Process credits with verification tiers
        const manualCredits = (creditsRes.data || []).map((c: any) => {
          // "Verified" means the same thing here as on the owner's own Stamps tab. An
          // AI-confidence score or an imported source is NOT confirmation; those
          // read as publicly sourced / self-declared, never as verified.
          const evidence = classifyCreditEvidence(c);
          return {
            ...c,
            evidence,
            basis: creditEvidenceBasis(c),
            isVerified: evidence === 'verified',
          };
        });

        // Kretopia Credits claimed credits
        const icdbClaimed = (icdbRes.data || []).map((c: any) => ({
          id: c.id,
          project_name: c.person_name || 'Claimed Credit',
          role: c.role_title,
          // A claimed role on a project record is the person's own claim over a public record.
          evidence: 'publicly_sourced' as const,
          basis: 'Claimed from a project record',
          isVerified: false,
        }));
        
        // Combine and sort by year
        const allCredits = [...icdbClaimed, ...manualCredits]
          .sort((a, b) => (b.year || 0) - (a.year || 0))
          .slice(0, 12);
        
        setCredits(allCredits);

        // Auto-enrichment removed — users control their own credits

      } catch (error) {
        console.error('Error fetching profile:', error);
        setNotFound(true);
      } finally {
        setLoading(false);
      }
    };

    fetchPublicProfile();
  }, [userId, refreshKey]);

  useEffect(() => {
    if (!currentUserId || !userId || currentUserId === userId) return;
    supabase
      .from('connections')
      .select('status')
      .or(`and(user_id.eq.${currentUserId},connected_user_id.eq.${userId}),and(user_id.eq.${userId},connected_user_id.eq.${currentUserId})`)
      .limit(1)
      .then(({ data }) => {
        const status = data?.[0]?.status;
        setConnectionStatus(status === 'accepted' ? 'connected' : status ? 'pending' : 'none');
      });
  }, [currentUserId, userId]);

  // While the Claim Credits picker is open, a visitor's own project names: the picker says which of these they already have a credit on.
  useEffect(() => {
    if (!claimOpen || !currentUserId || currentUserId === userId) return;
    let cancelled = false;
    supabase
      .from('credits')
      .select('project_name')
      .eq('user_id', currentUserId)
      .limit(500)
      .then(({ data }) => {
        if (cancelled) return;
        setOwnProjectNames(new Set((data ?? []).map((row: { project_name?: string | null }) => (row.project_name ?? '').trim().toLowerCase()).filter(Boolean)));
      });
    return () => { cancelled = true; };
  }, [claimOpen, currentUserId, userId]);

  const handleConnect = async () => {
    if (!userId) return;
    if (!currentUserId) {
      navigate(`/auth?connect=${userId}`);
      return;
    }
    setIsConnecting(true);
    const { error } = await supabase.from('connections').insert({
      user_id: currentUserId,
      connected_user_id: userId,
      status: 'pending',
    });
    setIsConnecting(false);
    if (error) {
      if (error.code === '23505') {
        setConnectionStatus('pending');
        toast.info('Connection request already sent');
        return;
      }
      toast.error('Unable to send the connection request');
      return;
    }
    setConnectionStatus('pending');
    toast.success(`Connection request sent to ${profile?.full_name}`);
    await notifyUser({
      userId,
      title: 'New Connection Request',
      message: 'Someone wants to connect with you',
      type: 'connection',
      link: `/profile/${currentUserId}`,
      actionUrl: `/profile/${currentUserId}`,
      actionText: 'View Passport',
    });
  };

  // A signed-out visitor pressing Message, Start a project or Claim Credits signs in and comes back to this Passport. (Not `?connect=`:
  // that one connects the two accounts on arrival, which pressing Claim Credits must never do.)
  const handleSignIn = () => {
    if (!userId) return;
    navigate(`/auth?redirect=${encodeURIComponent(publicPassportPath(userId))}`);
  };

  const openProject = (name: string) => openWithReturn(projectPagePath(name));

  const handleShare = async () => {
    const url = `${APP_URL}/epk/${userId}`;
    if (navigator.share) {
      await navigator.share({ title: `${profile?.full_name} | Kretopia`, url }).catch(() => undefined);
      return;
    }
    await navigator.clipboard.writeText(url);
    toast.success('Passport link copied');
  };

  if (loading) {
    return (
      <div className={embedded ? "flex items-center justify-center py-16" : "min-h-screen bg-gradient-to-br from-background via-background to-primary/5 flex items-center justify-center"}>
        <PassportLoader />
      </div>
    );
  }

  if (notFound || !profile) {
    return (
      <div className={embedded ? "flex flex-col items-center justify-center p-6" : "min-h-screen bg-gradient-to-br from-background via-background to-primary/5 flex flex-col items-center justify-center p-6"}>
        <div className="text-center space-y-4">
          <h1 className="text-2xl font-bold">Profile Not Found</h1>
          <p className="text-muted-foreground">This creator profile doesn't exist or is not public.</p>
          <Button onClick={() => navigate('/')} variant="default">
            Visit Kretopia
          </Button>
        </div>
      </div>
    );
  }

  const getVerificationBadge = () => {
    if (profile.verification_tier === 'elite') {
      return { label: 'Elite Verified', color: 'bg-scout' };
    }
    if (profile.verification_tier === 'industry') {
      return { label: 'Industry Verified', color: 'bg-primary' };
    }
    if (profile.verification_status === 'verified') {
      return { label: 'Verified', color: 'bg-primary' };
    }
    return null;
  };

  const verificationBadge = getVerificationBadge();
  const isOwner = currentUserId === userId;
  // The card's controls come from the owner's page; the PDF is made here, where the data is, so it joins them here.
  const heroOwner: PublicPassportOwner | undefined = isOwner && owner
    ? { ...owner, credits: { label: glance.total === 0 ? "Add your first credit" : "Manage credits" }, pdf: { onDownload: () => void pdf.download(), busy: pdf.generating, locked: !pdf.isPro } }
    : undefined;
  const firstName = profile.full_name?.split(' ')[0] || 'this creator';
  // Skills for the SEO tags, as before; the section a reader sees is built from the same two columns (see buildExpertise).
  const allSkills = [
    ...(Array.isArray(profile.professional_skills) 
      ? profile.professional_skills.map((s: any) => typeof s === 'string' ? s : s?.skill || s?.name).filter(Boolean)
      : []),
    ...(Array.isArray(profile.passion_skills)
      ? profile.passion_skills.map((s: any) => typeof s === 'string' ? s : s?.skill || s?.name).filter(Boolean)
      : [])
  ];
  const expertise = buildExpertise({
    jobTitle: profile.job_title,
    role: profile.role,
    subRoles: profile.sub_roles,
    professionalSkills: profile.professional_skills,
    passionSkills: profile.passion_skills,
    credentials: industryStats,
    awards,
    press: pressLinks.map((press) => ({ id: press.id, title: decodeHtmlEntities(press.title), publication: press.publication, url: press.url })),
  });
  // What Edit Profile holds (Basics, Rates, Links). The owner's own row fills what the public view does not carry.
  const ownFields = isOwner && owner?.ownProfile
    ? Object.fromEntries(Object.entries(owner.ownProfile).filter(([, value]) => value !== null && value !== undefined && value !== ""))
    : {};
  const details = buildPassportDetails({ ...(profile as any), ...ownFields });
  // Message, Start a project and Claim Credits can only be taken by a signed-in member on somebody else's Passport: for the owner the
  // buttons are not drawn and the dialogs behind them are not mounted, so there is no self-message, self-project or self-claim to make.
  const canAct = Boolean(currentUserId) && !isOwner;

  const canonicalUrl = `${APP_URL}/epk/${userId}`;

  return (
    <div className={embedded ? "bg-background" : "min-h-screen bg-background"}>
      {!embedded && <SEO 
        title={`${profile.full_name} - ${profile.role || 'Creator'} | Kretopia`}
        description={profile.bio || `${profile.full_name} is a ${profile.role || 'creative professional'}${profile.location ? ` based in ${profile.location}` : ''}. View portfolio, work history, and connect on Kretopia.`}
        type="profile"
        image={profile.avatar_url || undefined}
        url={canonicalUrl}
        profile={{
          name: profile.full_name,
          role: profile.role,
          location: profile.location,
          avatar: profile.avatar_url,
          bio: profile.bio,
          skills: allSkills.slice(0, 20),
        }}
      />}

      {/* The same header as the owner's private page (PassportPageHeader): one implementation, two surfaces. */}
      {!embedded && <PassportPageHeader surface="public" />}

      <div className={embedded ? "mx-auto max-w-7xl px-4 pb-8 pt-2" : "mx-auto max-w-7xl px-4 pb-16 pt-6"}>
        <PublicProfileWrapped
          userId={profile.user_id}
          fullName={profile.full_name}
          verified={profile.verification_status === 'verified'}
          passport={
          <PublicPassportHero
            profile={profile}
            owner={heroOwner}
            bookingPath={bookable && profile.username ? `/@${profile.username}/book` : null}
            viewSwitch={passportNavFor({ surface: heroOwner ? "private" : "public", viewerId: currentUserId, passportOwnerId: profile.user_id })}
            glance={
              <div className="space-y-3">
                <PassportHiringGlance
                  glance={glance}
                  firstName={firstName}
                  // The visitor's actions sit here, in place of the credits figures this block used to repeat (the credits section lists them).
                  // The same rules as ever: none for the owner, sign-in first for a signed-out visitor, a connection for Message and Start a project.
                  actions={
                    isOwner ? undefined : (
                      <PassportCollaborationActions
                        firstName={firstName}
                        isOwner={isOwner}
                        isSignedIn={Boolean(currentUserId)}
                        connectionStatus={connectionStatus}
                        onSignIn={handleSignIn}
                        onMessage={() => setMessageOpen(true)}
                        onPropose={() => setCollaborateOpen(true)}
                        onClaimCredits={() => setClaimOpen(true)}
                      />
                    )
                  }
                />
                <HireMeTrustBar
                  userId={profile.user_id}
                  avgResponseHours={profile.avg_response_hours}
                  hourlyRate={profile.hourly_rate}
                  projectRate={profile.project_rate}
                  rateCurrency={profile.rate_currency}
                  collabIntent={profile.collab_intent}
                />
              </div>
            }
            connectionStatus={connectionStatus}
            isOwner={isOwner}
            isSignedIn={Boolean(currentUserId)}
            isConnecting={isConnecting}
            onConnect={handleConnect}
            onMessage={() => setMessageOpen(true)}
            onCollaborate={() => setCollaborateOpen(true)}
            onAddToProject={() => setInviteOpen(true)}
            onShare={handleShare}
            onJoin={() => navigate(`/auth?connect=${userId}`)}
            showBio={false}
            showActions={false}
          >
        {/* The invitation to work together and the connection request. Its Message, Start a project and Claim Credits are in At a glance above. */}
        <PassportCollaborationCta
          firstName={firstName}
          isOwner={isOwner}
          isSignedIn={Boolean(currentUserId)}
          connectionStatus={connectionStatus}
          isConnecting={isConnecting}
          onConnect={handleConnect}
          onInvite={() => setInviteOpen(true)}
        />

        {/* Positioning uses a full, themed surface rather than a light side stripe. */}
        {profile.headline || profile.bio ? (() => {
          const longBio = profile.bio && profile.bio.length > 280;
          const body = profile.headline
            || (longBio && !bioExpanded ? `${profile.bio?.slice(0, 277)}…` : profile.bio);
          return (
            <div className="passport-frame p-5">
              <h3 className="text-sm font-semibold text-energy uppercase mb-2">
                Why work with me
              </h3>
              <p className="break-words text-base leading-relaxed text-foreground whitespace-pre-line">
                {body}
              </p>
              {!profile.headline && longBio && (
                <Button
                  type="button"
                  variant="link"
                  onClick={() => setBioExpanded((v) => !v)}
                  className="mt-2 h-auto p-0 text-xs font-semibold text-primary"
                >
                  {bioExpanded ? "Show less" : "Read more"}
                </Button>
              )}
            </div>
          );
        })() : <div className="passport-frame p-5"><h3 className="text-sm font-semibold uppercase text-energy">Why work with me</h3><p className="mt-2 text-sm text-muted-foreground">This creator has not added an introduction yet.</p></div>}

          </PublicPassportHero>
          }
        >
          {/* Credits and Co-Signs first: what the Passport can prove, before the CV-style summary and the work. */}
          <PassportCreditsTrust
            trust={creditsTrust}
            proof={glance.proof}
            isOwner={isOwner}
            onOpenCredit={(project) => openProject(project)}
          />
          {/* Expertise, CV-style, from what the record already holds: roles, skills, credentials, awards and where the work was featured. */}
          <PassportExpertise expertise={expertise} onEditRoles={heroOwner ? owner?.onEdit : undefined} />
          {/* Everything from Edit Profile (identity, rates, links), once, in white frames. */}
          <PassportDetails details={details} onEdit={heroOwner ? owner?.onEdit : undefined} />
          {/* Published services, when there are any: nothing at all is drawn otherwise. */}
          {!embedded && <PassportServices handle={profile.username} />}
          {/* The credits, once: the cards below are the record, and each opens its project. */}
          {/* Intro video sits with the work videos, where visitors look for a demo. */}
          {(profile.video_intro_url || isOwner) && (
            <VideoIntroSection
              key={profile.video_intro_url || "none"}
              videoUrl={profile.video_intro_url || null}
              isOwnProfile={isOwner}
              onRefresh={() => {}}
            />
          )}
          <PassportShowcase
            pieces={portfolioItems}
            credits={credits}
            onOpenMedia={(piece) => setSelectedItem(piece)}
            onOpenCredit={(item) => openProject(item.title)}
          />
          <PassportOriginalEPK userId={profile.user_id} />
          {/* Availability is said once, on the card (its indicator carries the note too). */}
{/* Model strip — casting-grade info, only when sub_roles includes model */}
        {((profile as any).sub_roles || []).includes?.('model') && (
          <ModelStrip
            userId={userId || ''}
            isOwner={isOwner}
            stats={(profile as any).model_stats}
            motherAgency={(profile as any).mother_agency}
            unions={(profile as any).model_unions}
            categories={(profile as any).model_categories}
          />
        )}

        {/* Unclaimed Profile Banner */}
        {profile.is_claimed === false && (
          <div className="mb-8 p-4 rounded-xl bg-scout/10 border border-scout/30">
            <div className="flex items-center gap-2 text-scout mb-2">
              <Sparkles className="h-4 w-4" />
              <span className="font-semibold">Is this you?</span>
            </div>
            <p className="text-sm text-muted-foreground mb-3">
              Claim this profile to unlock all features, connect with other creators, and manage your presence on Kretopia.
            </p>
            <Button 
              onClick={() => setShowClaimDialog(true)}
              className="w-full gap-2 bg-scout hover:opacity-90 border-0"
            >
              <UserCheck className="h-4 w-4" />
              Claim This Profile
              <ArrowRight className="h-4 w-4" />
            </Button>
          </div>
        )}

        {/* Claim Profile Dialog */}
        {profile.is_claimed === false && (
          <ClaimProfileDialog
            open={showClaimDialog}
            onOpenChange={setShowClaimDialog}
            profile={profile}
            onSuccess={() => navigate('/onboarding')}
          />
        )}

        {/* Rate Cards — turns the EPK into a sales page. RateCardSection has its own
            inquiry CTA + owner-side editor so we get inquiry capture for free. */}
        <div className="mb-8">
          <RateCardSection userId={userId || ''} isOwner={isOwner} />
        </div>

        {/* Achievement Badges */}
        {profile.achievement_badges && profile.achievement_badges.length > 0 && (
          <div className="mb-8">
            <h3 className="text-sm font-semibold text-muted-foreground uppercase tracking-wide mb-3">
              Achievements
            </h3>
            <div className="flex flex-wrap gap-2">
              {profile.achievement_badges.slice(0, 6).map((badge: string, index: number) => (
                <Badge key={index} variant="outline" className="px-3 py-1 bg-energy/10 border-energy/60 text-energy font-semibold">
                  <Award className="h-3 w-3 mr-1" />
                  {badge}
                </Badge>
              ))}
            </div>
          </div>
        )}

        {/* Portfolio section removed — credits/roll-call already surfaces the same media. */}


        {/* Media Player Modal */}
        <MediaPlayerModal
          isOpen={!!selectedItem}
          onClose={() => setSelectedItem(null)}
          item={selectedItem ? {
            title: selectedItem.title,
            description: selectedItem.description,
            media_type: selectedItem.media_type,
            media_url: selectedItem.media_url,
            thumbnail_url: selectedItem.thumbnail_url
          } : null}
        />

        {/* Reviews */}
        <EPKReviews
          reviews={reviews}
          averageRating={profile.average_rating}
          totalReviews={profile.total_reviews}
        />

        {/* Digital Products & Services */}
        {digitalProducts.length > 0 && (
          <div className="mb-8">
            <h3 className="text-sm font-semibold text-muted-foreground uppercase tracking-wide mb-3">
              Products & Services
            </h3>
            <div className="grid gap-3">
              {digitalProducts.map((product) => (
                <Card key={product.id} className="overflow-hidden hover:shadow-md transition-shadow">
                  <div className="flex items-start gap-3 p-3">
                    {product.preview_urls?.[0] && (
                      <div className="w-16 h-16 rounded-lg bg-muted overflow-hidden shrink-0">
                        <img 
                          src={product.preview_urls[0]} 
                          alt={product.title}
                          className="w-full h-full object-cover"
                        />
                      </div>
                    )}
                    {!product.preview_urls?.[0] && (
                      <div className="w-16 h-16 rounded-lg bg-primary/10 flex items-center justify-center shrink-0">
                        <Package className="h-6 w-6 text-primary" />
                      </div>
                    )}
                    <div className="flex-1 min-w-0">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <h4 className="font-semibold text-sm truncate">{product.title}</h4>
                          <p className="text-xs text-muted-foreground line-clamp-2">{product.description}</p>
                        </div>
                        <span className="font-bold text-primary shrink-0">${product.price}</span>
                      </div>
                      <div className="flex items-center gap-2 mt-2">
                        <Badge variant="secondary" className="text-[10px]">{product.product_type}</Badge>
                        <span className="text-[10px] text-muted-foreground flex items-center gap-0.5">
                          <Download className="h-2.5 w-2.5" />
                          {product.download_count || 0}
                        </span>
                      </div>
                    </div>
                  </div>
                </Card>
              ))}
            </div>
            <p className="text-xs text-center text-muted-foreground mt-3">
              Sign up to purchase products from this creator
            </p>
          </div>
        )}

        {/* Owner PDF toolbar: only where the Passport card has no controls of its own. With them, the PDF is a button on the card. */}
        {isOwner && !owner && (
          <div ref={shareRef}>
            <EPKShareToolbar
              profileName={profile.full_name}
              profileRole={profile.role || 'Creator'}
              userId={userId || ''}
              epkPdfData={epkPdfData}
            />
          </div>
        )}
        </PublicProfileWrapped>
      </div>

      {!embedded && !sharedFooter && (
      <footer className="border-t border-border">
        <div className="mx-auto flex max-w-5xl flex-col items-center gap-3 px-6 py-8 text-center">
          <div className="h-px w-24 bg-gradient-to-r from-primary via-energy to-accent" aria-hidden="true" />
          <a href={APP_URL} className="k-gradient-text text-lg font-bold tracking-tight">kretopia</a>
          <p className="text-[0.65rem] font-semibold uppercase tracking-[0.3em] text-muted-foreground">
            The Operating System for Creative Careers
          </p>
        </div>
      </footer>
      )}

      {profile && canAct && <DirectMessageDialog open={messageOpen} onOpenChange={setMessageOpen} recipientId={profile.user_id} recipientName={profile.full_name} recipientAvatar={profile.avatar_url} />}
      {profile && canAct && connectionStatus === 'connected' && (
        <StartProjectFromMatchDialog open={collaborateOpen} onOpenChange={setCollaborateOpen} matchedUser={{ id: profile.user_id, name: profile.full_name, role: profile.role, avatar: profile.avatar_url }} />
      )}
      {profile && canAct && connectionStatus === 'connected' && (
        <InviteToProjectDialog open={inviteOpen} onOpenChange={setInviteOpen} recipientUserId={profile.user_id} recipientName={profile.full_name} />
      )}
      {profile && canAct && (
        <PassportClaimCreditsDialog
          open={claimOpen}
          onOpenChange={setClaimOpen}
          firstName={firstName}
          projects={claimableProjects(credits)}
          alreadyCredited={ownProjectNames}
          onChoose={(project) => {
            setClaimOpen(false);
            openProject(project.name);
          }}
        />
      )}
    </div>
  );
};

export default PublicPassportView;