import { trackSignup } from "@/lib/productAnalytics";
import { ROUTES } from "@/lib/routes";
import { createDirectMatch } from "@/lib/createDirectMatch";
import { readConnectionState } from "@/lib/connectionRequests";
import { useState, useEffect } from "react";
import { motion } from "framer-motion";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { useReducedMotion } from "@/hooks/useReducedMotion";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { supabase } from "@/integrations/supabase/client";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/hooks/useAuth";
import { Github } from "lucide-react";
import { KretopiaSpinner } from "@/components/brand/KretopiaLoader";
import { WaitlistForm } from "@/components/landing/WaitlistForm";
import {
  Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";

// Refactored sub-components
import { AuthBrandingPanel } from "@/components/auth/AuthBrandingPanel";
import { SignInForm } from "@/components/auth/SignInForm";
import { SignUpWizard } from "@/components/auth/SignUpWizard";
import { PublicPresenceSearch } from "@/components/search/PublicPresenceSearch";
import { POST_SIGNUP_STASH_KEY, signupDestinationData, usableDestination } from "@/lib/postSignupDestination";
import { getAuthOrigin, getPostSignupUrl } from "@/lib/authRedirect";
import { passwordPolicyError } from "@/lib/passwordPolicy";
import { RATE_LIMIT_NOTICE, classifySignupError } from "@/lib/authErrors";
import { PasswordResetForm } from "@/components/auth/PasswordResetForm";
import { ForgotPasswordDialog } from "@/components/auth/ForgotPasswordDialog";
import { BrandLogo } from "@/components/BrandLogo";
import { KretopiaIcon } from "@/components/pricing/KretopiaIcon";
import { OAuthQuickButtons } from "@/components/landing/OAuthQuickButtons";
import { kGlow } from "@/lib/kGradient";
import { useFeatureFlag } from "@/lib/featureFlags";
import { OAUTH_REFUSED_KEY, REFUSED_MESSAGE, readOAuthReturn, withoutOAuthReturn } from "@/lib/oauthSignIn";
import { FunnelStepper } from "@/components/onboarding/FunnelStepper";
import { computePostAuthRedirect } from "@/lib/eventAuthRedirect";
import {
  resolveAuthEntrySource, categorizeAuthError,
  trackSignupAttempt, trackSignupSuccess, trackSignupError,
  trackSigninAttempt, trackSigninSuccess, trackSigninError,
} from "@/lib/landingMetrics";

type OAuthProvider = "google" | "apple" | "github" | "azure" | "discord" | "facebook";
// The legacy backend (kwmcocsitwssrtzkdojh) answers "Unsupported provider: missing OAuth secret" until a provider's client is configured there,
// so each provider's button is shown only behind its own flag (FEATURE_GOOGLE_SIGNIN, FEATURE_APPLE_SIGNIN), both off by default.

// Canonical host (kretopia.com), not whatever host the person happens to be on: the
// link in the email must never open a *.lovable.app preview. Query string is kept.
const getAuthRedirectUrl = () => {
  if (typeof window === "undefined") return undefined;
  return `${getAuthOrigin()}/auth${window.location.search}`;
};

const OAuthButton = ({
  provider,
  label,
  onClick,
  loading,
}: {
  provider: OAuthProvider;
  label: string;
  onClick: () => void;
  loading: boolean;
}) => {
  const icon = provider === "github"
    ? <Github className="h-4 w-4" aria-hidden />
    : provider === "google"
      ? <span className="text-sm font-bold" aria-hidden>G</span>
      : provider === "apple"
        ? <span className="text-sm font-semibold" aria-hidden></span>
        : provider === "discord"
          ? <span className="text-xs font-black" aria-hidden>DC</span>
          : provider === "facebook"
            ? <span className="text-sm font-bold" aria-hidden>f</span>
            : <span className="text-xs font-bold" aria-hidden>MS</span>;

  return (
    <button
      type="button"
      onClick={onClick}
      disabled={loading}
      aria-label={`Continue with ${label}`}
      className="flex h-11 w-full items-center justify-center gap-2 rounded-xl border border-border bg-background px-3 text-sm font-semibold text-foreground transition hover:bg-muted disabled:cursor-not-allowed disabled:opacity-60"
    >
      {loading ? <KretopiaSpinner className="h-4 w-4" /> : icon}
      <span>{loading ? "Connecting…" : label}</span>
    </button>
  );
};

const SITE_URL = import.meta.env.VITE_SITE_URL || "https://kretopia.com";

const Auth = () => {
  const reducedMotion = useReducedMotion();
  const [activeTab, setActiveTab] = useState<string>("signin");
  // Discovery precedes account creation; explicit classic entry remains available.
  // Sign-up opens on the account options. The public-source search ("one-tap claim") is the other way in: ?mode=claim, or a search already typed (?q=).
  const [signupMode, setSignupMode] = useState<"claim" | "classic">(() => {
    const p = new URLSearchParams(window.location.search);
    return p.get("mode") === "claim" || p.get("q") ? "claim" : "classic";
  });
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [inviteCode, setInviteCode] = useState("");
  const [accountType, setAccountType] = useState<"individual" | "company">("individual");
  const [loading, setLoading] = useState(false);
  const [showForgotPassword, setShowForgotPassword] = useState(false);
  const [showWaitlistForm, setShowWaitlistForm] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [oauthLoading, setOauthLoading] = useState<OAuthProvider | null>(null);
  const [magicLinkLoading, setMagicLinkLoading] = useState(false);
  const [pendingVerificationEmail, setPendingVerificationEmail] = useState<string | null>(null);

  const navigate = useNavigate();
  const { toast } = useToast();
  const [searchParams] = useSearchParams();
  const { user } = useAuth();
  const googleEnabled = useFeatureFlag("FEATURE_GOOGLE_SIGNIN");
  const appleEnabled = useFeatureFlag("FEATURE_APPLE_SIGNIN");

  // Coming back from the provider without signing in (they closed or refused the consent screen), or after the app refused a Google
  // address it could not trust: say so once, plainly, and clear the address so a refresh does not repeat it.
  useEffect(() => {
    if (typeof window === "undefined") return;
    const back = readOAuthReturn(window.location.search, window.location.hash);
    if (back) {
      toast({ title: back.kind === "cancelled" ? "Sign-in cancelled" : back.kind === "expired" ? "Link expired" : "Sign-in not completed", description: back.message, variant: back.kind === "cancelled" ? "default" : "destructive" });
      window.history.replaceState(window.history.state, "", withoutOAuthReturn(new URL(window.location.href)));
    }
    let refused: string | null = null;
    try { refused = sessionStorage.getItem(OAUTH_REFUSED_KEY); sessionStorage.removeItem(OAUTH_REFUSED_KEY); } catch { /* storage blocked: nothing to show */ }
    if (refused === "email_not_verified" || refused === "email_mismatch") {
      toast({ title: "Google sign-in refused", description: REFUSED_MESSAGE[refused], variant: "destructive" });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const claimParam = searchParams.get("claim");
  const claimProfileId = claimParam && claimParam !== "1" ? claimParam : null;
  const eventId = searchParams.get("event");
  // If user arrived via event RSVP gate, stash the return target so post-onboarding
  // and post-email-confirmation flows route them back to the event page.
  useEffect(() => {
    if (eventId && typeof window !== "undefined") {
      sessionStorage.setItem("thrivein_post_auth_redirect", `/event/${eventId}`);
    }
  }, [eventId]);
  // Honor a sessionStorage post-auth redirect set by soft-gates (AuthPrompt, etc.)
  // Falls back to ?redirect= query param, then /circle.
  const stashedRedirect = typeof window !== "undefined"
    ? sessionStorage.getItem("thrivein_post_auth_redirect")
    : null;
  const redirectTo = computePostAuthRedirect({
    eventId,
    claimProfileId,
    nextParam: searchParams.get("next"),
    redirectParam: searchParams.get("redirect"),
    stashedRedirect,
  });
  const isPasswordReset = searchParams.get("reset") === "true";
  const connectUserId = searchParams.get("connect");
  const authEntrySource = resolveAuthEntrySource(searchParams);

  // Set initial tab from URL.
  //
  // With no explicit ?tab, first-time visitors now land on Sign Up rather
  // than Sign In: sign-in attempts massively outnumbered new accounts, so
  // defaulting to Sign In was asking brand-new visitors to complete the one
  // form they cannot complete. Anyone who has signed in on this device
  // before still lands on Sign In.
  useEffect(() => {
    const tab = searchParams.get("tab");
    const isReturning = (() => {
      try {
        // Set by setLastSignInMethod() after any successful sign-in.
        return !!localStorage.getItem("thrivein_last_signin_method");
      } catch {
        return false;
      }
    })();

    if (tab === "signin") setActiveTab("signin");
    else if (tab === "signup" || searchParams.get("claim") || searchParams.get("invite") || searchParams.get("inviteCode")) {
      setActiveTab("signup");
    } else {
      setActiveTab(isReturning ? "signin" : "signup");
    }
  }, [searchParams]);

  const authLoadTime = useState(() => Date.now())[0];
  const hasTrackedView = useState(false);

  // Redirect if already authenticated & track page view
  useEffect(() => {
    if (!hasTrackedView[0]) {
      hasTrackedView[1](true);
      const trackPage = async () => {
        const { analytics, trackEvent, EventCategory } = await import("@/lib/analytics");
        analytics.pageView("auth");
        trackEvent({
          eventName: 'auth_page_loaded',
          eventCategory: EventCategory.AUTH,
          properties: {
            referrer: document.referrer,
            has_invite_code: !!(searchParams.get("invite") || searchParams.get("inviteCode") || sessionStorage.getItem("invite_code")),
            has_claim: !!searchParams.get("claim"),
            has_connect: !!searchParams.get("connect"),
            entry_source: document.referrer.includes('kretopia') ? 'internal' : document.referrer ? 'external' : 'direct',
          },
        });
      };
      trackPage();
    }

    // A password-recovery link signs the person in so they can choose a new password. Leaving for the dashboard or onboarding here
    // took the form away before they could type one, and the old password stayed in place.
    if (user && !isPasswordReset) {
      if (connectUserId) {
        handleAutoConnect(connectUserId);
      } else {
        const checkOnboarding = async () => {
          const { data: profile } = await supabase
            .from('profiles')
            .select('onboarding_completed, account_type')
            .eq('user_id', user.id)
            .single();

          if (!profile || !profile.onboarding_completed) {
            const { analytics } = await import("@/lib/analytics");
            analytics.onboardingStart();
            navigate(profile?.account_type === 'company' ? "/company-onboarding" : "/onboarding");
          } else {
            // Stage pending claim credits as candidates for returning users —
            // NEVER insert straight into `credits`. These are search-found,
            // user-supplied-context guesses, not confirmed work history; they
            // go through the same discovered_credits review screen
            // (DiscoveriesInbox on /profile) as AI-discovered credits, so the
            // user explicitly confirms/edits/removes each one before it
            // becomes part of their Passport.
            const pendingClaimRaw = sessionStorage.getItem('pending_claim_credits');
            if (pendingClaimRaw) {
              try {
                const claimData = JSON.parse(pendingClaimRaw);
                const candidatesToInsert = (claimData.credits || [])
                  .filter((c: any) => c.project && c.role)
                  .map((c: any) => ({
                    user_id: user.id,
                    project_name: c.project,
                    role: c.role,
                    year: c.year || null,
                    platform: c.platform || null,
                    source: 'search_claim',
                    status: 'pending',
                  }));
                if (candidatesToInsert.length > 0) {
                  await supabase.from('discovered_credits').insert(candidatesToInsert);
                }
                sessionStorage.setItem('show_claim_continue', JSON.stringify({
                  name: claimData.name || claimData.query,
                  count: candidatesToInsert.length,
                }));
                sessionStorage.removeItem('pending_claim_credits');
              } catch (e) { console.error('[Auth] Stage claim credits error:', e); }
            }
            sessionStorage.removeItem("thrivein_post_auth_redirect");
            navigate(redirectTo);
          }
        };
        checkOnboarding();
      }
    }

    // Pre-fill invite code
    const inviteFromUrl = searchParams.get("invite") || searchParams.get("inviteCode");
    const inviteFromSession = sessionStorage.getItem("invite_code");
    if (inviteFromUrl) {
      setInviteCode(inviteFromUrl.toUpperCase());
    } else if (inviteFromSession) {
      setInviteCode(inviteFromSession.toUpperCase());
      sessionStorage.removeItem("invite_code");
    }
  }, [user, navigate, redirectTo, searchParams, connectUserId]);

  const handleAutoConnect = async (targetUserId: string) => {
    if (!user) return;
    try {
      const before = await readConnectionState(user.id, targetUserId);
      if (before === 'pending') {
        toast({ title: "Connection request already sent" });
        navigate(`/profile/${targetUserId}`);
        return;
      }
      if (before === 'connected') {
        toast({ title: "Already Connected", description: "You're already connected with this user" });
        navigate(`${ROUTES.stages}?tab=network`);
        return;
      }

      const [{ data: targetProfile }, { data: currentProfile }] = await Promise.all([
        supabase.from('profiles').select('full_name, avatar_url, role').eq('user_id', targetUserId).single(),
        supabase.from('profiles').select('full_name, avatar_url, role').eq('user_id', user.id).single()
      ]);

      // Both of these were raw table inserts that a prior session's RLS
      // hardening (20260904090000 for connections; 20260912120000 for
      // matches) now correctly rejects -- neither insert carries the
      // swipe evidence those policies require. Routed through the same
      // RPCs Onboarding.tsx's equivalent QR-connect flow already uses.
      const { error: connectionError } = await supabase.rpc('create_bidirectional_connection', {
        user1_uuid: user.id, user2_uuid: targetUserId, connection_status: 'accepted',
      });
      if (connectionError) throw connectionError;

      // The database records a request, not a connection, unless the other person had already asked. Say which one it is.
      if (await readConnectionState(user.id, targetUserId) !== 'connected') {
        toast({ title: `Connection request sent to ${targetProfile?.full_name || 'this creator'}` });
        navigate(`/profile/${targetUserId}`);
        return;
      }

      await createDirectMatch(targetUserId);

      await supabase.from('notifications').insert([
        { user_id: user.id, type: 'connection', title: `Connected with ${targetProfile?.full_name || 'a creator'}!`, message: `You're now connected via QR code. Start collaborating!`, link: `/profile/${targetUserId}?from=match`, action_url: `/messages?user=${targetUserId}`, action_text: 'Send Message', image_url: targetProfile?.avatar_url },
        { user_id: targetUserId, type: 'connection', title: `${currentProfile?.full_name || 'Someone'} connected with you!`, message: `New connection via QR code. Say hello!`, link: `/profile/${user.id}?from=match`, action_url: `/messages?user=${user.id}`, action_text: 'Send Message', image_url: currentProfile?.avatar_url }
      ]);

      toast({ title: "Connected!", description: `You and ${targetProfile?.full_name || 'this creator'} are now connected!` });
      navigate(`/profile/${targetUserId}?from=match`);
    } catch (error) {
      console.error('Auto-connect error:', error);
      toast({ title: "Connection Failed", description: "Unable to create connection", variant: "destructive" });
      navigate(redirectTo);
    }
  };

  const handleSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);

    const { trackEvent, EventCategory } = await import("@/lib/analytics");
    trackEvent({ eventName: 'signin_attempt', eventCategory: EventCategory.AUTH, properties: { time_on_page_ms: Date.now() - authLoadTime } });
    trackSigninAttempt(authEntrySource, "email");

    try {
      try {
        localStorage.removeItem('sb-kwmcocsitwssrtzkdojh-auth-token');
        sessionStorage.clear();
        await supabase.auth.signOut({ scope: 'local' });
      } catch (cleanupErr) {
        console.warn('[Auth] Session cleanup warning:', cleanupErr);
      }

      const { error } = await supabase.auth.signInWithPassword({ email, password });

      if (error) {
        const { analytics: errAnalytics } = await import("@/lib/analytics");
        const msg = error.message || "";
        const errorType = msg.includes("Invalid login") ? "invalid_credentials"
          : msg.includes("Email not confirmed") ? "email_not_confirmed"
          : msg.includes("Failed to fetch") ? "network_error"
          : msg.toLowerCase().includes("rate") ? "rate_limited"
          : "other";
        // Always include the raw message so we can debug the 'other' bucket
        errAnalytics.errorOccurred('signin_failed', errorType, 'auth');
        trackSigninError(authEntrySource, "email", categorizeAuthError(error));

        if (msg.includes("Failed to fetch") || msg.includes("NetworkError")) {
          toast({ title: "Connection Error", description: "Please check your internet connection and try again.", variant: "destructive" });
        } else if (msg.includes("Email not confirmed")) {
          toast({
            title: "Email Not Verified",
            description: "Check your inbox for the verification link, or use 'Email me a sign-in link' to skip verification.",
            variant: "destructive",
          });
        } else if (msg.includes("Invalid login credentials")) {
          toast({
            title: "Wrong email or password",
            description: "Try 'Email me a sign-in link' above — no password needed.",
            variant: "destructive",
          });
        } else if (msg.toLowerCase().includes("rate")) {
          toast({ title: "Too many attempts", description: "Please wait a moment and try again.", variant: "destructive" });
        } else {
          toast({ title: "Sign-in failed", description: msg || "Something went wrong. Try the magic-link option above.", variant: "destructive" });
        }
      } else {
        const { analytics } = await import("@/lib/analytics");
        analytics.signIn('email');
        trackSigninSuccess(authEntrySource, "email");
        const { setLastSignInMethod } = await import("@/lib/authProviderHints");
        setLastSignInMethod("email");

        const { data: { user: signedInUser } } = await supabase.auth.getUser();
        if (signedInUser) {
          const { data: adminData } = await supabase
            .from("user_roles").select("role").eq("user_id", signedInUser.id).eq("role", "admin").maybeSingle();

          toast({ title: "Welcome back!", description: "You've successfully signed in" });
          navigate(!!adminData ? "/admin" : redirectTo);
        } else {
          navigate(redirectTo);
        }
      }
    } catch (err: any) {
      console.error('[Auth] Sign in error:', err);
      toast({ title: "Connection Error", description: "Unable to connect. Please check your internet and try again.", variant: "destructive" });
    }
    setLoading(false);
  };

  // @username sign-in — the edge function resolves the email server-side and
  // returns session tokens only; every credential failure is one generic error.
  const handleUsernameSignIn = async (username: string, usernamePassword: string) => {
    setLoading(true);

    const { trackEvent, EventCategory } = await import("@/lib/analytics");
    trackEvent({ eventName: 'signin_attempt', eventCategory: EventCategory.AUTH, properties: { method: 'username', time_on_page_ms: Date.now() - authLoadTime } });
    trackSigninAttempt(authEntrySource, "username");

    try {
      try {
        localStorage.removeItem('sb-kwmcocsitwssrtzkdojh-auth-token');
        sessionStorage.clear();
        await supabase.auth.signOut({ scope: 'local' });
      } catch (cleanupErr) {
        console.warn('[Auth] Session cleanup warning:', cleanupErr);
      }

      const { signInWithUsername, GENERIC_USERNAME_SIGNIN_ERROR } = await import("@/lib/usernameAuth");
      const result = await signInWithUsername(username, usernamePassword);

      if (!result.ok) {
        trackSigninError(authEntrySource, "username",
          result.error === "network" ? "network_error"
          : result.error === "invalid" ? "invalid_input"
          : "unknown_error");
        if (result.error === "rate_limited") {
          toast({ title: "Too many attempts", description: "Please wait a moment and try again.", variant: "destructive" });
        } else if (result.error === "network") {
          toast({ title: "Connection Error", description: "Please check your internet connection and try again.", variant: "destructive" });
        } else if (result.error === "unavailable") {
          toast({ title: "Username sign-in unavailable", description: "Sign in with your email instead — same account.", variant: "destructive" });
        } else {
          toast({ title: GENERIC_USERNAME_SIGNIN_ERROR, description: "Check your @username and password, or sign in with your email.", variant: "destructive" });
        }
      } else {
        const { analytics } = await import("@/lib/analytics");
        analytics.signIn('username');
        trackSigninSuccess(authEntrySource, "username");
        const { setLastSignInMethod } = await import("@/lib/authProviderHints");
        setLastSignInMethod("username");

        const { data: { user: signedInUser } } = await supabase.auth.getUser();
        if (signedInUser) {
          const { data: adminData } = await supabase
            .from("user_roles").select("role").eq("user_id", signedInUser.id).eq("role", "admin").maybeSingle();

          toast({ title: "Welcome back!", description: "You've successfully signed in" });
          navigate(!!adminData ? "/admin" : redirectTo);
        } else {
          navigate(redirectTo);
        }
      }
    } catch (err: any) {
      console.error('[Auth] Username sign in error:', err);
      toast({ title: "Connection Error", description: "Unable to connect. Please check your internet and try again.", variant: "destructive" });
    }
    setLoading(false);
  };

  const handleOAuthSignIn = async (provider: OAuthProvider) => {
    // A provider that is not switched on is never started, whatever calls this.
    if ((provider === "google" && !googleEnabled) || (provider === "apple" && !appleEnabled) || (provider !== "google" && provider !== "apple")) return;
    setOauthLoading(provider);
    if (provider === "google") setGoogleLoading(true);

    const { analytics } = await import("@/lib/analytics");
    analytics.featureUsed(`${provider}_auth_attempt`);
    const isSignupIntent = activeTab === "signup";
    if (isSignupIntent) trackSignupAttempt(authEntrySource, provider);
    else trackSigninAttempt(authEntrySource, provider);

    try {
      const { error } = await supabase.auth.signInWithOAuth({
        provider,
        options: {
          // Supabase performs the provider exchange; no provider secret belongs
          // in this browser bundle. The current auth URL is preserved so the
          // existing post-auth routing can continue through Auth.tsx.
          redirectTo: getAuthRedirectUrl(),
        },
      });

      if (error) {
        analytics.errorOccurred(`${provider}_auth`, error.message, "auth");
        if (isSignupIntent) trackSignupError(authEntrySource, provider, categorizeAuthError(error));
        else trackSigninError(authEntrySource, provider, categorizeAuthError(error));

        toast({
          title: `${provider[0].toUpperCase()}${provider.slice(1)} sign-in failed`,
          description: error.message || "This sign-in provider is not configured yet.",
          variant: "destructive",
        });
      }
    } catch (err: any) {
      console.error(`[Auth] ${provider} OAuth error:`, err);
      toast({
        title: "Authentication error",
        description: "Unable to start secure sign-in. Please try again.",
        variant: "destructive",
      });
    } finally {
      setOauthLoading(null);
      setGoogleLoading(false);
    }
  };

  const handleMagicLink = async () => {
    const normalizedEmail = email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
      toast({
        title: "Enter your email",
        description: "Use a valid email address to receive your secure sign-in link.",
        variant: "destructive",
      });
      return;
    }

    setMagicLinkLoading(true);
    try {
      const { error } = await supabase.auth.signInWithOtp({
        email: normalizedEmail,
        options: {
          shouldCreateUser: false,
          emailRedirectTo: getAuthRedirectUrl(),
        },
      });

      if (error) throw error;

      toast({
        title: "Check your email",
        description: "We sent you a secure, single-use sign-in link.",
      });
    } catch (error: any) {
      console.error("[Auth] Magic-link error:", error);
      toast({
        title: "Could not send sign-in link",
        description: error?.message || "Please check your email and try again.",
        variant: "destructive",
      });
    } finally {
      setMagicLinkLoading(false);
    }
  };


  const handleSignUp = async (e: React.FormEvent) => {
    e.preventDefault();

    const normalizedEmail = email.trim().toLowerCase();
    // The same policy as the checklist and the wizard's check at the field (lib/passwordPolicy): this is the last look, not the first mention.
    const passwordError = passwordPolicyError(password);

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
      toast({
        title: "Invalid email",
        description: "Enter a valid email address.",
        variant: "destructive",
      });
      return;
    }

    if (passwordError) {
      toast({
        title: "Choose a stronger password",
        description: passwordError,
        variant: "destructive",
      });
      return;
    }

    if (password !== confirmPassword) {
      toast({
        title: "Passwords do not match",
        description: "Enter the same password twice.",
        variant: "destructive",
      });
      return;
    }

    setLoading(true);
    // Everything from here is inside the try: whatever goes wrong, the button comes back and the person is told, instead of it spinning for ever.
    try {
      const { trackEvent, EventCategory } = await import("@/lib/analytics");
      trackEvent({ eventName: 'signup_attempt', eventCategory: EventCategory.AUTH, properties: { time_on_page_ms: Date.now() - authLoadTime, account_type: accountType, has_invite_code: !!inviteCode } });
      trackSignupAttempt(authEntrySource, "email");

      // Remember where the person was going (see lib/postSignupDestination): the confirmation email opens /onboarding, which ends on the
      // new Passport. This browser keeps it in the session; the account keeps a copy for a confirmation opened on another device.
      const heading = usableDestination(redirectTo);
      if (heading) { try { sessionStorage.setItem(POST_SIGNUP_STASH_KEY, heading); } catch { /* the account's copy still carries it */ } }

      const { data: signUpData, error } = await supabase.auth.signUp({
        email: normalizedEmail, password,
        options: {
          // After confirming their email, a new member lands straight on their profile,
          // always on kretopia.com (never a *.lovable.app preview host). The profile page
          // invites them to finish setup if they haven't yet.
          emailRedirectTo: getPostSignupUrl(),
          data: { account_type: accountType, invite_code: inviteCode, ...signupDestinationData(redirectTo) },
        },
      });

      if (error) {
        const { analytics: errAnalytics } = await import("@/lib/analytics");
        // Read from the server's status and code first, its words second (lib/authErrors): a limit is a limit, not a bad address.
        const kind = classifySignupError(error);
        errAnalytics.errorOccurred('signup_failed', kind, 'auth');
        trackSignupError(authEntrySource, "email", categorizeAuthError(error));

        if (kind === "already_registered") {
          toast({ title: "Account Exists", description: "This email is already registered. Switching to sign in.", variant: "destructive" });
          setActiveTab("signin");
        } else if (kind === "rate_limited") {
          toast({ ...RATE_LIMIT_NOTICE, variant: "destructive" });
        } else if (kind === "weak_password") {
          // Do not claim the client can override Supabase's server-side policy.
          // This can also mean the password was found in a breached-password list.
          toast({
            title: "Password rejected by security policy",
            description: "Try a new 12+ character password with upper/lowercase, a number and a symbol. If it still fails, choose a completely different password.",
            variant: "destructive",
          });
        } else if (kind === "network_error") {
          toast({ title: "Connection Error", description: "Please check your internet and try again.", variant: "destructive" });
        } else {
          toast({ title: "Sign-up failed", description: error.message || "Something went wrong. Try a different email or sign in instead.", variant: "destructive" });
        }
        return;
      }

      // Detect Supabase "fake user" when email already exists (identities is empty)
      if (signUpData?.user && (!signUpData.user.identities || signUpData.user.identities.length === 0)) {
        trackSignupError(authEntrySource, "email", "account_exists");
        toast({ title: "Account Exists", description: "This email is already registered. Please sign in instead.", variant: "destructive" });
        setActiveTab("signin");
        return;
      }

      const { analytics } = await import("@/lib/analytics");
      analytics.signUp('email');
      analytics.onboardingStart();
      trackSignupSuccess(authEntrySource, "email");
      if (signUpData?.user) void trackSignup(signUpData.user.id);

      if (signUpData?.user && inviteCode) {
        try {
          await supabase.rpc('use_invite_code', { code: inviteCode.trim(), user_email: normalizedEmail, new_user_id: signUpData.user.id });
        } catch (inviteErr) { console.error('Error using invite code:', inviteErr); }
      }

      if (connectUserId) localStorage.setItem('pendingConnect', connectUserId);

      // If email confirmation is required, Supabase returns a user with no session.
      // Don't navigate to /onboarding (it would bounce back to /auth) — show a "check your email" screen instead.
      if (!signUpData?.session) {
        setPendingVerificationEmail(normalizedEmail);
        toast({ title: "Check your email", description: "We sent you a verification link to finish signing up." });
        return;
      }

      toast({ title: "Welcome to Kretopia!", description: "Let's set up your profile." });
      const postSignupTarget = eventId
        ? `/event/${eventId}`
        : accountType === "company" ? "/company-onboarding" : "/onboarding";
      navigate(postSignupTarget);
    } catch (unexpected) {
      // The call itself threw (storage refused the session, a response that was not what it should be...): it used to leave the form stuck.
      console.error("[Auth] Sign-up error:", unexpected);
      trackSignupError(authEntrySource, "email", categorizeAuthError(unexpected));
      toast({
        title: "Sign-up failed",
        description: (unexpected as { message?: string })?.message || "Something went wrong. Please try again.",
        variant: "destructive",
      });
    } finally {
      setLoading(false);
    }
  };

  const handlePasswordReset = async (newPassword: string) => {
    setLoading(true);
    const { error } = await supabase.auth.updateUser({ password: newPassword });
    if (error) {
      const noSession = /session/i.test(error.message);
      toast({
        title: noSession ? "Link expired" : "Password not changed",
        description: noSession ? "This reset link has expired or was already used. Request a new one from Sign in." : error.message,
        variant: "destructive",
      });
    } else {
      toast({ title: "Password Reset Successful", description: "Your password has been updated. Start matching!" });
      setTimeout(() => navigate(ROUTES.stages), 1500);
    }
    setLoading(false);
  };

  return (
    <div className="flex min-h-screen" style={{ backgroundColor: "hsl(var(--background))" }}>
      <AuthBrandingPanel
        audience={accountType === "company" ? "company" : "creative"}
        mode={activeTab === "signup" ? "signup" : "signin"}
      />

      {/* Right column stays fixed in the viewport — only the form scrolls internally,
          so loading a credit/profile from the landing search never shifts the page.
          Top-aligned (no `my-auto`) so the heading sits at exactly the column's own
          top padding — the same `pt-8 sm:pt-12` the left branding panel's logo uses,
          so the two sides' top margins genuinely match instead of both being
          independently vertically centered (which only coincidentally lines up,
          and only when both columns' content happens to be the same height). */}
      <div className="relative flex w-full lg:w-1/2 items-start justify-center px-4 sm:px-6 py-8 sm:py-12 overflow-hidden lg:sticky lg:top-0 lg:h-screen lg:overflow-y-auto">
        {/* Ambient AI-glow behind the form — same language as the landing hero */}
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 ai-ambient-breathe"
          style={{ background: `radial-gradient(55% 45% at 50% 20%, ${kGlow(8)}, transparent 65%)` }}
        />
        <motion.div
          initial={reducedMotion ? false : { opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6, ease: [0.2, 0.65, 0.3, 0.95] }}
          className="relative w-full max-w-md"
        >
          {activeTab === "signup" && !isPasswordReset && !pendingVerificationEmail ? (
            <Link
              to="/auth?tab=signin"
              className="mb-6 inline-flex items-center gap-2 rounded-md text-sm font-semibold text-muted-foreground transition-colors hover:text-foreground focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            >
              <KretopiaIcon name="arrow-left" size={16} />
              Back to sign in
            </Link>
          ) : (
            <a
              href={SITE_URL}
              className="mb-6 inline-flex items-center gap-2 rounded-md text-sm font-semibold text-muted-foreground transition-colors hover:text-foreground focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            >
              <KretopiaIcon name="arrow-left" size={16} />
              Back to kretopia.com
            </a>
          )}
          <div className="mb-6 sm:mb-8 text-center">
            <div className="lg:hidden mb-4">
              <BrandLogo size="lg" showBeta linkToHome />
            </div>
            <h1
              className="landing-h2 landing-glow whitespace-nowrap"
              style={{ color: "hsl(var(--foreground))", fontSize: "clamp(1.375rem, 5.5vw, 1.875rem)" }}
            >
              {isPasswordReset ? "Set a new password" : (
                // No inline color: .pink-glow-breathe's own project-wide
                // gradient-scope CSS rule (index.css) paints it -- an
                // inline color here would win on specificity and silently
                // override the gradient with a flat fill.
                <>Welcome to <span className="italic pink-glow-breathe">Kretopia</span></>
              )}
            </h1>
            <p className="landing-sub mt-3" style={{ color: "hsl(var(--muted-foreground))" }}>
              {isPasswordReset
                ? "Choose a new password for your account."
                : activeTab === "signup"
                  ? (accountType === "company" ? "Create your company account." : "Create your Creative Passport.")
                  : "Sign in to your Creative Passport."}
            </p>
          </div>

          {!isPasswordReset && !pendingVerificationEmail && (
            <div className="mb-4 grid grid-cols-2 gap-1 rounded-lg border border-border bg-muted/40 p-1" role="group" aria-label="I am">
              {([["individual", "A creative", "profile"], ["company", "A company", "company"]] as const).map(([value, label, icon]) => (
                <button
                  key={value}
                  type="button"
                  onClick={() => setAccountType(value)}
                  aria-pressed={accountType === value}
                  className={`flex items-center justify-center gap-2 rounded-md px-3 py-2 text-sm font-semibold transition-colors ${accountType === value ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"}`}
                >
                  <KretopiaIcon name={icon} size={16} />
                  {label}
                </button>
              ))}
            </div>
          )}

          {/* Editorial form shell — same language as the Hire Talent brief form */}
          <div className="rounded-lg border border-border bg-foreground/[0.02] overflow-hidden">
            {!isPasswordReset && activeTab === "signup" && (
              <div className="p-4 sm:p-5 border-b border-border" style={{ background: `linear-gradient(90deg, ${kGlow(8)}, transparent, transparent)` }}>
                <div className="flex items-center gap-3 mb-4">
                  <span className="flex h-9 w-9 items-center justify-center rounded-xl" style={{ backgroundColor: kGlow(12) }}>
                    <KretopiaIcon name="generate" size={16} style={{ color: "hsl(var(--energy))" }} />
                  </span>
                  <div className="min-w-0">
                    <p className="text-foreground font-semibold text-sm">Start with Kreto</p>
                    <p className="text-foreground/50 text-xs">Discover your public sources before joining Kretopia.</p>
                  </div>
                </div>
                {signupMode === "classic" && <FunnelStepper current="signup" authStyle />}
              </div>
            )}

            <div className="p-4 sm:p-6 min-h-[420px]">


          {isPasswordReset ? (
            <PasswordResetForm loading={loading} onSubmit={handlePasswordReset} />
          ) : pendingVerificationEmail ? (
            <div className="rounded-2xl border border-border bg-card p-6 text-center space-y-4">
              <div className="mx-auto w-12 h-12 rounded-full bg-primary/10 flex items-center justify-center">
                <KretopiaIcon name="mail" size={24} className="text-primary" />
              </div>
              <div>
                <h2 className="font-semibold text-lg">Check your inbox</h2>
                <p className="text-sm text-muted-foreground mt-1">
                  We sent a confirmation link to <span className="font-medium text-foreground">{pendingVerificationEmail}</span>.
                  Open it to finish signing up.
                </p>
              </div>
              <button
                type="button"
                onClick={async () => {
                  try {
                    // Without emailRedirectTo the resent link falls back to the server's default
                    // site URL (a *.lovable.app host) instead of the profile on kretopia.com.
                    const { error: resendError } = await supabase.auth.resend({
                      type: "signup",
                      email: pendingVerificationEmail,
                      options: { emailRedirectTo: getPostSignupUrl() },
                    });
                    // resend answers with an error object, it does not throw: a refusal (a limit, a failure) is read from the answer,
                    // or the person is told it was sent when it was not.
                    if (resendError) throw resendError;
                    toast({ title: "Confirmation email sent again" });
                  } catch (err: any) {
                    toast({ title: "Could not resend", description: err?.message || "Try again in a moment.", variant: "destructive" });
                  }
                }}
                className="text-sm text-foreground font-semibold underline underline-offset-4 hover:text-foreground/70 transition-colors"
              >
                Send the link again
              </button>
              <div>
                <button
                  type="button"
                  onClick={() => { setPendingVerificationEmail(null); setActiveTab("signin"); }}
                  className="text-xs text-foreground/60 underline underline-offset-4 hover:text-foreground transition-colors"
                >
                  Use another email
                </button>
              </div>
            </div>
          ) : (
            <Tabs value={activeTab} onValueChange={async (tab) => {
              setActiveTab(tab);
              const { trackEvent, EventCategory } = await import("@/lib/analytics");
              trackEvent({ eventName: 'auth_tab_switch', eventCategory: EventCategory.AUTH, properties: { tab, time_on_page_ms: Date.now() - authLoadTime } });
            }} className="w-full">
              <TabsList className="mb-6 grid w-full grid-cols-2">
                <TabsTrigger value="signin">Sign in</TabsTrigger>
                <TabsTrigger value="signup">Sign up</TabsTrigger>
              </TabsList>

              <TabsContent value="signin">
                  {appleEnabled && (
                    <>
                      <div className="mb-5 space-y-2">
                        <div className="grid grid-cols-2 gap-2">
                          <OAuthButton provider="apple" label="Apple" onClick={() => handleOAuthSignIn("apple")} loading={oauthLoading === "apple"} />
                        </div>
                      </div>
                      <div className="mb-5 flex items-center gap-2">
                        <div className="h-px flex-1 bg-border" />
                        <span className="text-[10px] font-semibold uppercase tracking-widest text-muted-foreground/60">or</span>
                        <div className="h-px flex-1 bg-border" />
                      </div>
                    </>
                  )}

                <SignInForm
                  email={email} setEmail={setEmail}
                  password={password} setPassword={setPassword}
                  loading={loading} onSubmit={handleSignIn}
                  onUsernameSubmit={handleUsernameSignIn}
                  onForgotPassword={() => setShowForgotPassword(true)}
                  onGoogleSignIn={() => handleOAuthSignIn("google")}
                  googleLoading={googleLoading}
                  hideOAuth={!googleEnabled}
                />

                <button
                  type="button"
                  onClick={handleMagicLink}
                  disabled={loading || magicLinkLoading}
                  className="mt-3 flex w-full items-center justify-center gap-2 text-xs font-semibold text-muted-foreground transition hover:text-foreground disabled:opacity-60"
                >
                  <KretopiaIcon name="mail" size={14} />
                  {magicLinkLoading ? "Sending secure link…" : "Email me a sign-in link instead"}
                </button>

                <p className="mt-4 text-center text-sm text-muted-foreground">
                  New to Kretopia?{" "}
                  <button type="button" onClick={() => setActiveTab("signup")} className="font-semibold text-primary underline underline-offset-4">
                    Create an account
                  </button>
                </p>
              </TabsContent>

              <TabsContent value="signup">
                {signupMode === "claim" ? (
                  <>
                    <PublicPresenceSearch
                      initialQuery={searchParams.get("q") || undefined}
                      onContinue={() => setSignupMode("classic")}
                    />
                    <div className="mt-4 text-center">
                      <button
                        type="button"
                        onClick={() => setSignupMode("classic")}
                        className="text-xs text-foreground/60 underline underline-offset-4 hover:text-foreground transition-colors"
                      >
                        Use email & password instead
                      </button>
                    </div>
                  </>
                ) : (
                  <>
                    {appleEnabled && (
                      <>
                        <div className="mb-5 space-y-2">
                          <div className="grid grid-cols-2 gap-2">
                            <OAuthButton provider="apple" label="Apple" onClick={() => handleOAuthSignIn("apple")} loading={oauthLoading === "apple"} />
                          </div>
                        </div>
                        <div className="mb-5 flex items-center gap-2">
                          <div className="h-px flex-1 bg-border" />
                          <span className="text-[10px] font-semibold uppercase tracking-widest text-muted-foreground/60">or</span>
                          <div className="h-px flex-1 bg-border" />
                        </div>
                      </>
                    )}
                    <SignUpWizard
                      email={email} setEmail={setEmail}
                      password={password} setPassword={setPassword}
                      confirmPassword={confirmPassword} setConfirmPassword={setConfirmPassword}
                      accountType={accountType} setAccountType={setAccountType}
                      loading={loading} onSubmit={handleSignUp}
                      onGoogleSignIn={() => handleOAuthSignIn("google")}
                      googleLoading={googleLoading}
                      hideOAuth={!googleEnabled}
                    />
                    <p className="mt-3 flex items-start gap-2 text-xs leading-relaxed text-muted-foreground">
                      <KretopiaIcon name="shield" size={14} className="mt-0.5 shrink-0" />
                      Use 12 or more characters, with upper and lower case, a number and a symbol.
                    </p>
                    <div className="mt-4 text-center">
                      <button
                        type="button"
                        onClick={() => setSignupMode("claim")}
                        className="text-xs text-foreground underline underline-offset-4 hover:text-foreground/70 font-semibold transition-colors"
                      >
                        Find my public profile first instead
                      </button>
                    </div>
                  </>
                )}
              </TabsContent>
            </Tabs>
          )}
            </div>
          </div>



          <ForgotPasswordDialog open={showForgotPassword} onOpenChange={setShowForgotPassword} />

          <Dialog open={showWaitlistForm} onOpenChange={setShowWaitlistForm}>
            <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
              <DialogHeader>
                <DialogTitle className="flex items-center gap-2">
                  <KretopiaIcon name="lock" size={20} className="text-primary" /> Request access
                </DialogTitle>
                <DialogDescription>No invite code? Apply to join and we'll verify your profile.</DialogDescription>
              </DialogHeader>
              <WaitlistForm />
            </DialogContent>
          </Dialog>
        </motion.div>
      </div>
    </div>
  );
};

export default Auth;
