import { AppFooter } from "@/components/layout/AppFooter";
import { SharedFooterProvider } from "@/components/layout/sharedFooter";
import { ScrollToTopButton } from "@/components/landing/kretopia/ScrollToTopButton";
import { CookieConsentDialog } from "@/components/consent/CookieConsentDialog";
 // GUIDE_V2_REACTIVATION_2026
import { Suspense, lazy as _reactLazy, useEffect, useMemo } from "react";
import { lazyWithRetry as lazy } from "./lib/lazyWithRetry";
import { cn } from "./lib/utils";
import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route, Navigate, useLocation, useParams } from "react-router-dom";
import { HelmetProvider } from 'react-helmet-async';


import { AuthProvider, useAuth } from "./contexts/AuthContext";
import { AuthenticatedModalSurface } from "./components/auth/AuthenticatedModalSurface";
import { useOnboarding } from "./hooks/useOnboarding";
import Navbar from "./components/Navbar";
import { appChrome, appFooter, footerBottomReserve, showKretoMascotOnMobile } from "./lib/appChrome";
import KretopiaBottomNav from "./components/nav/KretopiaBottomNav";
import { BrandLoader } from "./components/brand/BrandDots";

import { ModeThemeSync } from "./components/ModeThemeSync";
import { VibeThemeSync } from "./components/VibeThemeSync";
import { GlobalErrorBoundary } from "./components/GlobalErrorBoundary";
import { SkipLink } from "./components/ui/skip-link";
import { analytics } from "@/lib/analytics";
import { trackPlatformPageview, attachPlatformAnalyticsListeners } from "@/lib/platformAnalytics";
import { NetworkStatus } from "./components/NetworkStatus";
import { useNativeCapacitor } from "./hooks/useNativeCapacitor";
import { useActivityPing } from "./hooks/useActivityPing";
import { useProductAnalytics } from "./hooks/useProductAnalytics";
import { usePushSubscriptionSync } from "./hooks/usePushSubscriptionSync";
import { AuthGate } from "./components/AuthGate";
import { RoutePrefetcher } from "./lib/routePrefetch";
// OnboardingTour removed — real /onboarding page is the single source of truth.
const UnifiedHome = lazy(() => import("./components/home/UnifiedHome"));
import { GlobalIncomingCall } from "./components/calls/GlobalIncomingCall";
import { GlobalVideoCallHost } from "./components/calls/GlobalVideoCallHost";
import { VideoCallProvider } from "./contexts/VideoCallContext";
import { RoomKnockToast } from "./components/calls/RoomKnockToast";
import "./lib/kretoOpenQueue";
const ThriveAgentFab = lazy(() => import("./components/desk/ThriveAgentFab").then(m => ({ default: m.ThriveAgentFab })));
const KretoLauncher = lazy(() => import("./components/kreto/KretoLauncher").then(m => ({ default: m.KretoLauncher })));
// Below-the-fold global widgets: deferred out of the entry chunk so first
// paint isn't paying for popups and prompts the user may never see.
const PWAInstallPrompt = lazy(() => import("./components/PWAInstallPrompt").then(m => ({ default: m.PWAInstallPrompt })));
const FeedbackWidget = lazy(() => import("./components/FeedbackWidget").then(m => ({ default: m.FeedbackWidget })));
const InteractiveOnboarding = lazy(() => import("./components/onboarding/InteractiveOnboarding").then(m => ({ default: m.InteractiveOnboarding })));

// Lazy load active page components
const Auth = lazy(() => import("./pages/Auth"));
const OAuthConsent = lazy(() => import("./pages/OAuthConsent"));
const PayLink = lazy(() => import("./pages/PayLink"));
const PayInvoice = lazy(() => import("./pages/PayInvoice"));
const CopilotMemory = lazy(() => import("./pages/CopilotMemory"));
const Onboarding = lazy(() => import("./pages/Onboarding"));
const CompanyOnboarding = lazy(() => import("./pages/CompanyOnboarding"));
const TalentFinder = lazy(() => import("./pages/TalentFinder"));
const SalesDashboard = lazy(() => import("./pages/SalesDashboard"));
const TalentManager = lazy(() => import("./pages/TalentManager"));
const Representation = lazy(() => import("./pages/Representation"));
const EndorseSkill = lazy(() => import("./pages/EndorseSkill"));
const CreatorEPK = lazy(() => import("./pages/CreatorEPK"));
const HandleResolver = lazy(() => import("./pages/HandleResolver"));
const PersonalRoom = lazy(() => import("./pages/PersonalRoom"));
const BookingPage = lazy(() => import("./pages/BookingPage"));
const ServiceBookingPage = lazy(() => import("./pages/ServiceBookingPage"));
const BookingPortalPage = lazy(() => import("./pages/BookingPortalPage"));
const ManageBookings = lazy(() => import("./pages/ManageBookings"));
const CompCard = lazy(() => import("./pages/CompCard"));
const CompCardBuilder = lazy(() => import("./pages/CompCardBuilder"));
const AgentsActivity = lazy(() => import("./pages/AgentsActivity"));
const FounderKitOnePager = lazy(() => import("./pages/FounderKitOnePager"));
const FounderKitMetrics = lazy(() => import("./pages/FounderKitMetrics"));
const DemoAgent = lazy(() => import("./pages/DemoAgent"));

const SubmitReview = lazy(() => import("./pages/SubmitReview"));
const Profile = lazy(() => import("./pages/Profile"));
const DisputeCredit = lazy(() => import("./pages/DisputeCredit"));
const DisputeManage = lazy(() => import("./pages/DisputeManage"));

// One surface for every live-room view (Sound Stages, curated stages, speed nights, event backstage).
const Stages = lazy(() => import("./pages/Stages"));
const Discover = lazy(() => import("./pages/Discover"));
// The public Discover page: /discover for a visitor, and /discover-preview for anyone (a member too) until it is approved.
const DiscoverPublic = lazy(() => import("./pages/DiscoverPublic"));
const MatchPublic = lazy(() => import("./pages/MatchPublic"));

const Match = lazy(() => import("./pages/Match"));
const CircleDetailPage = lazy(() => import("./pages/CircleDetail"));
const CircleChatView = lazy(() => import("./pages/CircleChatView"));
const Circles = lazy(() => import("./pages/Circles"));
import { RedirectKeepingSearch } from "./components/RedirectKeepingSearch";
import { StartMyPassport } from "./components/auth/StartMyPassport";
import { SCOUT_PATH } from "@/lib/opportunityRoutes";
import { LEGACY_ROUTE_PATTERNS, ROUTES } from "@/lib/routes";
import { LegacyRedirect } from "./components/LegacyRedirect";
import { FOUNDING_STATUS_PATH } from "@/lib/foundingMember";
import { privateFirstCreditsEnabled } from "@/config/privateFirstCredits";
const Messages = lazy(() => import("./pages/Messages"));
const ThriveDesk = lazy(() => import("./pages/ThriveDesk"));
const ThriveGenerate = lazy(() => import("./pages/ThriveGenerate"));
const BrandVault = lazy(() => import("./pages/BrandVault"));
const SharedDeck = lazy(() => import("./pages/SharedDeck"));
const StudioRecap = lazy(() => import("./pages/StudioRecap"));
const ProjectsList = lazy(() => import("./pages/ProjectsList"));
const Shortlists = lazy(() => import("./pages/Shortlists"));
const Clients = lazy(() => import("./pages/Clients"));
const ClientDetail = lazy(() => import("./pages/ClientDetail"));
const Subscription = lazy(() => import("./pages/Subscription"));
const Admin = lazy(() => import("./pages/Admin"));
const AdminWeeklyNote = lazy(() => import("./pages/AdminWeeklyNote"));
const AdminDisputes = lazy(() => import("./pages/AdminDisputes"));
const Settings = lazy(() => import("./pages/Settings"));
const PaymentSuccess = lazy(() => import("./pages/PaymentSuccess"));
const BillingCheckout = lazy(() => import("./pages/BillingCheckout"));
const SeeAwards = lazy(() => import("./pages/SeeAwards"));
const SeeAwardsClaim = lazy(() => import("./pages/SeeAwardsClaim"));
// Private-first credits (dormant: the routes below exist only while config/privateFirstCredits.ts is switched on).
const PrivateWorkPreview = lazy(() => import("./pages/PrivateWorkPreview"));
const SharedWorkPreview = lazy(() => import("./pages/SharedWorkPreview"));
const PaymentCanceled = lazy(() => import("./pages/PaymentCanceled"));
const Terms = lazy(() => import("./pages/Terms"));
const Privacy = lazy(() => import("./pages/Privacy"));
const Unsubscribe = lazy(() => import("./pages/Unsubscribe"));
const EmailUnsubscribe = lazy(() => import("./pages/EmailUnsubscribe"));
const CommunityGuidelines = lazy(() => import("./pages/CommunityGuidelines"));
const About = lazy(() => import("./pages/About"));
const Contact = lazy(() => import("./pages/Contact"));
// The public pages: open to a visitor, none of them reads the session.
const ForCreatives = lazy(() => import("./pages/ForCreatives"));
const ForCompanies = lazy(() => import("./pages/ForCompanies"));
const MeetKreto = lazy(() => import("./pages/MeetKreto"));
const NewYear = lazy(() => import("./pages/NewYear"));
const KrePay = lazy(() => import("./pages/KrePay"));
const CreativePassport = lazy(() => import("./pages/CreativePassport"));
const PublicPricing = lazy(() => import("./pages/Pricing"));
const ClaimProfile = lazy(() => import("./pages/ClaimProfile"));
const Claim = lazy(() => import("./pages/Claim"));
const ExternalListing = lazy(() => import("./pages/ExternalListing"));
const ClaimListing = lazy(() => import("./pages/ClaimListing"));
const AdminExternal = lazy(() => import("./pages/AdminExternal"));
const AdminFoundingCircle = lazy(() => import("./pages/AdminFoundingCircle"));
const FoundingCircle = lazy(() => import("./pages/FoundingCircle"));
const FoundingCircleApply = lazy(() => import("./pages/FoundingCircleApply"));
const FoundingCircleStatus = lazy(() => import("./pages/FoundingCircleStatus"));
const FoundingCircleInvitation = lazy(() => import("./pages/FoundingCircleInvitation"));

const NearbyCreators = lazy(() => import("./pages/NearbyCreators"));
const NotificationsPage = lazy(() => import("./pages/Notifications"));
const InboxPage = lazy(() => import("./pages/Inbox"));
const Intel = lazy(() => import("./pages/Intel"));
const ThrivePay = lazy(() => import("./pages/ThrivePay"));

const Install = lazy(() => import("./pages/Install"));
const GuestCall = lazy(() => import("./pages/GuestCall"));
const GuestStudio = lazy(() => import("./pages/GuestStudio"));
const GuestPay = lazy(() => import("./pages/GuestPay"));
const ProjectReview = lazy(() => import("./pages/ProjectReview"));
const JoinWithCode = lazy(() => import("./pages/JoinWithCode"));
const AcceptInvite = lazy(() => import("./pages/AcceptInvite"));
const JoinGuestStudio = lazy(() => import("./pages/JoinGuestStudio"));
const CallPage = lazy(() => import("./pages/CallPage"));

const OpportunityDetail = lazy(() => import("./pages/OpportunityDetail"));
const PostOpportunity = lazy(() => import("./pages/PostOpportunity"));
const VerifyOpportunity = lazy(() => import("./pages/VerifyOpportunity"));
const ProductionPage = lazy(() => import("./pages/ProductionPage"));
const SearchPage = lazy(() => import("./pages/SearchPage"));
const CreditVerify = lazy(() => import("./pages/CreditVerify"));
const Opportunities = lazy(() => import("./pages/Opportunities"));
const Scout = lazy(() => import("./pages/Scout"));
const ClaimGig = lazy(() => import("./pages/ClaimGig"));
const ManageOpportunities = lazy(() => import("./pages/ManageOpportunities"));
const OpportunityDashboard = lazy(() => import("./pages/OpportunityDashboard"));

const EventPage = lazy(() => import("./pages/EventPage"));
const ClaimEvent = lazy(() => import("./pages/ClaimEvent"));
const EventConfirmed = lazy(() => import("./pages/EventConfirmed"));
const GuestPass = lazy(() => import("./pages/GuestPass"));
const Meetup = lazy(() => import("./pages/Meetup"));
const MeetupManage = lazy(() => import("./pages/MeetupManage"));

const Scene = lazy(() => import("./pages/Scene"));
const EventCrewMode = lazy(() => import("./pages/EventCrewMode"));
const Podcast = lazy(() => import("./pages/Podcast"));
const Magazine = lazy(() => import("./pages/Magazine"));
const MagazineArticlePage = lazy(() => import("./pages/MagazineArticlePage"));
const CreditsDashboard = lazy(() => import("./pages/CreditsDashboard"));
const ICDBProjectPage = lazy(() => import("./pages/ICDBProjectPage"));
const BrandVerify = lazy(() => import("./pages/BrandVerify"));
const WorkHome = lazy(() => import("./pages/WorkHome"));
const Welcome = lazy(() => import("./pages/Welcome"));
// KRETOPIA_LANDING_VNEXT_LOCAL — staged, local-only additional page.
const NewRoomPage = lazy(() => import("./pages/NewRoomPage"));
const CreativeCircle = lazy(() => import("./pages/CreativeCircle"));
const Ambassadors = lazy(() => import("./pages/Ambassadors"));
const Ambassador = lazy(() => import("./pages/Ambassador"));
const CreatorSite = lazy(() => import("./pages/CreatorSite"));
const CreatorSiteByUsername = lazy(() => import("./pages/CreatorSiteByUsername"));
const WebsiteBuilder = lazy(() => import("./pages/WebsiteBuilder"));
const ShareGigRedirect = lazy(() => import("./pages/ShareRedirects").then(m => ({ default: m.ShareGigRedirect })));
const ShareProfileRedirect = lazy(() => import("./pages/ShareRedirects").then(m => ({ default: m.ShareProfileRedirect })));
const Fund = lazy(() => import("./pages/Fund"));
const FundNew = lazy(() => import("./pages/FundNew"));
const FundCampaign = lazy(() => import("./pages/FundCampaign"));
const FundManage = lazy(() => import("./pages/FundManage"));
const ManageHub = lazy(() => import("./pages/ManageHub"));
const Recordings = lazy(() => import("./pages/Recordings"));
const StudioImport = lazy(() => import("./pages/StudioImport"));
const ShareEventRedirect = lazy(() => import("./pages/ShareRedirects").then(m => ({ default: m.ShareEventRedirect })));
const ShareMagazineRedirect = lazy(() => import("./pages/ShareRedirects").then(m => ({ default: m.ShareMagazineRedirect })));
const ShareCampaignRedirect = lazy(() => import("./pages/ShareRedirects").then(m => ({ default: m.ShareCampaignRedirect })));

// Kretopia V1 tabs
const KretoTab = lazy(() => import("./pages/KretoTab"));
const PerksTab = lazy(() => import("./pages/PerksTab"));
const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 1000 * 60 * 5, // 5 minutes
      gcTime: 1000 * 60 * 10, // 10 minutes
      refetchOnWindowFocus: false,
      retry: 1,
    },
  },
});

const LoadingFallback = () => <BrandLoader />;

const ProtectedRoute = ({ children, redirectTo }: { children: React.ReactNode; redirectTo?: string }) => {
  const { user, loading, session } = useAuth();

  if (loading) {
    return <LoadingFallback />;
  }

  // Only show the auth gate after auth hydration is complete and there is truly no session
  if (!session || !user) {
    if (redirectTo) return <Navigate to={redirectTo} replace />;
    return <AuthGate>{children}</AuthGate>;
  }

  return <>{children}</>;
};

// Unified home: same layout for guests & authenticated users
const DefaultRoute = () => {
  const { user } = useAuth();
  const { isComplete, loading: onboardingLoading, onboardingPath } = useOnboarding();

  if (user) {
    if (onboardingLoading) return <LoadingFallback />;
    if (!isComplete) return <Navigate to={onboardingPath} replace />;

    // Check for pending event join (from OAuth redirect)
    const pendingEvent = sessionStorage.getItem('pending_event_join');
    if (pendingEvent) {
      sessionStorage.removeItem('pending_event_join');
      return <Navigate to={`/event/${pendingEvent}`} replace />;
    }
  }

  return <UnifiedHome />;
};

// /discover: a visitor sees the public Discover page; a member keeps the Discover workspace their links, nudges and onboarding lead to.
const DiscoverRoute = () => {
  const { user, loading } = useAuth();
  if (loading) return <LoadingFallback />;
  return user ? <Discover /> : <DiscoverPublic />;
};

// /match: a visitor sees the public Match page; a member keeps the Match workspace.
const MatchRoute = () => {
  const { user, loading } = useAuth();
  if (loading) return <LoadingFallback />;
  return user ? <Match /> : <MatchPublic />;
};

// Catch-all: authenticated users go to mode-aware home
const CatchAllRedirect = () => {
  const { user } = useAuth();
  if (!user) return <Navigate to="/" replace />;
  let mode = "create";
  try { mode = localStorage.getItem("thrivein-nav-mode") || "create"; } catch {}
  return <Navigate to={mode === "work" ? ROUTES.studio : "/"} replace />;
};

// /studio/:projectId is one address for two things. A project id (a UUID) opens the signed-in project workspace; anything else is the token of a
// shared recap, which lived at /studio/:token before /desk became /studio and must keep opening for people who are not signed in.
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const StudioProjectOrRecap = () => {
  const { projectId = "" } = useParams();
  return UUID_RE.test(projectId) ? <ProtectedRoute><ThriveDesk /></ProtectedRoute> : <StudioRecap />;
};

// Track page views
const PageViewTracker = () => {
  const location = useLocation();

  useEffect(() => {
    attachPlatformAnalyticsListeners();
    // Capture ?amb=CODE referral attribution on first arrival
    import('@/lib/ambassadorAttribution').then(m => m.captureAmbassadorCodeFromUrl());
  }, []);

  useEffect(() => {
    analytics.pageView(location.pathname);
    void trackPlatformPageview(location.pathname);
  }, [location.pathname]);

  return null;
};

// Content wrapper that conditionally applies padding
const AppContent = () => {
  const location = useLocation();
  const { user } = useAuth();
  useNativeCapacitor();
  useActivityPing();
  useProductAnalytics();
  usePushSubscriptionSync();

  // Which parts of the frame this route wears (see lib/appChrome).
  const { showNavbar, showBottomNav } = appChrome(location.pathname, !!user);
  // The one footer of the product, under the pages that wear it (see appFooter): a page never draws it itself.
  const footer = appFooter(location.pathname, !!user);

  // Don't add bottom padding when on individual project pages or desk list. Under a footer, the footer keeps that room (at its own foot,
  // see footerBottomReserve) so the page does not end in an empty band above it.
  const shouldAddBottomPadding = showBottomNav && !location.pathname.startsWith(ROUTES.studio) && !footer;

  // overscroll-y-contain: this is the app's one scroller. Reaching its end must never hand the scroll to the document (html and body also
  // contain it), or any stray absolutely positioned element that stretches the document drags the whole app up and leaves an empty band.
  return (
    <div className="h-full overflow-auto overscroll-y-contain">
      <ModeThemeSync />
      <VibeThemeSync />
      <NetworkStatus />
      <SkipLink />
      <PageViewTracker />
      {showNavbar && <Navbar user={user} />}
      {showBottomNav && <KretopiaBottomNav />}
      {user && <Suspense fallback={null}><ThriveAgentFab /></Suspense>}
      {/* Kreto mascot everywhere except the marketing Landing page: bottom-right on desktop, and on
          a phone just above the bottom nav (where it replaced the docked "Ask Kreto" bar). */}
      {user && location.pathname !== "/landing" && location.pathname !== "/landing-vnext" && location.pathname !== "/contact" && (
        <Suspense fallback={null}>
          <KretoLauncher showOnMobile={showKretoMascotOnMobile(location.pathname, !!user)} />
        </Suspense>
      )}

      {/* OnboardingTour removed — real /onboarding flow + GetStartedChecklist cover this. */}
      {user && <GlobalIncomingCall />}
      {user && <RoomKnockToast />}
      <GlobalVideoCallHost />
      <RoutePrefetcher />
      <Suspense fallback={null}>
        <PWAInstallPrompt />
      </Suspense>
      <main
        id="main-content"
        className={cn(shouldAddBottomPadding ? "pb-36 lg:pb-0" : "", PUBLIC_NO_UNDERLINE_ROUTES.has(location.pathname) && "k-public-no-underline", (PUBLIC_SITE_ROUTES.has(location.pathname) || (location.pathname === "/discover" && !user)) && "k-public")}
      >
        <SharedFooterProvider value={footer !== null}>
        <Suspense fallback={<LoadingFallback />}>
          <Routes>
            {/* Active MVP Routes */}
            <Route path="/" element={<DefaultRoute />} />
            <Route path="/home-original" element={<DefaultRoute />} />
            <Route path="/landing" element={<Welcome />} />
            {/* KRETOPIA_LANDING_VNEXT_LOCAL — existing landing remains untouched. */}
            <Route path="/auth" element={<Auth />} />
            <Route path="/.lovable/oauth/consent" element={<OAuthConsent />} />
            <Route path="/claim" element={<Claim />} />
            <Route path="/agents" element={<AgentsActivity />} />
            <Route path="/demo/agent" element={<DemoAgent />} />
            <Route path="/founder-kit" element={<FounderKitOnePager />} />
            <Route path="/founder-kit/onepager" element={<FounderKitOnePager />} />
            <Route path="/founder-kit/metrics" element={<FounderKitMetrics />} />
            <Route path="/onboarding" element={<ProtectedRoute><Onboarding /></ProtectedRoute>} />
            <Route path="/unboarding" element={<Navigate to="/onboarding" replace />} />
            {/* Founding Circle is a status inside Creative Circle (its panel there), not a page: the old address keeps landing on it. */}
            <Route path="/founding-member" element={<RedirectKeepingSearch to={FOUNDING_STATUS_PATH} />} />
            <Route path="/company-onboarding" element={<ProtectedRoute><CompanyOnboarding /></ProtectedRoute>} />

            {/* Core Feature Pages - Public browsable, actions gated */}
            <Route path={ROUTES.stages} element={<Stages />} />
          {/* Speed Networking — public index of upcoming themed nights */}
          <Route path="/stages/speed" element={<Stages />} />
          {/* Speed Session = public landing for share links; sign-up gating happens inside the page */}
          <Route path="/stages/speed/:id" element={<Stages />} />
          <Route path="/stages/speed/:id/recap" element={<Stages />} />
          <Route path="/stages/stage/:id" element={<Stages />} />
          {/* The host's private audition review: signed-in only (the database answers the host alone) */}
          <Route path="/stages/stage/:id/review" element={<ProtectedRoute><Stages /></ProtectedRoute>} />
          <Route path="/stages/backstage" element={<Stages />} />
            {/* Crews — canonical surfaces (private, invite-only). */}
            <Route path="/crews" element={<Circles />} />
            <Route path="/crew/:circleId" element={<ProtectedRoute><CircleDetailPage /></ProtectedRoute>} />
            <Route path="/crew/:circleId/chat" element={<ProtectedRoute><CircleChatView /></ProtectedRoute>} />
            {/* Legacy /circle/:id deep links redirect to /crew/:id (Phase 1 lexicon swap). */}
            <Route path="/circles" element={<Navigate to="/crews" replace />} />
            <Route path="/profile" element={<ProtectedRoute><Profile /></ProtectedRoute>} />
            {/* Older links ("Edit", "Add bio + photo", claim nudges) point here; it opens the edit dialog on /profile. */}
            <Route path="/profile/edit" element={<Navigate to="/profile?edit=true" replace />} />
            {/* /dashboard: the old standalone page is gone -- its content
                (profile health, standing, trust, audience) now lives in
                one unified dashboard inside Today. Redirect rather than
                remove the route, so bookmarks/links keep working. */}
            <Route path="/dashboard" element={<Navigate to="/" replace />} />

            {/* Every public creator link resolves to the same Passport experience. */}
            <Route path="/profile/:userId" element={<CreatorEPK />} />
            <Route path="/dispute/:creditId" element={<ProtectedRoute><DisputeCredit /></ProtectedRoute>} />
            <Route path="/dispute-manage/:disputeId" element={<ProtectedRoute><DisputeManage /></ProtectedRoute>} />
            <Route path="/epk/:userId" element={<CreatorEPK />} />
            <Route path="/comp/:userId" element={<CompCard />} />
            {/* Passport Directory + vanity routes — public, SEO-indexed.
                Static "/passport/comp-card" must come BEFORE "/passport/:passportId". */}
            <Route path="/passport" element={<RedirectKeepingSearch to="/match?tab=browse&view=grid" />} />
            <Route path="/start" element={<StartMyPassport />} />
            <Route path="/passport/comp-card" element={<ProtectedRoute><CompCardBuilder /></ProtectedRoute>} />
            <Route path="/passport/:passportId" element={<HandleResolver mode="passportId" />} />
            {/* React Router v6 doesn't support literal-prefix param segments like "/@:handle"
                — capture the full segment (which includes "@") and strip inside the component. */}
            <Route path="/:handle/room" element={<PersonalRoom />} />
            <Route path="/:handle/book" element={<BookingPage />} />
            <Route path="/:handle/services/:slug" element={<ServiceBookingPage />} />
            <Route path="/:handle/bookings" element={<BookingPortalPage />} />
            <Route path="/site/:userId" element={<CreatorSite />} />
            <Route path="/website-builder" element={<ProtectedRoute><WebsiteBuilder /></ProtectedRoute>} />

            <Route path="/messages" element={<ProtectedRoute><Messages /></ProtectedRoute>} />
            <Route path="/settings" element={<ProtectedRoute><Settings /></ProtectedRoute>} />
            <Route path="/settings/copilot-memory" element={<ProtectedRoute><CopilotMemory /></ProtectedRoute>} />
            <Route path="/my-analytics" element={<Navigate to="/profile" replace />} />
            {/* The Guide page is gone. The welcome email (send-user-email, sent by useOnboarding) still links to /guide, and production's copy of that
                function only changes by a manual paste, so the path redirects instead of ending on a catch-all. */}
            <Route path="/guide" element={<Navigate to="/" replace />} />

            {/* ThriveDesk - Lightweight Project Workspace */}
            <Route path={ROUTES.studio} element={<ProtectedRoute><WorkHome /></ProtectedRoute>} />
            <Route path="/studio/new-room" element={<ProtectedRoute><NewRoomPage /></ProtectedRoute>} />
            <Route path="/studio/import" element={<ProtectedRoute><StudioImport /></ProtectedRoute>} />
            <Route path="/shortlists" element={<ProtectedRoute><Shortlists /></ProtectedRoute>} />
            {/* One address, two things: a project id opens the project; a shared recap token opens the public recap (the recap lived at /studio/:token before the rename). */}
            <Route path="/studio/:projectId" element={<StudioProjectOrRecap />} />
            <Route path="/studio/:id/thrive/generate" element={<ProtectedRoute><ThriveGenerate /></ProtectedRoute>} />
            <Route path="/thrive/generate" element={<ProtectedRoute><ThriveGenerate /></ProtectedRoute>} />
            <Route path="/brand-vault" element={<ProtectedRoute><BrandVault /></ProtectedRoute>} />
            <Route path="/deck/:token" element={<SharedDeck />} />

            {/* Client Hub — group projects per client */}
            <Route path="/manage" element={<ProtectedRoute><ManageHub /></ProtectedRoute>} />
            <Route path="/manage/bookings" element={<ProtectedRoute><ManageBookings /></ProtectedRoute>} />
            <Route path="/clients" element={<ProtectedRoute><Clients /></ProtectedRoute>} />
            <Route path="/recordings" element={<ProtectedRoute><Recordings /></ProtectedRoute>} />
            <Route path="/clients/:clientId" element={<ProtectedRoute><ClientDetail /></ProtectedRoute>} />

            {/* ThriveFund — Crowdfunding */}
            <Route path="/fund" element={<Fund />} />
            <Route path="/fund/new" element={<ProtectedRoute><FundNew /></ProtectedRoute>} />
            <Route path="/fund/manage" element={<ProtectedRoute><FundManage /></ProtectedRoute>} />
            <Route path="/fund/:slug" element={<FundCampaign />} />

            {/* Subscription & Payment Routes */}
            <Route path="/pricing" element={<PublicPricing />} />
            <Route path="/subscription" element={<ProtectedRoute redirectTo="/auth?tab=signin&next=%2Fsubscription"><Subscription /></ProtectedRoute>} />
            <Route path={ROUTES.krepay} element={<ProtectedRoute><ThrivePay /></ProtectedRoute>} />
            <Route path="/guest-pay" element={<GuestPay />} />
            <Route path="/purchase-success" element={<PaymentSuccess />} />
            <Route path="/payment-success" element={<PaymentSuccess />} />
            {/* Paddle's default payment link (subscriptions only): Paddle sends buyers here with ?_ptxn=. Not under /pay, which is creator payment links. */}
            <Route path="/billing/checkout" element={<BillingCheckout />} />
            {/* SEE Events Bali Awards 2026 hub; sends visitors home while FEATURE_SEE_AWARDS is off. */}
            <Route path="/founding-circle" element={<FoundingCircle />} />
            <Route path="/founding-circle/apply" element={<FoundingCircleApply />} />
            <Route path="/founding-circle/status" element={<FoundingCircleStatus />} />
            <Route path="/founding-circle/invitation" element={<FoundingCircleInvitation />} />
            <Route path="/see-awards" element={<SeeAwards />} />
            <Route path="/see-awards/claim" element={<SeeAwardsClaim />} />
            {privateFirstCreditsEnabled() && <Route path="/private-work" element={<ProtectedRoute><PrivateWorkPreview /></ProtectedRoute>} />}
            {privateFirstCreditsEnabled() && <Route path="/shared-work" element={<SharedWorkPreview />} />}
            <Route path="/payment-canceled" element={<PaymentCanceled />} />
            <Route path="/pay/invoice/:id" element={<PayInvoice />} />
            <Route path="/pay/:slug" element={<PayLink />} />

            {/* Legacy redirects for removed features */}
            <Route path="/sales" element={<ProtectedRoute><SalesDashboard /></ProtectedRoute>} />
            <Route path="/leads" element={<ProtectedRoute><SalesDashboard /></ProtectedRoute>} />
            <Route path="/rolodex" element={<ProtectedRoute><SalesDashboard /></ProtectedRoute>} />
            <Route path="/outreach" element={<ProtectedRoute><SalesDashboard /></ProtectedRoute>} />
            <Route path="/challenges" element={<Navigate to="/" replace />} />
            <Route path="/challenges/:id" element={<Navigate to="/" replace />} />
            <Route path="/market" element={<Navigate to="/opportunities" replace />} />
            <Route path="/market/:listingId" element={<Navigate to="/opportunities" replace />} />
            <Route path="/talent-manager" element={<ProtectedRoute><TalentManager /></ProtectedRoute>} />
            <Route path="/representation" element={<ProtectedRoute><Representation /></ProtectedRoute>} />
            <Route path="/representation/:token" element={<ProtectedRoute><Representation /></ProtectedRoute>} />
            <Route path="/creative-circle" element={<ProtectedRoute><CreativeCircle /></ProtectedRoute>} />
            <Route path="/ambassadors" element={<Ambassadors />} />
            <Route path="/ambassador" element={<ProtectedRoute><Ambassador /></ProtectedRoute>} />
            <Route path="/checkin" element={<Navigate to="/" replace />} />

            {/* Public Browsable Routes */}
            <Route path="/nearby" element={<NearbyCreators />} />
            <Route path="/studio/:projectId/crew" element={<EventCrewMode />} />
            <Route path="/scene" element={<Scene />} />
            <Route path="/explore" element={<Navigate to="/nearby" replace />} />

            {/* Public Magazine Article - SEO accessible */}
            <Route path="/magazine/:slug" element={<MagazineArticlePage />} />
            <Route path="/magazine" element={<Navigate to="/scene?tab=magazine" replace />} />
            <Route path="/podcast" element={<Navigate to="/scene?tab=podcast" replace />} />
            {/* Spotlight was removed: its old address (and any link or search result to it) goes home. */}
            <Route path="/spotlight" element={<Navigate to="/" replace />} />

            {/* PWA Install Page */}
            <Route path="/install" element={<Install />} />

            {/* Public guest video call join */}
            <Route path="/call/:token" element={<GuestCall />} />
            <Route path="/meet/:meetingId" element={<CallPage />} />
            <Route path="/guest/:token" element={<GuestStudio />} />
            <Route path="/review/:token" element={<ProjectReview />} />

            {/* Invite Link with Code */}
            <Route path="/join/:code" element={<JoinWithCode />} />

            {/* Project Invitation Accept */}
            <Route path="/accept-invite/:projectId" element={<AcceptInvite />} />
            <Route path="/studio/join/:token" element={<JoinGuestStudio />} />

            {/* Admin Routes */}
            <Route path="/admin" element={<ProtectedRoute><Admin /></ProtectedRoute>} />
            <Route path="/admin/weekly-note" element={<ProtectedRoute><AdminWeeklyNote /></ProtectedRoute>} />
            <Route path="/admin/external" element={<ProtectedRoute><AdminExternal /></ProtectedRoute>} />
            <Route path="/admin/founding-circle" element={<ProtectedRoute><AdminFoundingCircle /></ProtectedRoute>} />
            <Route path="/admin/disputes" element={<ProtectedRoute><AdminDisputes /></ProtectedRoute>} />
            <Route path="/analytics" element={<Navigate to="/admin" replace />} />
            <Route path="/admin-broadcast" element={<Navigate to="/admin" replace />} />
            <Route path="/waitlist-admin" element={<Navigate to="/admin" replace />} />
            <Route path="/test-emails" element={<Navigate to="/admin" replace />} />
            <Route path="/feedback-admin" element={<Navigate to="/admin" replace />} />

            {/* Pitch Deck */}
            <Route path="/deck" element={<Navigate to="/" replace />} />

            {/* Legal & Info Pages */}
            <Route path="/terms" element={<Terms />} />
            <Route path="/privacy" element={<Privacy />} />
            <Route path="/community-guidelines" element={<CommunityGuidelines />} />
            <Route path="/platform" element={<Navigate to="/landing" replace />} />
            <Route path="/about" element={<About />} />
            <Route path="/for-creatives" element={<ForCreatives />} />
            <Route path="/for-companies" element={<ForCompanies />} />
            <Route path="/meet-kreto" element={<MeetKreto />} />
            <Route path="/new-year" element={<NewYear />} />
            {/* The public KrePay page. /krepay itself is the signed-in tool (ROUTES.krepay), so the public page has its own address. */}
            <Route path="/meet-krepay" element={<KrePay />} />
            <Route path="/creative-passport" element={<CreativePassport />} />
            <Route path="/contact" element={<Contact />} />
            <Route path="/unsubscribe" element={<Unsubscribe />} />
            <Route path="/email-unsubscribe" element={<Suspense fallback={null}><EmailUnsubscribe /></Suspense>} />

            {/* Share page SPA fallbacks (static HTML may not be served by SPA hosting) */}
            <Route path="/share/gig/:id" element={<ShareGigRedirect />} />
            <Route path="/share/profile/:id" element={<ShareProfileRedirect />} />
            <Route path="/share/event/:id" element={<ShareEventRedirect />} />
            <Route path="/share/magazine/:slug" element={<ShareMagazineRedirect />} />
            <Route path="/share/fund/:slug" element={<ShareCampaignRedirect />} />

            {/* Partner Pages — redirected */}
            <Route path="/partner-directory" element={<Navigate to="/" replace />} />
            <Route path="/partner-submit" element={<Navigate to="/" replace />} />

            {/* Opportunity Management */}
            <Route path="/opportunity/:id" element={<OpportunityDetail />} />
            <Route path="/opportunity-dashboard" element={<ProtectedRoute><OpportunityDashboard /></ProtectedRoute>} />
            <Route path="/manage-opportunities" element={<ProtectedRoute><ManageOpportunities /></ProtectedRoute>} />
            <Route path="/talent-finder" element={<ProtectedRoute><TalentFinder /></ProtectedRoute>} />

            {/* Rewards - hidden for now */}
            <Route path="/rewards" element={<Navigate to="/" replace />} />
            <Route path="/rewards-shop" element={<Navigate to="/" replace />} />

            {/* Credits — personal dashboard (auth-gated); public discovery lives at /discover */}
            <Route path="/credits" element={<CreditsDashboard />} />
            <Route path="/credits/new" element={<Navigate to="/profile?add=credit" replace />} />
            <Route path="/credits/mine" element={<Navigate to="/credits" replace />} />
            <Route path="/credits/hub" element={<Navigate to="/credits" replace />} />
            <Route path="/credits/project/:projectId" element={<ICDBProjectPage />} />
            <Route path="/credits/discover" element={<Navigate to="/discover" replace />} />
            <Route path="/verify-credit" element={<BrandVerify />} />
            {/* Keep old links usable; Scout owns the search experience. */}
            <Route path="/search" element={<SearchPage />} />
            <Route path="/directory" element={<Navigate to="/discover" replace />} />

            <Route path="/discover" element={<DiscoverRoute />} />
            <Route path="/discover-preview" element={<DiscoverPublic />} />
            <Route path="/match" element={<MatchRoute />} />
            {/* Retired addresses (/desk, /thrivepay, /circle, /meetup, ...): one redirector, derived from LEGACY_REDIRECTS. */}
            {LEGACY_ROUTE_PATTERNS.map((pattern) => <Route key={pattern} path={pattern} element={<LegacyRedirect />} />)}
            <Route path="/opportunities" element={<Opportunities />} />
            {/* Scout owns work discovery; preserve the former nested address and its search. */}
            <Route path={SCOUT_PATH} element={<ProtectedRoute><Scout /></ProtectedRoute>} />
            <Route path="/opportunities/scout" element={<RedirectKeepingSearch to={SCOUT_PATH} />} />

            {/* Public Event Page */}
            <Route path="/event/:eventId" element={<EventPage />} />
            <Route path="/event/:eventId/confirmed" element={<EventConfirmed />} />
            <Route path="/event/:eventId/pass" element={<GuestPass />} />

            {/* Meetup Hub — dedicated events discovery */}
            <Route path={ROUTES.events} element={<Meetup />} />
            <Route path="/events/manage" element={<MeetupManage />} />

            {/* Public Access Pages (No Auth Required) */}
            <Route path="/endorse" element={<EndorseSkill />} />
            <Route path="/submit-review" element={<SubmitReview />} />
            <Route path="/claim/:claimToken" element={<ClaimProfile />} />
            <Route path="/listing/:id" element={<ExternalListing />} />
            <Route path="/claim-listing/:id/:token" element={<ProtectedRoute><ClaimListing /></ProtectedRoute>} />
            <Route path="/claim-listing/:id" element={<ProtectedRoute><ClaimListing /></ProtectedRoute>} />
            <Route path="/post-opportunity" element={<PostOpportunity />} />
            <Route path="/claim-gig/:token" element={<ClaimGig />} />
            <Route path="/claim-event/:token" element={<ClaimEvent />} />
            <Route path="/verify-opportunity" element={<VerifyOpportunity />} />
            <Route path="/credit-verify" element={<CreditVerify />} />

            {/* Notifications */}
            <Route path="/kreto" element={<ProtectedRoute><KretoTab /></ProtectedRoute>} />
            <Route path="/perks" element={<ProtectedRoute><PerksTab /></ProtectedRoute>} />
            <Route path="/production" element={<ProductionPage />} />
            <Route path="/notifications" element={<ProtectedRoute><NotificationsPage /></ProtectedRoute>} />
            <Route path="/inbox" element={<ProtectedRoute><InboxPage /></ProtectedRoute>} />
            <Route path="/intel" element={<ProtectedRoute><Intel /></ProtectedRoute>} />

            {/* Legacy redirects — consolidated. /dashboard's own redirect
                lives up near /profile now, next to the Passport route it
                replaces the exit button for -- this duplicate definition
                (to a different target, /desk) was dead code: React
                Router resolves the first-defined match for two identical
                static paths, so the /dashboard route above always won. */}
            <Route path="/spark" element={<Navigate to="/" replace />} />
            <Route path="/cre8" element={<Navigate to="/" replace />} />
            <Route path="/marketplace" element={<Navigate to="/opportunities" replace />} />

            {/* Vanity URL for creator sites — must be before catch-all */}
            <Route path="/:username" element={<CreatorSiteByUsername />} />

            {/* 404 - Catch all: redirect to main app */}
            <Route path="*" element={<CatchAllRedirect />} />
          </Routes>
        </Suspense>
        </SharedFooterProvider>
      </main>
      {footer && <AppFooter variant={footer} reserve={footerBottomReserve(location.pathname, showBottomNav)} />}
      <ScrollToTopButton />
      {/* First visit on a device (or "Cookie settings"): the cookie choice, centred. */}
      <CookieConsentDialog />
    </div>
  );
};

/* GLOBAL_PUBLIC_NAVIGATION_FINAL */
// The public pages that draw their links without underlines. (Which pages wear the footer is decided by appFooter in lib/appChrome.)
const PUBLIC_MARKETING_ROUTES = new Set([
  "/discover",
  "/passport",
  "/post-opportunity",
  "/terms",
  "/privacy",
  "/community-guidelines"
]);

// The redesigned public pages: they read the public-page tokens (components/landing/kretopia/public-tokens.css).
const PUBLIC_SITE_ROUTES = new Set([
  "/discover-preview",
  "/for-creatives",
  "/for-companies",
  "/meet-kreto",
  "/meet-krepay",
  "/creative-passport",
  "/about",
  "/contact",
  "/pricing",
  "/new-year"
]);

const PUBLIC_NO_UNDERLINE_ROUTES = new Set([
  ...PUBLIC_MARKETING_ROUTES,
  "/discover-preview",
  "/landing",
  "/pricing",
  "/about",
  "/contact",
  "/for-creatives",
  "/for-companies",
  "/meet-kreto",
  "/meet-krepay",
  "/creative-passport",
  "/new-year"
]);

const App = () => {
  return (
    <GlobalErrorBoundary>
      <HelmetProvider>
        <QueryClientProvider client={queryClient}>
            <AuthProvider>
              {/* A signed-in member's modals wear the Passport QR modal's surface (see ui/dialogBrand.tokens.ts); a visitor's stay plain. */}
              <AuthenticatedModalSurface>
                <TooltipProvider>
                  <Toaster />
                  <Sonner />

                  <BrowserRouter>
                    <Suspense fallback={null}>
                      <InteractiveOnboarding />
                      <FeedbackWidget />
                    </Suspense>
                    <VideoCallProvider>
                      <AppContent />
                    </VideoCallProvider>
                  </BrowserRouter>
                </TooltipProvider>
              </AuthenticatedModalSurface>
            </AuthProvider>
        </QueryClientProvider>
      </HelmetProvider>
    </GlobalErrorBoundary>
  );
};

export default App;
