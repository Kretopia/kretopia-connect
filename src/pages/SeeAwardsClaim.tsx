import { useCallback, useEffect, useRef, useState } from "react";
import { Link, Navigate, useNavigate, useSearchParams } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { KretopiaSpinner } from "@/components/brand/KretopiaLoader";
import { SEO } from "@/components/SEO";
import { useAuth } from "@/hooks/useAuth";
import { supabase } from "@/integrations/supabase/client";
import { isFeatureEnabled } from "@/lib/featureFlags";
import { getTierDisplayName, type SubscriptionTier } from "@/lib/subscriptionConfig";
import { seeAwardCreditHref, cleanAwardCategory } from "@/lib/seeAwardCredit";
import { claimOutcome, formatActivationCode, isPlausibleActivationCode, normalizeActivationCode, type ClaimOutcome } from "@/lib/activationCode";

const STASH = "see_awards_claim_code";
const CLAIM_PATH = "/see-awards/claim";
const authHref = (tab: "signup" | "signin") => `/auth?tab=${tab}&redirect=${encodeURIComponent(CLAIM_PATH)}`;
const track = (outcome: string) => { import("@/lib/analytics").then(({ analytics }) => analytics.featureUsed("see_awards_claim", { outcome })).catch(() => {}); };
const stash = {
  get: () => { try { return sessionStorage.getItem(STASH) ?? ""; } catch { return ""; } },
  set: (v: string) => { try { sessionStorage.setItem(STASH, v); } catch { /* private mode: the card is printed, the code can be retyped */ } },
  clear: () => { try { sessionStorage.removeItem(STASH); } catch { /* nothing to clear */ } },
};

/**
 * Printed-card activation. The QR opens this page with ?code=…; the code is moved out of the address bar into this tab's session storage
 * (so it survives sign-up or sign-in and is not left in history), and redeemed on the server (redeem_activation_code), never here.
 */
export default function SeeAwardsClaim() {
  const enabled = isFeatureEnabled("FEATURE_SEE_AWARDS");
  const { user, loading, checkSubscription } = useAuth();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [code, setCode] = useState(() => formatActivationCode(stash.get()));
  const [busy, setBusy] = useState(false);
  const [outcome, setOutcome] = useState<ClaimOutcome | null>(null);
  const autoTried = useRef(false);

  useEffect(() => {
    const fromLink = params.get("code");
    if (!fromLink) return;
    const clean = normalizeActivationCode(fromLink);
    if (clean) { stash.set(clean); setCode(formatActivationCode(clean)); }
    navigate(CLAIM_PATH, { replace: true });
  }, [params, navigate]);

  const redeem = useCallback(async (value: string) => {
    if (!user || busy) return;
    setBusy(true);
    const result = await supabase.rpc("redeem_activation_code" as never, { p_code: normalizeActivationCode(value) } as never);
    const next = claimOutcome(result as { data: unknown; error: unknown });
    setOutcome(next);
    setBusy(false);
    track(next.kind === "granted" ? (next.already ? "repeat" : "granted") : next.kind);
    if (next.kind === "granted") {
      stash.clear();
      checkSubscription(user.id, true).catch(() => {});
    }
  }, [user, busy, checkSubscription]);

  // Back from sign-up or sign-in with a code in hand: redeem once, without another tap. A repeat is harmless (the server is idempotent).
  useEffect(() => {
    if (!user || autoTried.current || !isPlausibleActivationCode(code) || !stash.get()) return;
    autoTried.current = true;
    redeem(code);
  }, [user, code, redeem]);

  if (!enabled) return <Navigate to="/" replace />;

  const granted = outcome?.kind === "granted" ? outcome : null;
  const endsLabel = granted ? new Date(granted.endsAt).toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" }) : null;

  return (
    <main className="container mx-auto flex min-h-[70vh] max-w-md items-center px-4 py-10">
      <SEO title="Activate your Passport gift — Kretopia" description="Activate the Kretopia plan printed on your SEE Events Bali Awards card." />
      <Card className="w-full">
        <CardHeader>
          <p className="text-xs font-semibold uppercase tracking-widest text-muted-foreground">SEE Events Bali Awards 2026</p>
          <CardTitle className="text-2xl">{granted ? "Your plan is active" : "Activate your gift"}</CardTitle>
          <CardDescription>
            {granted ? `${getTierDisplayName(granted.tier as SubscriptionTier)} until ${endsLabel}. No payment, no automatic renewal.` : "Enter the code printed on your card. It works once."}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {granted ? (
            <div className="space-y-3" role="status">
              {granted.categoryLabel && <p className="text-sm text-muted-foreground">{granted.categoryLabel}</p>}
              {granted.categoryLabel && (
                <div className="space-y-1">
                  <Button asChild className="min-h-11 w-full"><Link to={seeAwardCreditHref(cleanAwardCategory(granted.categoryLabel))}>Add this award to your Passport</Link></Button>
                  <p className="text-xs text-muted-foreground">You review it before it is saved. It shows as confirmed only after SEE Events Bali confirms it.</p>
                </div>
              )}
              <Button asChild variant={granted.categoryLabel ? "outline" : "default"} className="min-h-11 w-full"><Link to="/passport">Open my Passport</Link></Button>
            </div>
          ) : (
            <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); if (user && isPlausibleActivationCode(code)) redeem(code); }}>
              <label className="block text-sm font-medium" htmlFor="activation-code">Activation code</label>
              <Input id="activation-code" value={code} onChange={(e) => { setCode(formatActivationCode(e.target.value)); setOutcome(null); }}
                inputMode="text" autoCapitalize="characters" autoComplete="off" spellCheck={false} placeholder="XXXX-XXXX-XXXX" aria-describedby="activation-help" className="min-h-11 font-mono tracking-wider" />
              <p id="activation-help" className="text-xs text-muted-foreground">Letters and numbers only. Dashes and spaces are ignored.</p>

              {outcome?.kind === "invalid" && <p role="alert" className="text-sm text-destructive">This code didn't work. Check the card and try again: it may have been used already or may have expired.</p>}
              {outcome?.kind === "rate_limited" && <p role="alert" className="text-sm text-destructive">Too many tries. Wait about 15 minutes, then try again.</p>}
              {outcome?.kind === "already_subscribed" && <p role="alert" className="text-sm">You already have an active plan, so nothing was changed and your code is still unused.</p>}
              {outcome?.kind === "error" && <p role="alert" className="text-sm text-destructive">We couldn't check the code right now. Nothing was changed. Try again in a moment.</p>}

              {loading ? <KretopiaSpinner className="h-5 w-5" /> : user ? (
                <Button type="submit" className="min-h-11 w-full" disabled={busy || !isPlausibleActivationCode(code)}>
                  {busy ? <KretopiaSpinner className="h-4 w-4" /> : "Activate"}
                </Button>
              ) : (
                <div className="space-y-2">
                  <p className="text-sm text-muted-foreground">Create your free Passport first, then your code is applied. Keep your card.</p>
                  <Button asChild className="min-h-11 w-full"><Link to={authHref("signup")}>Create my Passport</Link></Button>
                  <Button asChild variant="outline" className="min-h-11 w-full"><Link to={authHref("signin")}>I already have an account</Link></Button>
                </div>
              )}
              {(outcome?.kind === "invalid" || outcome?.kind === "already_subscribed") && (
                <p className="text-center text-sm"><Link className="underline underline-offset-4" to="/passport">Continue with a free Passport</Link></p>
              )}
            </form>
          )}
        </CardContent>
      </Card>
    </main>
  );
}
