import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { trustLabelsEnabled } from "@/config/trustLabels";
import { fetchPublicCredits, isPortfolioPiece } from "@/lib/passport/publicCredits";
import { COSIGNED_LABEL, countCreditMarks, IDENTITY_LABEL, SELF_DECLARED_LABEL } from "@/lib/trustLabels";
import { Card } from "@/components/ui/card";
import { ShieldCheck, Star, Award, Users, Sparkles } from "lucide-react";
import { Link } from "react-router-dom";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";

interface TrustPanelProps {
  creatorId: string;
}

/**
 * The headline differentiator for ThriveFund.
 * Backers see the creator's credits and who confirmed them before pledging —
 * something Kickstarter / Indiegogo cannot show.
 */
export const TrustPanel = ({ creatorId }: TrustPanelProps) => {
  const { data, isLoading } = useQuery({
    queryKey: ["thrivefund", "trust", creatorId],
    queryFn: async () => {
      const [profileRes, publicCredits] = await Promise.all([
        supabase
          .from("profiles")
          .select(
            "user_id, full_name, avatar_url, role, location, id_verified"
          )
          .eq("user_id", creatorId)
          .maybeSingle(),
        fetchPublicCredits(creatorId),
      ]);

      const profile = profileRes.data;
      const credits = (publicCredits ?? []).slice(0, 6);
      // Every figure is this creator's own, over the whole record. Null when the read failed: an unknown is not a zero.
      const own = publicCredits?.filter((c) => !isPortfolioPiece(c)) ?? null;
      const totals = own && {
        ...countCreditMarks(own),
        verified: own.filter((c) => c.verification_status === "verified").length,
        vouches: own.reduce((sum, c) => sum + (c.endorsement_count ?? 0), 0),
      };

      return { profile, credits, totals };
    },
  });

  if (isLoading || !data?.profile) {
    return (
      <Card className="p-6 rounded-2xl border-border/60 shadow-none animate-pulse">
        <div className="h-32 bg-muted rounded-xl" />
      </Card>
    );
  }

  const { profile, credits, totals } = data;
  // Said about the person only when an admin approved their identity.
  const isVerified = profile.id_verified === true;
  const threeLabels = trustLabelsEnabled();

  return (
    <Card className="p-6 rounded-2xl border-border/60 shadow-none bg-card">
      <div className="flex items-center gap-2 mb-4">
        <ShieldCheck className="h-5 w-5 text-primary" />
        <h3 className="text-lg font-black tracking-tight">Trust Panel</h3>
        {isVerified && (
          <span className="ml-auto inline-flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded-full border backdrop-blur-sm bg-energy/15 text-energy border-energy/35">
            {threeLabels ? IDENTITY_LABEL : "Verified"}
          </span>
        )}
      </div>

      {/* Creator identity */}
      <Link
        to={`/profile/${profile.user_id}`}
        className="flex items-center gap-3 mb-5 group"
      >
        <Avatar className="h-14 w-14 border-2 border-primary/30">
          <AvatarImage src={profile.avatar_url ?? undefined} />
          <AvatarFallback>{profile.full_name?.[0] ?? "?"}</AvatarFallback>
        </Avatar>
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <p className="font-semibold truncate group-hover:text-primary transition-colors">
              {profile.full_name}
            </p>
            {isVerified && <ShieldCheck className="h-4 w-4 text-primary shrink-0" />}
          </div>
          <p className="text-xs text-muted-foreground truncate">
            {profile.role}
            {profile.location && ` · ${profile.location}`}
          </p>
        </div>
      </Link>

      {/* Trust stats */}
      <div className="grid grid-cols-3 gap-2 mb-5">
        {threeLabels ? (
          <>
            <Stat icon={Users} value={totals?.cosigned} label={COSIGNED_LABEL} />
            <Stat icon={Award} value={totals?.selfDeclared} label={SELF_DECLARED_LABEL} />
          </>
        ) : (
          <>
            <Stat icon={Award} value={totals?.verified} label="Verified Credits" />
            <Stat icon={Users} value={totals?.vouches} label="Vouches" />
          </>
        )}
        <Stat icon={Star} value={totals?.total} label="Total Works" />
      </div>

      {/* Recent verified work */}
      {credits.length > 0 && (
        <div>
          <p className="text-[11px] uppercase tracking-wider text-muted-foreground mb-2 font-medium">
            Recent Work
          </p>
          <div className="grid grid-cols-3 gap-2">
            {credits.slice(0, 3).map((c) => (
              <div
                key={c.id}
                className="aspect-[2/3] rounded-md overflow-hidden bg-muted relative"
              >
                {(c.thumbnail_url || c.primary_media_url) ? (
                  <img
                    src={c.thumbnail_url || c.primary_media_url || ""}
                    alt={c.project_name}
                    className="w-full h-full object-cover"
                    loading="lazy"
                  />
                ) : (
                  <div className="w-full h-full flex items-center justify-center">
                    <Sparkles className="h-6 w-6 text-muted-foreground" />
                  </div>
                )}
                {c.verification_status === "verified" && (
                  <div className="absolute top-1 right-1">
                    <ShieldCheck className="h-3.5 w-3.5 text-primary drop-shadow" />
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      <Link
        to={`/profile/${profile.user_id}`}
        className="block mt-4 text-center text-xs text-primary hover:underline font-medium"
      >
        View full creator profile →
      </Link>
    </Card>
  );
};

const Stat = ({ icon: Icon, value, label }: { icon: any; value: number | undefined; label: string }) => (
  <div className="text-center bg-card/80 border border-border/60 rounded-xl p-2.5 backdrop-blur-sm">
    <Icon className="h-4 w-4 mx-auto mb-1 text-primary" />
    <p className="font-bold text-base">{value ?? "—"}</p>
    <p className="text-[10px] text-muted-foreground leading-tight">{label}</p>
  </div>
);
