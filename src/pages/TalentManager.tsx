import { useMemo, useState } from "react";
import { Link, Navigate, useSearchParams } from "react-router-dom";
import { Briefcase, Contact, Copy, FileSignature, Link2, Share2, UserPlus, Users, Wallet } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/hooks/useAuth";
import { APP_URL } from "@/lib/constants";
import { Button } from "@/components/ui/button";
import { Tabs } from "@/components/ui/tabs";
import { KretopiaLoader } from "@/components/brand/KretopiaLoader";
import { SEO } from "@/components/SEO";
import { FeaturePageHeader } from "@/components/features/FeaturePageHeader";
import { StudioFeatureShell } from "@/components/studio-reference/StudioFeatureShell";
import { FeatureHero } from "@/components/features/kit/FeatureHero";
import { FeaturePanel } from "@/components/features/kit/FeaturePanel";
import { FeatureKretoAssist } from "@/components/features/kit/FeatureKretoAssist";
import { FeatureTabBar, FeatureTabIntro, type FeatureTabDef } from "@/components/features/kit/FeatureTabs";
import { TALENT_MANAGER_TUTORIAL } from "@/components/landing/kretopia/tutorialContent";
import { KREPAY_CTA, KREPAY_CTA_QUIET } from "@/lib/krePayCta";
import { ActivateManagerDialog } from "@/components/talent-manager/ActivateManagerDialog";
import { TalentRoster } from "@/components/talent-manager/TalentRoster";
import { TalentEarnings } from "@/components/talent-manager/TalentEarnings";
import { TalentInvite } from "@/components/talent-manager/TalentInvite";
import { TalentInsightsSection, TalentMarket, useTalentNumbers } from "@/components/talent-manager/TalentOverview";
import type { TalentTab } from "@/components/talent-manager/TalentTicker";
import { useFeatureFlag } from "@/lib/featureFlags";
import { RepresentationTab } from "@/components/talent-manager/v2/RepresentationTab";
import { JobsTab } from "@/components/talent-manager/v2/JobsTab";
import { ClientsTab } from "@/components/talent-manager/v2/ClientsTab";
import { CommissionTab } from "@/components/talent-manager/v2/CommissionTab";
import { useActivateManager, useLinkVisits, useManagerBundle, useTalentProfiles } from "@/components/talent-manager/useTalentManager";
import type { Commission, Referral } from "@/lib/talentManagerAnalytics";

const TABS: (FeatureTabDef & { id: TalentTab; body: string })[] = [
  { id: "roster", label: "Roster", icon: Users, scene: "talent-search", hint: "Every talent who joined by your link", body: "The talents who signed up through your link, with when they joined, their status and what you earn on their work." },
  { id: "earnings", label: "Earnings", icon: Wallet, scene: "krepay", hint: "Your commission, pending and paid", body: "The commission booked on your talents' jobs, and whether each one has been paid." },
  { id: "invite", label: "Invite", icon: UserPlus, scene: "social", hint: "Your link, QR code and tools", body: "Your permanent invite link and its QR code, to share wherever your next talent is." },
];

// Manager Mode v2 (FEATURE_MANAGER_V2): three more sections next to v1's, which stay exactly as they are. v2 lines are never merged into v1's Earnings.
const V2_TABS: (FeatureTabDef & { id: TalentTab; body: string })[] = [
  { id: "representation", label: "Representation", icon: FileSignature, scene: "talent-search", hint: "Invitations, terms and who you represent", body: "Invite a creative with exact terms. They see the split, with an example, before they accept, and can leave at any time." },
  { id: "clients", label: "Clients", icon: Contact, scene: "social", hint: "Your own clients, private to you", body: "The clients you bring. Only you can see them." },
  { id: "jobs", label: "Jobs", icon: Briefcase, scene: "talent-search", hint: "Propose a job to a talent for a client", body: "Propose a job for one of your talents and one of your clients. They see the exact split and decide; nothing exists until they accept." },
  { id: "commission", label: "Commission ledger", icon: Wallet, scene: "krepay", hint: "What the agreed terms say you are owed", body: "A record of the commission on managed jobs, per currency. It is a record, not a payment." },
];

const EMPTY_REFERRALS: Referral[] = [];
const EMPTY_COMMISSIONS: Commission[] = [];

const BENEFITS: { icon: typeof Users; title: string; body: string }[] = [
  { icon: Wallet, title: "10% ongoing commission", body: "On every job your talent completes, not a one-time bonus." },
  { icon: Link2, title: "A link that sticks", body: "Talent who join through it are permanently connected to you." },
  { icon: Briefcase, title: "Post jobs for clients", body: "List gigs on behalf of your clients from the same place." },
  { icon: Users, title: "Verified talent", body: "Your talent gets credits, a portfolio and more gig opportunities." },
];

/**
 * Talent Manager: for a recruiter who brings new talent to Kretopia and manages them. Built like Scout and KrePay: the shared header,
 * a hero with one number and one central action (copy your invite link), a ticker and a growth chart, illustrated section cards
 * (roster, earnings, invite), insights, and Kreto at the foot. Everything is counted from real sign-ups and commissions.
 */
export default function TalentManager() {
  const { user } = useAuth();
  const [params, setParams] = useSearchParams();
  const v2 = useFeatureFlag("FEATURE_MANAGER_V2");
  const tabs = v2 ? [...TABS, ...V2_TABS] : TABS;
  const requested = params.get("tab");
  const tab: TalentTab = tabs.some((t) => t.id === requested) ? (requested as TalentTab) : "roster";
  const [activateOpen, setActivateOpen] = useState(false);

  const bundle = useManagerBundle(user?.id);
  const manager = bundle.data?.manager ?? null;
  const referrals = bundle.data?.referrals ?? EMPTY_REFERRALS;
  const commissions = bundle.data?.commissions ?? EMPTY_COMMISSIONS;
  const visits = useLinkVisits(manager?.id);
  const profiles = useTalentProfiles(useMemo(() => referrals.map((r) => r.talent_user_id), [referrals]));
  const numbers = useTalentNumbers(referrals, commissions);
  const activate = useActivateManager(user?.id, () => setActivateOpen(false));

  if (!user) return <Navigate to="/auth" replace />;

  const switchTab = (next: TalentTab) => {
    const p = new URLSearchParams(params);
    p.set("tab", next);
    setParams(p, { replace: true });
  };

  const link = manager ? `${APP_URL}/join/${manager.referral_code}` : "";
  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(link);
      toast.success("Referral link copied!");
    } catch {
      toast.error("Couldn't copy the link. Select it and copy it by hand.");
    }
  };
  const share = typeof navigator !== "undefined" && typeof navigator.share === "function"
    ? () => { void navigator.share({ title: "Join me on Kretopia", url: link }).catch(() => undefined); }
    : undefined;

  const rate = manager?.commission_rate || 10;
  const current = tabs.find((t) => t.id === tab) ?? tabs[0];
  const describe = () => (manager ? `My roster: ${numbers.talents} talent${numbers.talents === 1 ? "" : "s"}, ${numbers.active} active. My invite link: ${link}` : undefined);

  return (
    <div className="accent-scout min-h-screen bg-background">
      <SEO title="Talent Manager | Kretopia" description="Manage your talent network, post jobs for clients, and earn commissions on bookings." />

      <FeaturePageHeader
        scene="talent-search"
        eyebrow="Talent Manager"
        title="Bring in new talent"
        accentTitle="and grow with them."
        subtitle={`Invite talent with your own link, follow your roster, post jobs for clients, and earn ${rate}% on every booking.`}
        tutorial={{ featureKey: "talent-manager", label: "How Talent Manager works", steps: TALENT_MANAGER_TUTORIAL }}
      />

      <StudioFeatureShell wrapped={{ name: "Talent Manager" }}>
        {bundle.isLoading ? (
          <div className="py-16"><KretopiaLoader label="Loading your roster" /></div>
        ) : bundle.isError ? (
          <FeaturePanel title="Couldn't load Talent Manager">
            <p role="alert" className="text-sm text-muted-foreground">Check your connection, then try again.</p>
            <Button className={`${KREPAY_CTA} mt-3`} onClick={() => void bundle.refetch()}>Try again</Button>
          </FeaturePanel>
        ) : !manager ? (
          <>
            <FeatureHero
              kicker="Talent Manager · Represent new talent"
              note={undefined}
              primary={<Button className={KREPAY_CTA} onClick={() => setActivateOpen(true)}><Users className="h-4 w-4" aria-hidden="true" />Activate manager profile</Button>}
              secondary={<Button asChild variant="outline" className={KREPAY_CTA_QUIET}><Link to="/talent-finder"><UserPlus className="h-4 w-4" aria-hidden="true" />Find talent</Link></Button>}
            >
              <div className="border-t border-border/60 bg-background/50 px-5 py-3 text-center text-[11px] text-muted-foreground sm:px-8">
                Get your unique referral link. When talent signs up through it and books gigs, you earn ongoing commission on every job.
              </div>
            </FeatureHero>
            <FeaturePanel title="Your revenue is protected" description="What activating gives you.">
              <ul className="grid gap-2 sm:grid-cols-2">
                {BENEFITS.map((b) => (
                  <li key={b.title} className="flex items-start gap-3 rounded-2xl border border-border/70 bg-background/40 p-3">
                    <span className="grid size-9 shrink-0 place-items-center rounded-full bg-primary/10 text-primary"><b.icon className="h-4 w-4" aria-hidden="true" /></span>
                    <span className="min-w-0"><span className="k-gradient-text block text-sm font-black tracking-tight">{b.title}</span><span className="block text-xs text-muted-foreground">{b.body}</span></span>
                  </li>
                ))}
              </ul>
            </FeaturePanel>
          </>
        ) : (
          <>
            <FeatureHero
              kicker="Talent Manager · Grow your roster"
              figure={String(numbers.talents)}
              figureLabel={numbers.talents === 1 ? "Talent on your roster" : "Talents on your roster"}
              note={{ text: `/join/${manager.referral_code} · ${rate}% commission` }}
              primary={<Button className={KREPAY_CTA} onClick={() => void copyLink()}><Copy className="h-4 w-4" aria-hidden="true" />Copy invite link</Button>}
              secondary={
                <>
                  {share && <Button type="button" variant="outline" className={KREPAY_CTA_QUIET} onClick={share}><Share2 className="h-4 w-4" aria-hidden="true" />Share</Button>}
                  <Button asChild variant="outline" className={KREPAY_CTA_QUIET}><Link to="/post-opportunity"><Briefcase className="h-4 w-4" aria-hidden="true" />Post a job for a client</Link></Button>
                  <Button asChild variant="outline" className={KREPAY_CTA_QUIET}><Link to="/talent-finder"><UserPlus className="h-4 w-4" aria-hidden="true" />Find talent</Link></Button>
                </>
              }
            >
              <div className="border-t border-border/60 bg-background/50 px-5 py-3 text-center sm:px-8">
                <p className="text-[11px] text-muted-foreground">Every talent who joins through your link is permanently attributed to you. Figures below are counted from real sign-ups and commissions.</p>
              </div>
            </FeatureHero>

            <TalentMarket referrals={referrals} commissions={commissions} numbers={numbers} loading={false} onSelectTab={switchTab} />

            <section aria-labelledby="talent-sections-title" className="space-y-4">
              <h2 id="talent-sections-title" className="sr-only">Your talents</h2>
              <Tabs value={tab} onValueChange={(id) => switchTab(id as TalentTab)} className="min-w-0">
                <FeatureTabBar tabs={tabs} label="Talent Manager sections" />
              </Tabs>
              <FeatureTabIntro eyebrow="Talent Manager" scene={current.scene} title={current.label} body={current.body} />
              {tab === "roster" && (
                <TalentRoster referrals={referrals} profiles={profiles.data ?? {}} profilesLoading={profiles.isLoading} earnings={numbers.earnings} formatAmount={numbers.formatAmount} onCopyLink={() => void copyLink()} />
              )}
              {tab === "earnings" && <TalentEarnings commissions={commissions} totals={numbers.totals} rate={rate} formatAmount={numbers.formatAmount} />}
              {v2 && tab === "representation" && <RepresentationTab managerId={manager.id} />}
              {v2 && tab === "clients" && <ClientsTab managerId={manager.id} />}
              {v2 && tab === "jobs" && <JobsTab managerId={manager.id} />}
              {v2 && tab === "commission" && <CommissionTab userId={user.id} viewer="manager" />}
              {tab === "invite" && <TalentInvite link={link} code={manager.referral_code} rate={rate} visits={visits.data} onCopy={() => void copyLink()} onShare={share} />}
            </section>

            <TalentInsightsSection referrals={referrals} commissions={commissions} numbers={numbers} profiles={profiles.data ?? {}} />

            <FeatureKretoAssist
              title="Need the right words to invite someone?"
              body="Kreto can draft an invitation message for your review."
              label="Ask Kreto"
              prompt="Help me write a short, personal message inviting a creative to join Kretopia through my talent manager link. Keep it honest and in my voice."
              getPromptContext={describe}
            />
          </>
        )}
      </StudioFeatureShell>

      <ActivateManagerDialog open={activateOpen} onOpenChange={setActivateOpen} busy={activate.isPending} onActivate={(code) => activate.mutate(code)} />
    </div>
  );
}
