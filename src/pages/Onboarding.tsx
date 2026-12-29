import { trackPassportStarted } from "@/lib/productAnalytics";
import { createDirectMatch } from "@/lib/createDirectMatch";
import { useState, useEffect, useCallback, useRef } from "react";
import { useNavigate } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { FeaturePageHeader } from "@/components/features/FeaturePageHeader";
import { StudioFeatureShell } from "@/components/studio-reference/StudioFeatureShell";
import { saveOnboardingCredits } from "@/lib/onboardingCredits";
import { saveOnboardingProfile, ONBOARDING_PASSPORT_PATH } from "@/lib/onboardingProfile";
import { KretoMark } from "@/components/brand/KretoMark";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Avatar, AvatarImage, AvatarFallback } from "@/components/ui/avatar";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import { ToastAction } from "@/components/ui/toast";
import { Camera, Upload, CheckCircle2, ArrowRight, Mail, X, Sparkles, Search, Globe, Link2, Edit3, AlertCircle, IdCard } from "lucide-react";
import { KretopiaSpinner } from "@/components/brand/KretopiaLoader";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { hasAcceptedCurrentTerms, recordTermsAcceptance } from "@/lib/termsAcceptance";
import { SEO } from "@/components/SEO";
import { ImageCropDialog } from "@/components/ImageCropDialog";
import { FirstStampReveal } from "@/components/onboarding/FirstStampReveal";
import { useAuth } from "@/hooks/useAuth";
import { ROLE_OPTIONS } from "@/components/profile/ProfileEditDialog";
import { LOCATION_HIERARCHY } from "@/lib/locationGroups";
import { IntentPicker } from "@/components/intent/IntentPicker";
import { FunnelStepper, type StepKey } from "@/components/onboarding/FunnelStepper";
import { BRAND } from "@/lib/brandLexicon";
import { getPostSignupUrl } from "@/lib/authRedirect";
import { canJoinDirectly } from "@/lib/eventEntry";
import { normalizeUsername, validateUsername, USERNAME_MAX } from "@/lib/username";
import { normalizeImportUrl, withDeadline, type LinkImportResult } from "@/lib/importUrl";
import { classifyImportFailure, IMPORT_FAILURE_MESSAGES } from "@/lib/importFailure";
import { isFeatureEnabled } from "@/lib/featureFlags";
import { deleteServerDraft, hasDraftContent, loadServerDraft, pickDraft, saveServerDraft, type DraftPayload } from "@/lib/onboardingServerDraft";
import { COMPANY_ONBOARDING_PATH } from "@/lib/onboardingRoute";
import { provenanceFromImport, withoutProvenance, type ProvenanceMap, type ReviewField } from "@/lib/importProvenance";
import { DiscoveredCreditsList, FieldProvenanceNote, ProvenanceLegend } from "@/components/onboarding/ImportReview";
import { OptionalIntentStep } from "@/components/onboarding/OptionalIntentStep";
import { claimOnboardingUsername, isOnboardingUsernameTaken, UsernameTakenError } from "@/lib/onboardingUsername";
import { POST_SIGNUP_META_KEY, takePostSignupDestination } from "@/lib/postSignupDestination";

// Wave 1 reframe: Find your work → Confirm credits → Launch profile
// (internal phase ids unchanged for analytics continuity)
type OnboardingPhase = "discover" | "review" | "verify";

const PROFESSIONAL_URLS = [
  { label: "LinkedIn", placeholder: "linkedin.com/in/yourname", icon: "💼" },
  { label: "IMDb", placeholder: "imdb.com/name/nm...", icon: "🎬" },
  { label: "Spotify", placeholder: "open.spotify.com/artist/...", icon: "🎵" },
  { label: "YouTube", placeholder: "youtube.com/@channel", icon: "📺" },
  { label: "Behance", placeholder: "behance.net/yourname", icon: "🎨" },
  { label: "Other", placeholder: "Your portfolio or professional URL", icon: "🌐" },
];

/** What a saved draft may hold (browser or server); every field is optional and checked before it is applied. */
interface ResumedDraft {
  fullName?: string; profileUrl?: string; role?: string; location?: string; bio?: string; skills?: string[]; avatarUrl?: string; username?: string;
  discoveredCredits?: unknown[]; selectedCredits?: number[]; primaryIntents?: import("@/lib/intents").PrimaryIntent[];
  provenance?: ProvenanceMap; intentSkipped?: boolean; phase?: OnboardingPhase;
}

export default function Onboarding() {
  const navigate = useNavigate();
  const { toast } = useToast();
  const { user } = useAuth();
  // Kretopia's Terms and Conditions: accepted once per version, recorded on the account before the Passport launches.
  const termsAlreadyAccepted = hasAcceptedCurrentTerms(user);
  const [termsChecked, setTermsChecked] = useState(false);

  const [phase, setPhase] = useState<OnboardingPhase>("discover");
  const [loading, setLoading] = useState(false);
  const [saveStatus, setSaveStatus] = useState<"idle" | "saving" | "error">("idle");
  const [userId, setUserId] = useState<string>("");
  const persistedStepRef = useRef(0);
  const notifiedStepsRef = useRef(new Set<number>());

  // Discover phase
  const [fullName, setFullName] = useState("");
  const [profileUrl, setProfileUrl] = useState("");
  const [searching, setSearching] = useState(false);
  const [searchAttempted, setSearchAttempted] = useState(false);
  const [notFound, setNotFound] = useState(false);
  const [enteredEmpty, setEnteredEmpty] = useState(false);
  // Why the link import did not give everything: shown in the review step, which stays fully editable.
  const [importNotice, setImportNotice] = useState<string | null>(null);
  // Onboarding V2 review (flag): where each filled value came from. A value with no entry is the person's own.
  const reviewV2 = isFeatureEnabled("FEATURE_ONBOARDING_V2_REVIEW");
  // Onboarding V2 intent (flag): the person may skip it; the choice is kept with the draft so a resume does not ask again.
  const intentV2 = isFeatureEnabled("FEATURE_ONBOARDING_V2_INTENT");
  const [intentSkipped, setIntentSkipped] = useState(false);
  // Onboarding V2 server draft (flag): the draft is also kept on the server so a closed tab or another device resumes. Quietly off while the table is missing.
  const serverDraftV2 = isFeatureEnabled("FEATURE_ONBOARDING_V2_SERVER_DRAFT");
  const [provenance, setProvenance] = useState<ProvenanceMap>({});
  const ownField = (field: ReviewField) => setProvenance((p) => withoutProvenance(p, field));
  const removeImported = (field: ReviewField) => {
    if (field === "full_name") setFullName("");
    else if (field === "role") { setRole(""); setShowCustomRole(false); }
    else if (field === "bio") setBio("");
    else if (field === "location") { setLocation(""); setSelectedCountry(""); }
    else setSkills([]);
    ownField(field);
  };
  const noteFor = (field: ReviewField, label: string, extra?: { valuePreview?: string; removable?: boolean }) =>
    reviewV2 && provenance[field] ? (
      <FieldProvenanceNote provenance={provenance[field]!} fieldLabel={label} valuePreview={extra?.valuePreview}
        onRemove={extra?.removable === false ? undefined : () => removeImported(field)} />
    ) : null;

  // Review phase — AI-populated, user-editable
  const [avatarUrl, setAvatarUrl] = useState("");
  const [role, setRole] = useState("");
  const [location, setLocation] = useState("");
  const [bio, setBio] = useState("");
  const [skills, setSkills] = useState<string[]>([]);
  const [discoveredCredits, setDiscoveredCredits] = useState<any[]>([]);
  const [selectedCredits, setSelectedCredits] = useState<Set<number>>(new Set());
  const [showCustomRole, setShowCustomRole] = useState(false);
  const [selectedCountry, setSelectedCountry] = useState("");

  // Avatar upload
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [generatingBio, setGeneratingBio] = useState(false);
  const [showCropDialog, setShowCropDialog] = useState(false);
  const [tempImageUrl, setTempImageUrl] = useState("");

  // Email verification
  const [emailToVerify, setEmailToVerify] = useState("");
  const [resendingEmail, setResendingEmail] = useState(false);

  // Primary intents — what the user is here to do (multi-select max 2)
  const [primaryIntents, setPrimaryIntents] = useState<import("@/lib/intents").PrimaryIntent[]>([]);

  // First-Stamp reveal moment (shown between discover → review when ≥1 credit found)
  const [showFirstStamp, setShowFirstStamp] = useState(false);

  // Username / @handle — claimed before discovery
  const [username, setUsername] = useState("");
  const [usernameTouched, setUsernameTouched] = useState(false);
  const [usernameStatus, setUsernameStatus] = useState<"idle" | "checking" | "available" | "taken" | "invalid" | "yours">("idle");
  const savedUsernameRef = useRef("");

  useEffect(() => {
    if (user) checkOnboardingStatus();
  }, [user]);

  // Nothing here is written to the DB until the final submit (handleSaveProfile) —
  // so without a client-side draft, a mid-flow refresh (or a mobile browser reloading
  // a backgrounded tab) silently wipes everything the user just typed or discovered.
  // Gate saves on hydratedRef so we never overwrite a real draft with the empty
  // initial state before checkOnboardingStatus has had a chance to restore it.
  const hydratedRef = useRef(false);
  const draftKey = userId ? `onboarding_draft:${userId}` : null;

  useEffect(() => {
    if (!hydratedRef.current || !draftKey) return;
    try {
      sessionStorage.setItem(draftKey, JSON.stringify({
        ts: Date.now(),
        phase, fullName, profileUrl, role, location, bio, skills,
        avatarUrl, username, discoveredCredits,
        selectedCredits: Array.from(selectedCredits),
        primaryIntents, provenance, intentSkipped,
      }));
    } catch (e) { console.error("Save onboarding draft:", e); }
  }, [draftKey, phase, fullName, profileUrl, role, location, bio, skills, avatarUrl, username, discoveredCredits, selectedCredits, primaryIntents, provenance, intentSkipped]);

  // Server copy of the draft (flag): written a moment after the last edit, only when there is something to keep, and never in place of the final save.
  const finishedRef = useRef(false);
  useEffect(() => {
    if (!serverDraftV2 || !hydratedRef.current || !userId || finishedRef.current) return;
    if (!hasDraftContent({ fullName, profileUrl, role, location, bio, skills, discoveredCredits, primaryIntents })) return;
    const t = setTimeout(() => {
      if (finishedRef.current) return;
      void saveServerDraft(userId, {
        ts: Date.now(),
        phase, fullName, profileUrl, role, location, bio, skills,
        avatarUrl, username, discoveredCredits,
        selectedCredits: Array.from(selectedCredits),
        primaryIntents, provenance, intentSkipped,
      });
    }, 1500);
    return () => clearTimeout(t);
  }, [serverDraftV2, userId, phase, fullName, profileUrl, role, location, bio, skills, avatarUrl, username, discoveredCredits, selectedCredits, primaryIntents, provenance, intentSkipped]);

  useEffect(() => {
    if (user?.email) setEmailToVerify(user.email);
  }, [user]);

  const checkOnboardingStatus = async () => {
    if (!user) { navigate("/auth"); return; }
    setUserId(user.id);

    const { data: profileData } = await supabase
      .from("profiles")
      .select("full_name, role, location, avatar_url, bio, username, onboarding_completed, onboarding_started_at, onboarding_step, account_type")
      .eq("user_id", user.id)
      .single();

    if (profileData?.username) {
      savedUsernameRef.current = profileData.username;
      setUsername(profileData.username);
      setUsernameStatus("yours");
    }

    persistedStepRef.current = profileData?.onboarding_step || 0;

    if (profileData?.onboarding_completed) { navigate(ONBOARDING_PASSPORT_PATH, { replace: true }); return; }
    // A company that reaches the creator flow (a bookmark, Back) continues in its own onboarding.
    if (profileData?.account_type === "company") { navigate(COMPANY_ONBOARDING_PATH, { replace: true }); return; }

    // Extract OAuth identity (Google) for prefill
    const meta = (user.user_metadata || {}) as Record<string, any>;
    const oauthName: string =
      meta.full_name ||
      meta.name ||
      [meta.given_name, meta.family_name].filter(Boolean).join(" ") ||
      "";
    const oauthAvatar: string = meta.avatar_url || meta.picture || "";
    const provider = (user.app_metadata as any)?.provider || "";
    const isOAuthUser = provider === "google";

    // Pre-populate from existing profile data
    let resolvedName = "";
    if (profileData) {
      const name = profileData.full_name === "New User" ? "" : (profileData.full_name || "");
      resolvedName = name || (isOAuthUser ? oauthName : "");
      setFullName(resolvedName);
      if (profileData.role && profileData.role !== "Creator" && profileData.role !== "Company") setRole(profileData.role);
      if (profileData.location) setLocation(profileData.location);
      if (profileData.avatar_url) setAvatarUrl(profileData.avatar_url);
      else if (oauthAvatar) setAvatarUrl(oauthAvatar);
      if (profileData.bio) setBio(profileData.bio);

      // If OAuth user with no saved name yet, persist it so it sticks
      if (!profileData.full_name || profileData.full_name === "New User") {
        if (resolvedName) {
          supabase.from("profiles").update({ full_name: resolvedName }).eq("user_id", user.id).then();
        }
      }

      // If we already have a name from claim flow, auto-search
      if (resolvedName && resolvedName.length >= 3) {
        // Check if there are pending claim credits (Flow A)
        const pendingClaimRaw = sessionStorage.getItem("pending_claim_credits");
        if (pendingClaimRaw) {
          try {
            const claimData = JSON.parse(pendingClaimRaw);
            if (claimData.credits?.length > 0) {
              setDiscoveredCredits(claimData.credits.map((c: any, i: number) => ({
                project_name: c.project || c.project_name,
                role: c.role,
                year: c.year,
                platform: c.platform,
                source: "claim",
              })));
              // Don't auto-select — let user choose which credits to claim
              setSelectedCredits(new Set());
            }
            sessionStorage.removeItem("pending_claim_credits");
          } catch (e) { console.error("Parse pending credits:", e); }
        }
      }
    }

    // Restore an in-progress draft (e.g. after a refresh). DB fields above take
    // priority wherever they're already populated — the draft only fills gaps
    // for fields that never get saved until the final submit.
    try {
      const draftRaw = sessionStorage.getItem(`onboarding_draft:${user.id}`);
      const localDraft: DraftPayload | null = draftRaw ? JSON.parse(draftRaw) : null;
      let serverDraft: { draft: DraftPayload; savedAt: number } | null = null;
      if (serverDraftV2) {
        // Bounded: a slow or failing server never holds the form back; the browser draft is used instead.
        const found = await Promise.race([loadServerDraft(user.id), new Promise<null>((r) => setTimeout(() => r(null), 3000))]);
        if (found && found.state === "found") serverDraft = { draft: found.draft, savedAt: found.savedAt };
      }
      const picked = pickDraft(localDraft, serverDraft);
      if (localDraft && !picked) sessionStorage.removeItem(`onboarding_draft:${user.id}`);
      if (picked) {
        const draft = picked.draft as ResumedDraft;
        if (draft.fullName && !resolvedName) setFullName(draft.fullName);
        if (draft.profileUrl) setProfileUrl(draft.profileUrl);
        if (draft.role && !profileData?.role) setRole(draft.role);
        if (draft.location && !profileData?.location) setLocation(draft.location);
        if (draft.bio && !profileData?.bio) setBio(draft.bio);
        if (draft.skills?.length) setSkills(draft.skills);
        if (draft.avatarUrl && !profileData?.avatar_url) setAvatarUrl(draft.avatarUrl);
        if (draft.username && !profileData?.username) setUsername(draft.username);
        if (draft.discoveredCredits?.length) setDiscoveredCredits(draft.discoveredCredits);
        if (draft.selectedCredits?.length) setSelectedCredits(new Set(draft.selectedCredits));
        if (draft.primaryIntents?.length) setPrimaryIntents(draft.primaryIntents);
        if (draft.provenance && typeof draft.provenance === "object") setProvenance(draft.provenance);
        if (draft.intentSkipped === true) setIntentSkipped(true);
        if (draft.phase && draft.phase !== "discover") setPhase(draft.phase);
      }
    } catch (e) { console.error("Restore onboarding draft:", e); }
    hydratedRef.current = true;

    if (!profileData?.onboarding_started_at) {
      await supabase.from("profiles").update({
        onboarding_started_at: new Date().toISOString(),
        onboarding_step: 1,
      }).eq("user_id", user.id);
      void trackPassportStarted(user.id);
    }

    const { analytics } = await import("@/lib/analytics");
    analytics.onboardingStart();

    // Auto-run search-claim for fresh OAuth users with a usable name
    const isFreshOAuth =
      isOAuthUser &&
      (!profileData?.full_name || profileData.full_name === "New User") &&
      resolvedName.length >= 3;

    if (isFreshOAuth) {
      try {
        analytics.featureUsed(`oauth_autosearch_${provider}`);
      } catch {}
      // Defer one tick so state from setFullName commits before search reads it
      setTimeout(() => { handleDiscoverProfile(); }, 50);
    }
  };

  const persistMilestone = async (step: 2 | 3) => {
    if (!user || persistedStepRef.current >= step) return true;
    const { error } = await supabase
      .from("profiles")
      .update({ onboarding_step: step })
      .eq("user_id", user.id);
    if (error) {
      console.error(`[Onboarding] Failed to persist step ${step}:`, error);
      toast({
        title: "Progress not saved yet",
        description: "Try again before continuing.",
        variant: "destructive",
      });
      return false;
    }
    persistedStepRef.current = step;
    return true;
  };

  const notifyMilestone = (step: 2 | 3) => {
    if (notifiedStepsRef.current.has(step)) return;
    notifiedStepsRef.current.add(step);
    if (step === 2) {
      toast({
        title: "Your creative direction is set.",
        description: "Now add the details that help Kreto find the right people and Calls.",
      });
      return;
    }
    toast({
      title: "You’re in.",
      description: "Your Passport is ready to grow — Kreto has a few next moves for you.",
      action: (
        <ToastAction altText="View my Passport" onClick={() => navigate("/profile")}>
          View Passport
        </ToastAction>
      ),
    });
  };


  // ─── AI DISCOVERY ───
  const handleDiscoverProfile = async () => {
    if (!fullName?.trim() || fullName.trim().length < 3) {
      toast({ title: "Enter your full name", description: "We need at least 3 characters to search", variant: "destructive" });
      return;
    }
    if (!isHandleValid(username) || usernameStatus === "taken") {
      toast({ title: "Pick your @handle first", description: "Your unique creative handle is needed before we search.", variant: "destructive" });
      return;
    }
    if (!(await saveUsernameIfReady())) return;
    if (!(await persistMilestone(2))) return;
    notifyMilestone(2);
    setSearching(true);
    setSearchAttempted(true);
    setNotFound(false);

    // Step 2: user submitted AI search
    try {
      const { analytics } = await import("@/lib/analytics");
      analytics.onboardingStep(2, "ai_search_submitted");
    } catch {}

    try {
      // Each call has its own deadline: a slow link import must not throw away a profile search that already answered.
      const rawLink = profileUrl.trim();
      const linkToImport = rawLink ? normalizeImportUrl(rawLink) : null;
      setImportNotice(rawLink && !linkToImport ? IMPORT_FAILURE_MESSAGES.invalid_url : null);

      const autofillCall = withDeadline(
        supabase.functions.invoke("ai-autofill-profile", {
          body: { full_name: fullName.trim(), url: linkToImport, current_role: role || null },
        }),
        25000,
        "profile search",
      ).catch(() => null);

      const importCall = linkToImport
        ? withDeadline(supabase.functions.invoke("import-profile-url", { body: { url: linkToImport } }), 50000, "link import")
            .then((result) => ({ result }), (err) => ({ err }))
        : Promise.resolve(null);

      const [autofillResult, importSettled] = await Promise.all([autofillCall, importCall]);

      // What the link import said, in words people can act on. A failed import is a branch, not the end: the form stays open.
      let importData: LinkImportResult | null = null;
      if (importSettled) {
        const settled = importSettled as { result?: { data?: LinkImportResult; error?: unknown }; err?: unknown };
        if (settled.err) {
          const timedOut = /timed out/i.test((settled.err as Error)?.message ?? "");
          const failure = timedOut
            ? { message: IMPORT_FAILURE_MESSAGES.timeout }
            : await classifyImportFailure({ error: settled.err });
          setImportNotice(failure.message);
        } else if (settled.result?.error || settled.result?.data?.success === false || settled.result?.data?.error) {
          setImportNotice((await classifyImportFailure(settled.result as { data?: unknown; error?: unknown })).message);
        } else {
          importData = settled.result?.data ?? null;
          if (importData?.login_wall) {
            setImportNotice("This page asks for a login, so only the name and headline it shows publicly were read. Check them before you continue.");
          }
        }
      }

      const results = [autofillResult, importData ? { data: importData } : null];
      const autofillData = results[0]?.data?.profile;

      let foundAnything = false;
      // Which fields each source filled, so the review can say where a value came from.
      const suggested: ReviewField[] = [];
      const fromLink: ReviewField[] = [];

      // Merge autofill data
      if (autofillData) {
        if (autofillData.role && !role) { setRole(autofillData.role); suggested.push("role"); }
        if (autofillData.location && !location) {
          setLocation(autofillData.location);
          suggested.push("location");
          // Try to set country from location
          const loc = autofillData.location.toLowerCase();
          const matchedCountry = LOCATION_HIERARCHY.find(c =>
            loc.includes(c.label.toLowerCase()) || c.cities.some(city => loc.includes(city.label.toLowerCase()))
          );
          if (matchedCountry) setSelectedCountry(matchedCountry.value);
        }
        if (autofillData.bio && !bio) { setBio(autofillData.bio); suggested.push("bio"); }
        if (autofillData.skills?.length) { setSkills(prev => [...new Set([...prev, ...autofillData.skills.slice(0, 10)])]); suggested.push("skills"); }
        if (autofillData.avatar_url && !avatarUrl) setAvatarUrl(autofillData.avatar_url);
        if (autofillData.role || autofillData.bio || autofillData.skills?.length) foundAnything = true;
      }

      // Merge import data (credits from URL)
      if (importData && !importData.error) {
        if (importData.full_name && !fullName) { setFullName(importData.full_name); fromLink.push("full_name"); }
        if (importData.role && !role && !autofillData?.role) { setRole(importData.role); fromLink.push("role"); }
        if (importData.bio && !bio && !autofillData?.bio) { setBio(importData.bio); fromLink.push("bio"); }
        if (importData.location && !location && !autofillData?.location) { setLocation(importData.location); fromLink.push("location"); }
        if (importData.skills?.length) { setSkills(prev => [...new Set([...prev, ...importData.skills.slice(0, 10)])]); fromLink.push("skills"); }

        if (importData.credits?.length) {
          const newCredits = importData.credits.map((c: any) => ({
            project_name: c.project_name,
            role: c.role,
            project_type: c.project_type,
            year: c.year,
            source: "url_import",
            source_url: importData.source_url,
          }));
          setDiscoveredCredits(prev => [...prev, ...newCredits]);
          // Don't auto-select imported credits — user must opt-in
          foundAnything = true;
        }
      }

      if (reviewV2) {
        setProvenance((prev) => ({
          ...prev,
          ...Object.fromEntries(suggested.map((f) => [f, { origin: "suggested" as const }])),
          ...provenanceFromImport(fromLink, importData?.fields as Record<string, { confidence?: "high" | "medium" | "low" }> | undefined, importData?.source_url),
        }));
      }

      if (foundAnything) {
        const stampCount =
          (importData?.credits?.length || 0) || discoveredCredits.length;
        if (stampCount > 0) {
          // Cinematic First-Stamp moment before showing the review form
          setShowFirstStamp(true);
          try {
            const { analytics } = await import("@/lib/analytics");
            analytics.onboardingStep(3, "first_stamp_revealed");
          } catch {}
        } else {
          if (!(await persistMilestone(3))) return;
          notifyMilestone(3);
          toast({ title: `Your ${BRAND.passport} is taking shape`, description: "Review your details below and make any changes." });
          setPhase("review");
          try {
            const { analytics } = await import("@/lib/analytics");
            analytics.onboardingStep(3, "review_phase_entered_via_ai");
          } catch {}
        }
      } else {
        if (!(await persistMilestone(3))) return;
        notifyMilestone(3);
        setEnteredEmpty(true);
        setPhase("review");
        try {
          const { analytics } = await import("@/lib/analytics");
          analytics.onboardingStep(3, "review_phase_entered_empty_no_results");
        } catch {}
      }
    } catch (e) {
      console.error("Discovery error:", e);
      const persisted = await persistMilestone(3);
      if (persisted) {
        notifyMilestone(3);
        setEnteredEmpty(true);
        setPhase("review");
      }
      try {
        const { analytics } = await import("@/lib/analytics");
        analytics.onboardingStep(3, "review_phase_entered_empty_error");
      } catch {}
    } finally {
      setSearching(false);
    }
  };

  const handleSkipToManual = async () => {
    if (!(await saveUsernameIfReady())) return;
    if (!(await persistMilestone(2))) return;
    notifyMilestone(2);
    if (!(await persistMilestone(3))) return;
    notifyMilestone(3);
    setPhase("review");
    import("@/lib/analytics").then(({ analytics }) =>
      analytics.onboardingStep(3, "review_phase_entered_via_skip")
    ).catch(() => {});
  };

  // ─── USERNAME / @HANDLE ───
  const normalizeHandle = normalizeUsername;
  const isHandleValid = (h: string) => validateUsername(h) === "ok";

  // Suggest a handle from the full name once, when name is set and user hasn't typed one
  useEffect(() => {
    if (usernameTouched || username || !fullName?.trim()) return;
    const suggestion = normalizeHandle(fullName.trim().replace(/\s+/g, "")).replace(/[^a-z0-9_]/g, "").slice(0, USERNAME_MAX);
    if (isHandleValid(suggestion)) setUsername(suggestion);
  }, [fullName, username, usernameTouched]);

  // Debounced availability check
  useEffect(() => {
    if (!username) { setUsernameStatus("idle"); return; }
    if (!isHandleValid(username)) { setUsernameStatus("invalid"); return; }
    if (username === savedUsernameRef.current) { setUsernameStatus("yours"); return; }
    if (!user) return;
    let cancelled = false;
    setUsernameStatus("checking");
    const t = setTimeout(async () => {
      try {
        const taken = await isOnboardingUsernameTaken(username, user.id);
        if (!cancelled) setUsernameStatus(taken ? "taken" : "available");
      } catch {
        if (!cancelled) setUsernameStatus("idle");
      }
    }, 400);
    return () => { cancelled = true; clearTimeout(t); };
  }, [username, user?.id]);

  const saveUsernameIfReady = async () => {
    if (!user) return false;
    if (!isHandleValid(username) || usernameStatus === "taken") {
      toast({ title: "Choose another @handle", description: usernameStatus === "taken" ? "That @handle is already taken." : "Use 3–30 letters, numbers or inner underscores; reserved handles are unavailable.", variant: "destructive" });
      document.getElementById("discover-handle")?.focus();
      return false;
    }
    if (username === savedUsernameRef.current) return true;
    try {
      savedUsernameRef.current = await claimOnboardingUsername(user.id, username);
      setUsernameStatus("yours");
      return true;
    } catch (error) {
      if (error instanceof UsernameTakenError) setUsernameStatus("taken");
      toast({ title: error instanceof UsernameTakenError ? "Choose another @handle" : "Handle not saved yet", description: error instanceof UsernameTakenError ? error.message : "Please retry. Your details are still here.", variant: "destructive" });
      document.getElementById("discover-handle")?.focus();
      return false;
    }
  };

  // ─── AVATAR ───
  const handleFileSelect = (file: File) => {
    setTempImageUrl(URL.createObjectURL(file));
    setShowCropDialog(true);
  };

  const uploadAvatar = async (croppedImage: Blob) => {
    if (!user) return;
    setUploadingAvatar(true);
    try {
      const fileName = `${user.id}-${Math.random()}.jpg`;
      const { error: uploadError } = await supabase.storage.from("avatars").upload(fileName, croppedImage);
      if (uploadError) throw uploadError;
      const { data: { publicUrl } } = supabase.storage.from("avatars").getPublicUrl(fileName);
      await supabase.from("profiles").update({ avatar_url: publicUrl }).eq("user_id", user.id);
      setAvatarUrl(publicUrl);
      setShowCropDialog(false);
      setTempImageUrl("");
      toast({ title: "Photo uploaded!" });
    } catch (error) {
      console.error("Avatar upload error:", error);
      toast({ title: "Upload failed", variant: "destructive" });
    } finally {
      setUploadingAvatar(false);
    }
  };

  // ─── SAVE PROFILE & COMPLETE ───
  const handleSaveProfile = async () => {
    if (!user) return;
    if (!fullName?.trim()) {
      toast({ title: "Name is required", variant: "destructive" });
      return;
    }
    if (!role?.trim()) {
      // Role is optional — default to "Creator" if not set
      setRole("Creator");
    }

    if (!termsAlreadyAccepted && !termsChecked) {
      toast({ title: "Please accept the Terms and Conditions to continue", variant: "destructive" });
      return;
    }

    setLoading(true);
    setSaveStatus("saving");
    try {
      // The acceptance is recorded first: without it nothing is launched.
      if (!termsAlreadyAccepted) {
        const termsError = await recordTermsAcceptance();
        if (termsError) {
          toast({ title: "Couldn't record your acceptance", description: "Nothing was saved. Try again.", variant: "destructive" });
          setSaveStatus("error");
          setLoading(false);
          return;
        }
      }

      // Step 4: user submitted profile save
      try {
        const { analytics } = await import("@/lib/analytics");
        analytics.onboardingStep(4, "save_profile_submitted");
      } catch {}

      // Save profile
      const effectiveRole = role.trim() || "Creator";
      const skillObjects = skills.map(skill => ({ skill, level: 3, category: "General" }));
      const weekStart = (() => {
        const d = new Date();
        const day = d.getDay() || 7;
        d.setDate(d.getDate() - day + 1);
        return d.toISOString().slice(0, 10);
      })();
      await saveOnboardingProfile(user.id, {
        full_name: fullName.trim(),
        role: effectiveRole,
        location: location || null,
        bio: bio || null,
        professional_skills: skillObjects.length > 0 ? skillObjects as any : null,
        onboarding_completed: true,
        onboarding_step: 6,
        ...(primaryIntents.length > 0 ? {
          primary_intents: primaryIntents,
          primary_intent: primaryIntents[0], // legacy mirror for back-compat
          intent_set_at: new Date().toISOString(),
          intent_week_start: weekStart,
        } : {}),
      });
      persistedStepRef.current = 6;

      toast({
        title: "Your Creative Passport is live.",
        description: "Let’s make it recognisable.",
        action: (
          <ToastAction altText="View my Passport" onClick={() => navigate("/profile")}>
            View Passport
          </ToastAction>
        ),
      });

      // Profile is durably saved now — the draft's job is done.
      try { sessionStorage.removeItem(`onboarding_draft:${user.id}`); } catch (e) { console.error("Clear onboarding draft:", e); }
      finishedRef.current = true;
      if (serverDraftV2) void deleteServerDraft(user.id);

      // Passport opens as soon as the owner row is confirmed. All remaining
      // work is optional and must never hold the welcome screen open. The
      // state asks the Passport for its one-time congratulations.
      // Where the person was going when they had to sign up (a Co-Sign request, an invitation, an opportunity) comes before the
      // Passport; with nowhere to continue to, the Passport opens with its welcome, as before.
      const resumeTo = takePostSignupDestination(user, () => {
        void Promise.resolve(supabase.auth.updateUser({ data: { [POST_SIGNUP_META_KEY]: null } })).catch(() => undefined);
      });
      if (resumeTo) navigate(resumeTo, { replace: true });
      else navigate(ONBOARDING_PASSPORT_PATH, { replace: true, state: { passportWelcome: true } });

      void (async () => {

      // Insert selected discovered credits
      const creditsToInsert = discoveredCredits
        .filter((_, i) => selectedCredits.has(i))
        .map(c => ({
          user_id: user.id,
          project_name: c.project_name,
          role: c.role,
          project_type: c.project_type || null,
          year: c.year || null,
          source: c.source || "onboarding",
          verification_status: "pending",
        }));

      if (creditsToInsert.length > 0) {
        const saveCredits = async (retry = false) => {
          const saved = await saveOnboardingCredits(user.id, creditsToInsert, retry);
          if (!saved) {
            toast({
              title: "Your selected credits were not saved.",
              description: "Your Passport is live. Try again to add them.",
              variant: "destructive",
              action: <ToastAction altText="Try saving the credits again" onClick={() => void saveCredits(true)}>Try again</ToastAction>,
            });
          } else if (retry) {
            toast({ title: `${creditsToInsert.length} credit${creditsToInsert.length === 1 ? "" : "s"} added to your Passport` });
          }
        };
        await saveCredits();
      }

      // Auto-join circles based on role
      try { await supabase.rpc("auto_join_circles_for_role", { p_user_id: user.id, p_role: effectiveRole }); }
      catch (e) { console.error("[Onboarding] Auto-join circles:", e); }

      // Process pending connections
      const pendingConnect = localStorage.getItem("pendingConnect");
      if (pendingConnect) {
        await processPendingConnection(pendingConnect);
        localStorage.removeItem("pendingConnect");
      } else {
        try { const { checkAndCreateWelcomeMatch } = await import("@/lib/welcomeMatch"); await checkAndCreateWelcomeMatch(user.id); }
        catch (e) { console.error("[Onboarding] Welcome match:", e); }
      }

      // After-Claim Engagement Loop — seed personalized in-app nudges (non-blocking)
      try {
        const { seedAfterClaimNudges } = await import("@/lib/afterClaimNudges");
        await seedAfterClaimNudges(user.id, { role, location, intents: primaryIntents });
      } catch (e) { console.error("[Onboarding] after-claim nudges:", e); }

      // Seed first-run experience: demo Desk project, 3 suggested matches, 1 scouted gig (non-blocking)
      try {
        await supabase.rpc("seed_new_user_experience", { p_user_id: user.id });
      } catch (e) { console.error("[Onboarding] seed new user experience:", e); }

      // Process pending event join
      const pendingEventJoin = sessionStorage.getItem("pending_event_join");
      if (pendingEventJoin && user) {
        try {
          // Only a free event is joined here. A ticketed one (or one we cannot read) is left
          // for the redirect that follows onboarding, which lands on /event/:id where the
          // ticket is bought; inserting the row directly would skip the payment.
          const { data: pendingEvent } = await supabase.from("creative_jams").select("is_ticketed, external_ticket_url").eq("id", pendingEventJoin).maybeSingle();
          if (canJoinDirectly(pendingEvent)) {
            const { data: result, error: rsvpError } = await supabase.rpc("rsvp_to_event", { p_event_id: pendingEventJoin });
            if (rsvpError) throw rsvpError;
            if (result === "full_no_waitlist") throw new Error("The event is full and is not accepting a waitlist.");
            if (result === "joined") {
              const { data: inserted, error: participantError } = await supabase
                .from("jam_participants")
                .select("id")
                .eq("jam_id", pendingEventJoin)
                .eq("user_id", user.id)
                .maybeSingle();
              if (participantError) throw participantError;
              if (!inserted) throw new Error("The event did not confirm your RSVP.");
              const { data: ev } = await supabase.from("creative_jams").select("title, start_time, end_time, venue_name, venue_address").eq("id", pendingEventJoin).single();
              if (ev) {
                const { sendEventConfirmationEmail } = await import("@/utils/eventConfirmationEmail");
                sendEventConfirmationEmail({ eventId: pendingEventJoin, eventTitle: ev.title, startTime: ev.start_time, endTime: ev.end_time, venueName: ev.venue_name, venueAddress: ev.venue_address, isTicketed: false, participantId: inserted.id });
              }
            }
          }
        } catch (e) { console.error("[Onboarding] Event join:", e); }
      }

      // Partner & manager referrals
      const partnerCode = sessionStorage.getItem("partner_code");
      if (partnerCode) {
        try { await supabase.rpc("use_partner_code" as any, { p_code: partnerCode, p_user_id: user.id }); sessionStorage.removeItem("partner_code"); }
        catch (e) { console.error("[Onboarding] Partner code:", e); }
      }
      const managerCode = sessionStorage.getItem("manager_referral_code");
      if (managerCode) {
        try {
          const { data: managerRows } = await supabase.rpc("get_talent_manager_by_referral_code" as any, { p_referral_code: managerCode });
          const managerData = Array.isArray(managerRows) ? managerRows[0] : managerRows;
          if (managerData) {
            await supabase.from("talent_referrals").insert({ manager_id: managerData.id, talent_user_id: user.id });
            await supabase.rpc("increment_manager_referrals" as any, { manager_id_input: managerData.id });
          }
          sessionStorage.removeItem("manager_referral_code");
        } catch (e) { console.error("[Onboarding] Manager referral:", e); }
      }

      // Background: credentials score, enrichment, invite codes. No verification request: a member asks for one, an admin decides.
      try { await supabase.functions.invoke("verify-credentials", { body: { userId: user.id } }); }
      catch (e) { console.error("Credential verification:", e); }
      try {
        supabase.functions.invoke("enrich-creator-profile", { body: { user_id: user.id, scrape_website: true } })
          .then(({ error }) => { if (error) console.error("[Onboarding] Enrichment:", error); });
      } catch (e) { console.error("[Onboarding] Enrichment invoke:", e); }
      try { await supabase.rpc("generate_invite_codes", { user_id_param: user.id, num_codes: 5 }); }
      catch (e) { console.error("Invite codes:", e); }

      const { analytics } = await import("@/lib/analytics");
      analytics.onboardingComplete();
      })().catch(error => console.warn("[Onboarding] Optional follow-up:", error));
    } catch (error) {
      console.error("Onboarding error:", error);
      setSaveStatus("error");
      toast({ title: "Profile not saved yet.", description: "Try again.", variant: "destructive" });
    } finally {
      setLoading(false);
      setSaveStatus((current) => current === "error" ? "error" : "idle");
    }
  };

  const processPendingConnection = async (targetUserId: string) => {
    if (!user) return;
    try {
      const [{ data: targetProfile }, { data: currentProfile }] = await Promise.all([
        supabase.from("profiles").select("full_name, avatar_url, role").eq("user_id", targetUserId).single(),
        supabase.from("profiles").select("full_name, avatar_url, role").eq("user_id", user.id).single(),
      ]);
      const { error: connectionError } = await supabase.rpc("create_bidirectional_connection", { user1_uuid: user.id, user2_uuid: targetUserId, connection_status: "accepted" });
      if (connectionError) throw connectionError;
      // The raw matches insert here would now be rejected -- the table
      // policy only allows swipe-verified matches, see
      // 20260912120000_gate_matches_direct_insert.sql.
      await createDirectMatch(targetUserId);
      const notifications = [
        { user_id: user.id, type: "connection", title: `Connected with ${targetProfile?.full_name || "a creator"}!`, message: "You're now connected via QR code.", link: `/profile/${targetUserId}?from=match`, action_url: `/messages?user=${targetUserId}`, action_text: "Send Message", image_url: targetProfile?.avatar_url },
        { user_id: targetUserId, type: "connection", title: `${currentProfile?.full_name || "Someone"} joined and connected!`, message: "New connection via your QR code.", link: `/profile/${user.id}?from=match`, action_url: `/messages?user=${user.id}`, action_text: "Send Message", image_url: currentProfile?.avatar_url },
      ];
      await supabase.from("notifications").insert(notifications);
    } catch (error) { console.error("Auto-connect error:", error); }
  };

  const handleResendVerification = async () => {
    if (!emailToVerify) return;
    setResendingEmail(true);
    try {
      const { error } = await supabase.auth.resend({
        type: "signup",
        email: emailToVerify,
        options: { emailRedirectTo: getPostSignupUrl() },
      });
      if (error) throw error;
      toast({ title: "Email sent!", description: "Check your inbox for the verification link." });
    } catch (error: any) {
      toast({ title: "Failed to resend", description: error.message, variant: "destructive" });
    } finally { setResendingEmail(false); }
  };

  // Email verification polling
  useEffect(() => {
    if (phase === "verify") {
      const checkVerification = async () => {
        const { data: { user: currentUser } } = await supabase.auth.getUser();
        if (currentUser?.email_confirmed_at || currentUser?.confirmed_at) {
          toast({ title: "Email verified!", description: "Welcome to Kretopia!" });
          navigate(ONBOARDING_PASSPORT_PATH, { replace: true });
        }
      };
      checkVerification();
      const interval = setInterval(checkVerification, 3000);
      return () => clearInterval(interval);
    }
  }, [phase, navigate]);

  // Auto-focus the role selector when entering Review via the empty/timeout fallback
  useEffect(() => {
    if (phase === "review" && enteredEmpty) {
      const t = setTimeout(() => {
        const el = document.getElementById("review-role-trigger") as HTMLElement | null;
        el?.focus();
      }, 80);
      return () => clearTimeout(t);
    }
  }, [phase, enteredEmpty]);

  const toggleCredit = (index: number) => {
    setSelectedCredits(prev => {
      const next = new Set(prev);
      if (next.has(index)) next.delete(index);
      else next.add(index);
      return next;
    });
  };

  const removeSkill = (skill: string) => setSkills(prev => prev.filter(s => s !== skill));

  const isRoleInOptions = ROLE_OPTIONS.some(opt => opt.value === role);

  return (
    <>
      <SEO title="Welcome to Kretopia — Set Up Your Profile" description="Set up your creator profile on Kretopia in seconds with Smart discovery." />
      <div className="min-h-screen bg-background text-foreground">
        <FeaturePageHeader
          eyebrow="Welcome to Kretopia"
          title="Your Creative"
          accentTitle="Passport"
          subtitle="Your identity. Your work. Your next connection."
          compact
        />
        <StudioFeatureShell as="main" className="max-w-3xl" wrapped={{ name: "Passport", hideTitle: true }}>
        <div className="relative min-w-0">

          {/* Unified funnel header */}
          {phase !== "verify" && (() => {
            const stepperPhase: StepKey = phase === "discover" ? "discover" : "review";
            return (
              <div className="px-6 pt-6 pb-3 border-b border-border/40 bg-gradient-to-b from-primary/[0.03] to-transparent">
                <div className="flex-1 min-w-0">
                  <FunnelStepper current={stepperPhase} />
                </div>
              </div>
            );
          })()}

          {/* ═══════════════════════════════════════════ */}
          {/* PHASE 1: DISCOVER                          */}
          {/* ═══════════════════════════════════════════ */}
          {phase === "discover" && (
            <div className="p-6 sm:p-8 space-y-6 animate-fade-in">
              {/* Header */}
              <div className="text-center space-y-2">
                <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-primary">
                  Step 1 · Own your record
                </p>
                <h2 className="font-serif text-3xl leading-tight">
                  Let's find the work you've already done.
                </h2>
                <p className="text-muted-foreground text-sm max-w-sm mx-auto">
                  Drop your name (and a portfolio link if you have one) — Kreto will search the web for work you may have done. Anything you pick is added to your {BRAND.passport} as pending {BRAND.stamps.toLowerCase()}, not verified until it is confirmed. Then we'll get you matched and earning.
                </p>
              </div>

              {/* A real welcome, not just instructional copy -- the request
                  behind this card was "purify the UX: less pink, more warmth
                  from the team," so it says so plainly instead of only
                  explaining what to type. */}
              <div className="flex items-start gap-3 rounded-xl border border-border/60 bg-muted/30 p-3.5">
                <KretoMark size="sm" variant="bare" className="shrink-0 mt-0.5" />
                <p className="text-xs text-muted-foreground leading-relaxed">
                  <span className="text-foreground font-semibold">Welcome to Kretopia.</span>{" "}
                  We built this so your work finally gets the credit it deserves — take your time, Kreto's got the search covered.
                  <span className="block text-[11px] text-muted-foreground/70 mt-1">— The Kretopia Team</span>
                </p>
              </div>

              {/* Name input */}
              <div className="space-y-1.5">
                <Label htmlFor="discover-name" className="text-sm font-medium">Your full name</Label>
                <Input
                  id="discover-name"
                  value={fullName}
                  onChange={e => setFullName(e.target.value)}
                  placeholder="e.g. Machel Montano"
                  className="h-12 text-base"
                  onKeyDown={e => { if (e.key === "Enter" && fullName.trim().length >= 3) handleDiscoverProfile(); }}
                />
              </div>

              {/* Username / @handle — claim your Passport URL */}
              <div className="space-y-1.5">
                <Label htmlFor="discover-handle" className="text-sm font-medium flex items-center gap-2">
                  <IdCard className="h-3.5 w-3.5 text-muted-foreground" />
                  Claim your @handle
                </Label>
                <div className="relative">
                  <span className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground text-base font-mono pointer-events-none">@</span>
                  <Input
                    id="discover-handle"
                    value={username}
                    onChange={e => { setUsername(normalizeHandle(e.target.value)); setUsernameTouched(true); setUsernameStatus("idle"); }}
                    placeholder="your-handle"
                    className="h-12 text-base pl-7 font-mono"
                    autoCapitalize="off"
                    autoCorrect="off"
                    spellCheck={false}
                    maxLength={USERNAME_MAX}
                    aria-invalid={usernameStatus === "taken" || usernameStatus === "invalid"}
                    aria-describedby="handle-feedback"
                  />
                  {username && (
                    <span className="absolute right-3 top-1/2 -translate-y-1/2 text-[11px] font-semibold">
                      {usernameStatus === "checking" && <span className="text-muted-foreground">checking…</span>}
                      {usernameStatus === "available" && <span className="text-[hsl(var(--signal-teal))]">✓ available</span>}
                      {usernameStatus === "yours" && <span className="text-[hsl(var(--signal-teal))]">✓ yours</span>}
                      {usernameStatus === "taken" && <span className="text-destructive">taken</span>}
                    </span>
                  )}
                </div>
                <p id="handle-feedback" role="status" className="text-xs text-destructive">
                  {usernameStatus === "taken" ? "That @handle is already taken. Choose another to continue." : usernameStatus === "invalid" ? "3–30 letters, numbers or inner underscores. Reserved handles are unavailable." : ""}
                </p>
                <p className="text-[11px] text-muted-foreground leading-snug">
                  Your permanent Passport URL: <span className="font-mono text-foreground">kretopia.com/{username || "your-handle"}</span>
                </p>
              </div>


              {/* Professional URL (optional) */}
              <div className="space-y-2">
                <Label className="text-sm font-medium flex items-center gap-2">
                  <Link2 className="h-3.5 w-3.5 text-muted-foreground" />
                  Professional URL <span className="text-muted-foreground font-normal">(optional — better results)</span>
                </Label>
                <Input
                  value={profileUrl}
                  onChange={e => setProfileUrl(e.target.value)}
                  placeholder="LinkedIn, IMDb, Spotify, Behance, portfolio..."
                  className="h-11"
                />
                <div className="flex flex-wrap gap-1.5">
                  {PROFESSIONAL_URLS.slice(0, 5).map(p => (
                    <button
                      key={p.label}
                      type="button"
                      onClick={() => setProfileUrl(prev => prev || `https://${p.placeholder}`)}
                      className="btn-glass btn-glass-outline text-[10px] px-2 py-1 rounded-md"
                    >
                      {p.icon} {p.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Search button */}
              <Button
                onClick={handleDiscoverProfile}
                disabled={!fullName?.trim() || fullName.trim().length < 3 || searching}
                className="w-full h-12 text-base gap-2"
                size="lg"
              >
                {searching ? (
                  <>
                    <KretopiaSpinner className="h-5 w-5" />
                    <span>Searching the web for your profile...</span>
                  </>
                ) : (
                  <>
                    <Search className="h-5 w-5" />
                    Find My Profile
                  </>
                )}
              </Button>

              {/* Wave 2: Empty-search fallback — turn failure into guided success */}
              {notFound && (
                <div className="rounded-xl border border-primary/20 bg-gradient-to-br from-primary/5 via-card to-accent/5 p-4 space-y-4 animate-fade-in">
                  <div className="flex items-start gap-3">
                    <div className="h-9 w-9 rounded-lg bg-primary/15 flex items-center justify-center shrink-0">
                      <Sparkles className="h-4 w-4 text-primary" />
                    </div>
                    <div className="space-y-0.5">
                      <p className="text-sm font-bold">We couldn't find your work yet — let's build it together.</p>
                      <p className="text-xs text-muted-foreground">
                        Pick the fastest path to your first credit:
                      </p>
                    </div>
                  </div>

                  {/* Import options */}
                  <div className="grid grid-cols-3 gap-2">
                    {[
                      { label: "YouTube", icon: "📺", url: "https://youtube.com/@" },
                      { label: "Instagram", icon: "📸", url: "https://instagram.com/" },
                      { label: "Portfolio", icon: "🌐", url: "https://" },
                    ].map(opt => (
                      <button
                        key={opt.label}
                        type="button"
                        onClick={() => {
                          setNotFound(false);
                          setProfileUrl(opt.url);
                          setTimeout(() => {
                            const input = document.querySelector<HTMLInputElement>('input[placeholder*="LinkedIn"]');
                            input?.focus();
                            input?.setSelectionRange(opt.url.length, opt.url.length);
                          }, 30);
                        }}
                        className="btn-glass btn-glass-outline flex flex-col items-center gap-1 p-2.5 rounded-lg"
                      >
                        <span className="text-lg leading-none">{opt.icon}</span>
                        <span className="text-[11px] font-semibold">{opt.label}</span>
                      </button>
                    ))}
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <Button
                      variant="default"
                      size="sm"
                      className="gap-1.5 h-9"
                      onClick={() => {
                        setNotFound(false);
                        handleSkipToManual();
                      }}
                    >
                      <Edit3 className="h-3.5 w-3.5" /> Add first project
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      className="gap-1.5 h-9 text-muted-foreground"
                      onClick={handleSkipToManual}
                    >
                      Skip for now →
                    </Button>
                  </div>
                </div>
              )}

              {/* Manual setup — prominent alternative */}
              {!searching && (
                <div className="relative">
                  <div className="absolute inset-0 flex items-center"><span className="w-full border-t" /></div>
                  <div className="relative flex justify-center text-xs uppercase"><span className="bg-background px-2 text-muted-foreground">or</span></div>
                </div>
              )}
              {!searching && (
                <Button variant="outline" onClick={handleSkipToManual} className="w-full h-11 gap-2">
                  <Edit3 className="h-4 w-4" />
                  Set up manually — it's quick
                </Button>
              )}
            </div>
          )}

          {/* ═══════════════════════════════════════════ */}
          {/* PHASE 2: REVIEW & CONFIRM                  */}
          {/* ═══════════════════════════════════════════ */}
          {phase === "review" && (
            <div className="animate-fade-in">
              {/* Header bar */}
              <div className="bg-gradient-to-r from-primary/10 via-primary/5 to-transparent px-6 py-4 border-b border-primary/10">
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="h-5 w-5 text-primary" />
                  <div>
                    <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-primary mb-0.5">Step 2 · Confirm your {BRAND.stamps}</p>
                    <h2 className="font-serif text-2xl leading-tight">Make your {BRAND.passport} yours</h2>
                    <p className="text-xs text-muted-foreground">Confirm what's yours, fill in the gaps — then launch your {BRAND.passport}.</p>
                  </div>
                </div>
              </div>

              <div className="p-6 sm:p-8 space-y-5">
                {reviewV2 && (Object.keys(provenance).length > 0 || discoveredCredits.length > 0) && <ProvenanceLegend />}

                {importNotice && (
                  <div role="status" className="rounded-xl border border-border bg-muted/40 p-4 text-sm" data-testid="import-notice">
                    <p className="font-semibold text-foreground">About your link</p>
                    <p className="mt-1 text-xs text-muted-foreground">{importNotice}</p>
                  </div>
                )}

                {/* Warm empty-state — shown when discovery returned nothing or timed out */}
                {enteredEmpty && (
                  <div className="rounded-xl border border-primary/20 bg-gradient-to-br from-primary/5 via-card to-accent/5 p-4 animate-fade-in">
                    <div className="flex items-start gap-3">
                      <div className="h-9 w-9 rounded-lg bg-primary/15 flex items-center justify-center shrink-0">
                        <Sparkles className="h-4 w-4 text-primary" />
                      </div>
                      <div className="space-y-1">
                        <p className="text-sm font-bold">We couldn't find your work online yet — that's okay.</p>
                        <p className="text-xs text-muted-foreground">Let's build your profile together. Start with your role and a short bio below.</p>
                        <p className="text-[11px] text-muted-foreground/80 pt-1">You can always import credits later from your Kretopia Credits page.</p>
                      </div>
                    </div>
                  </div>
                )}
                {/* Photo + Name row */}
                <div className="flex items-start gap-4">
                  <div className="relative shrink-0">
                    <Avatar className={`h-20 w-20 ring-2 transition-all ${avatarUrl ? "ring-primary shadow-lg shadow-primary/20" : "ring-primary/60 ring-offset-2 ring-offset-background animate-pulse"}`}>
                      <AvatarImage src={avatarUrl} className="object-cover" />
                      <AvatarFallback className="bg-primary/5"><Camera className="h-7 w-7 text-muted-foreground" /></AvatarFallback>
                    </Avatar>
                    <input type="file" id="avatar-upload" accept="image/*" className="hidden" onChange={e => { const file = e.target.files?.[0]; if (file) handleFileSelect(file); }} />
                    <button
                      onClick={() => document.getElementById("avatar-upload")?.click()}
                      className="absolute -bottom-1 -right-1 h-7 w-7 rounded-full bg-primary text-primary-foreground flex items-center justify-center shadow-md hover:opacity-90 transition-opacity"
                      aria-label={avatarUrl ? "Change photo" : "Add a profile photo"}
                    >
                      {uploadingAvatar ? <KretopiaSpinner className="h-3.5 w-3.5" /> : <Camera className="h-3.5 w-3.5" />}
                    </button>
                  </div>
                  <div className="flex-1 space-y-2">
                    <div>
                      <Label htmlFor="review-name" className="text-xs text-muted-foreground">Name</Label>
                      <Input id="review-name" value={fullName} onChange={e => { setFullName(e.target.value); ownField("full_name"); }} placeholder="Your full name" className="h-10" />
                      {noteFor("full_name", "Name")}
                    </div>
                    {!avatarUrl && (
                      <button
                        type="button"
                        onClick={() => document.getElementById("avatar-upload")?.click()}
                        className="text-xs text-foreground hover:text-primary font-medium inline-flex items-center gap-1.5 transition-colors text-left"
                      >
                        <Sparkles className="h-3 w-3 shrink-0" />
                        <span>Add a photo — profiles with photos get 3× more matches</span>
                      </button>
                    )}
                  </div>
                </div>

                {/* Role */}
                <div>
                  <Label className="text-xs text-muted-foreground">Role</Label>
                  {showCustomRole || (!isRoleInOptions && role) ? (
                    <div className="space-y-1.5">
                      <Input id="review-role-trigger" value={role} onChange={e => { setRole(e.target.value); ownField("role"); }} placeholder="e.g. Music Producer" className="h-10" />
                      <button type="button" className="text-xs text-foreground hover:text-primary hover:underline transition-colors" onClick={() => { setShowCustomRole(false); setRole(""); }}>
                        Choose from list
                      </button>
                    </div>
                  ) : (
                    <Select value={role || undefined} onValueChange={v => { ownField("role"); if (v === "Other") { setShowCustomRole(true); setRole(""); } else setRole(v); }}>
                      <SelectTrigger id="review-role-trigger" className="h-10"><SelectValue placeholder="Select your role" /></SelectTrigger>
                      <SelectContent>{ROLE_OPTIONS.map(opt => <SelectItem key={opt.value} value={opt.value}>{opt.label}</SelectItem>)}</SelectContent>
                    </Select>
                  )}
                  {noteFor("role", "Role")}
                </div>

                {/* Location */}
                <div className="space-y-2">
                  <Label className="text-xs text-muted-foreground">Location</Label>
                  <Select value={selectedCountry || undefined} onValueChange={v => {
                    ownField("location");
                    setSelectedCountry(v);
                    const country = LOCATION_HIERARCHY.find(c => c.value === v);
                    if (country && country.cities.length <= 1) setLocation(country.cities[0]?.value || v);
                    else setLocation("");
                  }}>
                    <SelectTrigger className="h-10"><SelectValue placeholder="Country / Region" /></SelectTrigger>
                    <SelectContent className="max-h-[280px]">
                      {LOCATION_HIERARCHY.map(c => <SelectItem key={c.value} value={c.value}>{c.flag} {c.label}</SelectItem>)}
                      <SelectItem value="Remote">🌐 Remote / Worldwide</SelectItem>
                    </SelectContent>
                  </Select>
                  {selectedCountry && (() => {
                    const country = LOCATION_HIERARCHY.find(c => c.value === selectedCountry);
                    if (!country || country.cities.length <= 1) return null;
                    return (
                      <Select value={location || undefined} onValueChange={v => { ownField("location"); setLocation(v); }}>
                        <SelectTrigger className="h-10"><SelectValue placeholder="City (optional)" /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value={country.value}>{country.label} (General)</SelectItem>
                          {country.cities.map(city => <SelectItem key={city.value} value={city.value}>{city.label}</SelectItem>)}
                        </SelectContent>
                      </Select>
                    );
                  })()}
                  {noteFor("location", "Location", { valuePreview: location })}
                </div>

                {/* Bio */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <Label className="text-xs text-muted-foreground">Bio</Label>
                    <button
                      type="button"
                      disabled={!fullName || !role || generatingBio}
                      onClick={async () => {
                        setGeneratingBio(true);
                        try {
                          const { data, error } = await supabase.functions.invoke("generate-bio", {
                            body: { fullName, role, location, skills },
                          });
                          if (error) throw error;
                          if (data?.bio) {
                            setBio(data.bio);
                            if (reviewV2) setProvenance((p) => ({ ...p, bio: { origin: "suggested" } }));
                            toast({ title: "Bio drafted", description: "Tweak anything you like." });
                          } else {
                            throw new Error("No bio returned");
                          }
                        } catch (err) {
                          toast({ title: "Couldn't draft bio", description: "Add one manually below.", variant: "destructive" });
                        } finally {
                          setGeneratingBio(false);
                        }
                      }}
                      className="text-xs font-medium inline-flex items-center gap-1 text-foreground hover:text-primary disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                    >
                      {generatingBio ? <KretopiaSpinner className="h-3 w-3" /> : <Sparkles className="h-3 w-3" />}
                      {bio ? "Rewrite for me" : "Suggest a bio"}
                    </button>
                  </div>
                  <Textarea value={bio} onChange={e => { setBio(e.target.value); ownField("bio"); }} placeholder="A brief professional summary — or tap above to draft one." className="min-h-[60px] resize-none text-sm" />
                  {noteFor("bio", "Bio")}
                </div>

                {/* Skills */}
                {skills.length > 0 && (
                  <div className="space-y-1.5">
                    <Label className="text-xs text-muted-foreground">Skills</Label>
                    <div className="flex flex-wrap gap-1.5">
                      {skills.map(skill => (
                        <span key={skill} className="inline-flex items-center gap-1 text-xs px-2.5 py-1 rounded-full bg-primary/10 text-primary font-medium">
                          {skill}
                          <button onClick={() => removeSkill(skill)} className="hover:text-primary/70"><X className="h-3 w-3" /></button>
                        </span>
                      ))}
                    </div>
                    {noteFor("skills", "Skills", { removable: false })}
                  </div>
                )}

                {/* Discovered Credits */}
                {reviewV2 && <DiscoveredCreditsList credits={discoveredCredits} selected={selectedCredits} onToggle={toggleCredit} />}
                {!reviewV2 && discoveredCredits.length > 0 && (
                  <div className="space-y-2">
                    <Label className="text-xs text-muted-foreground">Kreto found these {BRAND.stamps.toLowerCase()} — tap to claim yours ({selectedCredits.size} selected)</Label>
                    <div className="space-y-1.5 max-h-40 overflow-y-auto">
                      {discoveredCredits.map((credit, i) => (
                        <button
                          key={i}
                          type="button"
                          onClick={() => toggleCredit(i)}
                          className={`w-full text-left p-2.5 rounded-lg border transition-all ${
                            selectedCredits.has(i) ? "border-primary/30 bg-primary/5" : "border-border bg-card opacity-60"
                          }`}
                        >
                          <div className="flex items-center gap-2">
                            <div className={`h-4 w-4 rounded border-2 flex items-center justify-center shrink-0 ${
                              selectedCredits.has(i) ? "border-primary bg-primary" : "border-muted-foreground"
                            }`}>
                              {selectedCredits.has(i) && <CheckCircle2 className="h-3 w-3 text-primary-foreground" />}
                            </div>
                            <div className="flex-1 min-w-0">
                              <p className="text-sm font-medium truncate">{credit.project_name}</p>
                              <p className="text-xs text-muted-foreground">{credit.role} {credit.year ? `• ${credit.year}` : ""}</p>
                            </div>
                          </div>
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* Primary intent — what brings them here */}
                {intentV2 ? (
                  <OptionalIntentStep
                    value={primaryIntents}
                    skipped={intentSkipped}
                    onChange={(v) => { setPrimaryIntents(v); setIntentSkipped(false); }}
                    onSkip={() => { setPrimaryIntents([]); setIntentSkipped(true); }}
                    onReopen={() => setIntentSkipped(false)}
                  />
                ) : (
                <div className="space-y-2 pt-1">
                  <Label className="text-xs text-muted-foreground">What are you here to do?</Label>
                  <IntentPicker
                    value={primaryIntents}
                    onChange={(v) => setPrimaryIntents(v)}
                    compact
                  />
                  <p className="text-[11px] text-muted-foreground">
                    We'll tune your home, matches, and nudges around this. You can switch any time.
                  </p>
                </div>
                )}

                {/* Terms and Conditions: required once per version, links open in a new tab so the draft is kept. */}
                {!termsAlreadyAccepted && (
                  <div className="flex items-start gap-3 rounded-xl border border-border bg-muted/30 p-3">
                    <Checkbox id="accept-terms" checked={termsChecked} onCheckedChange={(v) => setTermsChecked(v === true)} className="mt-0.5" />
                    <Label htmlFor="accept-terms" className="text-xs font-normal leading-relaxed text-muted-foreground">
                      I agree to Kretopia's{" "}
                      <a href="/terms" target="_blank" rel="noopener noreferrer" className="font-medium text-foreground underline underline-offset-2">Terms and Conditions</a>
                      {" "}and have read the{" "}
                      <a href="/privacy" target="_blank" rel="noopener noreferrer" className="font-medium text-foreground underline underline-offset-2">Privacy Policy</a>.
                    </Label>
                  </div>
                )}

                {/* Launch profile (Step 3) */}
                <Button onClick={handleSaveProfile} disabled={loading || (!termsAlreadyAccepted && !termsChecked)} className="w-full h-12 text-base gap-2" size="lg">
                  {loading ? (
                    <><KretopiaSpinner className="h-5 w-5" /> Launching your {BRAND.passport}...</>
                  ) : (
                    <>Launch my {BRAND.passport} <ArrowRight className="h-4 w-4" /></>
                  )}
                </Button>
                <p className="min-h-5 text-center text-xs text-muted-foreground" role="status" aria-live="polite">
                  {saveStatus === "saving" && "Saving your profile…"}
                  {saveStatus === "error" && "Profile not saved yet. Try again."}
                </p>

                {/* Back */}
                <button onClick={() => setPhase("discover")} className="block w-full text-center text-xs text-muted-foreground hover:text-primary transition-colors py-1">
                  ← Back to search
                </button>
              </div>
            </div>
          )}

          {/* ═══════════════════════════════════════════ */}
          {/* PHASE 3: EMAIL VERIFICATION                */}
          {/* ═══════════════════════════════════════════ */}
          {phase === "verify" && (
            <div className="p-6 sm:p-8 space-y-6 text-center py-10 animate-fade-in">
              <div className="inline-flex items-center justify-center w-20 h-20 rounded-2xl bg-gradient-to-br from-primary/20 to-primary/5">
                <Mail className="h-10 w-10 text-primary" />
              </div>
              <div>
                <h2 className="text-2xl font-bold mb-2">Verify your email</h2>
                <p className="text-muted-foreground">We've sent a verification link to</p>
                <p className="font-semibold text-lg mt-1 text-primary">{emailToVerify}</p>
              </div>
              <div className="bg-muted/50 rounded-xl p-4 text-sm text-muted-foreground">
                <p>Click the link in your email to verify and start exploring.</p>
                <p className="mt-2 text-xs">Don't see it? Check your spam folder.</p>
              </div>
              <div className="flex flex-col gap-2">
                <Button variant="outline" onClick={handleResendVerification} disabled={resendingEmail} className="gap-2">
                  {resendingEmail ? <KretopiaSpinner className="h-4 w-4" /> : <Mail className="h-4 w-4" />}
                  Resend Email
                </Button>
                <Button 
                  variant="ghost" 
                  onClick={() => navigate(ONBOARDING_PASSPORT_PATH, { replace: true })}
                  className="text-muted-foreground"
                >
                  Skip for now — I'll verify later
                </Button>
              </div>
              <p className="text-xs text-muted-foreground">Already verified? This page will refresh automatically.</p>
            </div>
          )}

          <ImageCropDialog imageUrl={tempImageUrl} open={showCropDialog} onClose={() => { setShowCropDialog(false); setTempImageUrl(""); }} onCropComplete={uploadAvatar} loading={uploadingAvatar} />
        </div>
        </StudioFeatureShell>

        {/* First-Stamp reveal — between Discover and Review when Kreto finds work */}
        <FirstStampReveal
          open={showFirstStamp}
          credit={discoveredCredits[0] || null}
          total={discoveredCredits.length}
          onContinue={() => {
            setShowFirstStamp(false);
            setPhase("review");
            import("@/lib/analytics").then(({ analytics }) =>
              analytics.onboardingStep(3, "review_phase_entered_via_ai")
            ).catch(() => {});
          }}
        />
      </div>
    </>
  );
}
