import { useState, useEffect } from "react";
import { Users, TrendingUp, Gift } from "lucide-react";
import { useAuth } from "@/hooks/useAuth";
import { useReferralNetwork } from "@/hooks/useReferralNetwork";
import { useReducedMotion } from "@/hooks/useReducedMotion";
import { supabase } from "@/integrations/supabase/client";
import { useToast } from "@/hooks/use-toast";
import { useLocation, useNavigate } from "react-router-dom";
import { SEO } from "@/components/SEO";
import { FeaturePageHeader } from "@/components/features/FeaturePageHeader";
import { StudioFeatureShell } from "@/components/studio-reference/StudioFeatureShell";
import { CircleConsole } from "@/components/circle/console/CircleConsole";
import type { TutorialStep } from "@/components/landing/kretopia/FeatureTutorial";

const CREATIVE_CIRCLE_TUTORIAL: TutorialStep[] = [
  { icon: Users, title: "Invite creatives", body: "Using your personal link, QR code, or direct share." },
  { icon: TrendingUp, title: "Level up your tier", body: "As more people join through you — unlock free Pro, reduced fees, and status points." },
  { icon: Gift, title: "Earn passive commission", body: "From Kretopia's service fee when your referrals complete paid gigs — they keep 100% of their earnings." },
];

const CreativeCircle = () => {
  const { user } = useAuth();
  const navigate = useNavigate();
  const network = useReferralNetwork();
  const { toast } = useToast();
  const [copied, setCopied] = useState(false);
  const [personalLink, setPersonalLink] = useState<string | null>(null);
  const reducedMotion = useReducedMotion();
  const { hash } = useLocation();

  // /founding-member redirects to /creative-circle#founding: bring the Founding status into view once the page has drawn.
  useEffect(() => {
    if (hash !== "#founding") return;
    const frame = requestAnimationFrame(() => {
      document.getElementById("founding")?.scrollIntoView?.({ behavior: reducedMotion ? "auto" : "smooth", block: "start" });
    });
    return () => cancelAnimationFrame(frame);
  }, [hash, reducedMotion]);

  useEffect(() => {
    if (!user) return;
    supabase
      .from("invites")
      .select("invite_code")
      .eq("inviter_id", user.id)
      .eq("status", "pending")
      .order("created_at", { ascending: false })
      .limit(1)
      .then(({ data }) => {
        if (data?.[0]) {
          setPersonalLink(`https://www.kretopia.com/join/${data[0].invite_code}`);
        }
      }, () => {});
  }, [user]);

  const copyLink = async () => {
    if (!personalLink) return;
    const msg = `Stop cold DMing strangers for collabs.\n\nKretopia matches you with verified creatives who fit your style — portfolio-first, credits-verified.\n\nI'm already on. Join me:\n${personalLink}`;
    await navigator.clipboard.writeText(msg);
    setCopied(true);
    toast({ title: "Copied!", description: "Your invite link is ready to share" });
    setTimeout(() => setCopied(false), 2000);
  };

  const shareNative = async () => {
    if (!personalLink) return;
    if (navigator.share) {
      await navigator.share({
        title: "Join Kretopia",
        text: "Kretopia matches you with verified creatives who fit your style. Join me:",
        url: personalLink,
      });
    } else {
      copyLink();
    }
  };

  if (!user) {
    navigate("/auth");
    return null;
  }

  return (
    <div>
      <SEO title="Creative Circle | Kretopia" description="Grow your creative network, unlock rewards, and earn passive income by inviting creatives to Kretopia." />

      <FeaturePageHeader
        eyebrow="Creative Circle"
        compact
        oneLine
        title="Creative"
        accentTitle="Circle."
        subtitle="Invite with purpose. Benefits remain subject to verified eligibility and approval."
        tutorial={{ featureKey: "creative-circle", label: "How this works", steps: CREATIVE_CIRCLE_TUTORIAL }}
      />

      <StudioFeatureShell>
        <CircleConsole network={network} personalLink={personalLink} copied={copied} onCopy={copyLink} onShare={shareNative} />
      </StudioFeatureShell>
    </div>
  );
};

export default CreativeCircle;
