import { ROUTES } from "@/lib/routes";
import { getShareUrl } from "@/lib/constants";
import { useState, useEffect } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useAuth } from "@/hooks/useAuth";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { Skeleton } from "@/components/ui/skeleton";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Tabs, TabsContent } from "@/components/ui/tabs";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useToast } from "@/hooks/use-toast";
import { SEO } from "@/components/SEO";
import { FeeStructure } from "@/components/FeeStructure";
import { FeeCalculator } from "@/components/FeeCalculator";
import { getFeeDisplayText } from "@/lib/platformFees";

import { WalletTopUpDialog } from "@/components/wallet/WalletTopUpDialog";
import { WalletTransferDialog } from "@/components/wallet/WalletTransferDialog";
import { AccountingDashboard } from "@/components/project/AccountingDashboard";
import { FreeTierGate } from "@/components/FreeTierGate";
import { SnapReceiptFAB } from "@/components/thrivepay/SnapReceiptFAB";
import { KrePayCommandCenter } from "@/components/thrivepay/KrePayCommandCenter";
import { dispatchWhenHandled, type InvoicePrefill } from "@/lib/invoicePrefill";
import { KrePayRecentActivity } from "@/components/thrivepay/KrePayRecentActivity";
import { KrePayTabBar, KrePayTabIntro, type KrePayTabDef } from "@/components/thrivepay/overview/KrePayTabs";
import { KREPAY_CTA } from "@/lib/krePayCta";
import { KrePayHero } from "@/components/thrivepay/overview/KrePayHero";
import { KrePayProofs } from "@/components/thrivepay/overview/KrePayProofs";
import { PaymentProofDialog } from "@/components/thrivepay/overview/PaymentProofDialog";
import { StripeConnectPanel } from "@/components/thrivepay/overview/StripeConnectPanel";
import { useKrePayProofs, usePaymentArrivals } from "@/hooks/useKrePayProofs";
import type { PaymentProof } from "@/lib/krePayProofs";
import { PayoutSetupDialog } from "@/components/thrivepay/PayoutSetupDialog";
import { useKrePayLiveSync } from "@/hooks/useKrePayLiveSync";
import { PaymentLinksSection } from "@/components/thrivepay/PaymentLinksSection";
import { TransactionDetailDrawer, type TransactionDetail } from "@/components/thrivepay/TransactionDetailDrawer";
import { TrustControlsCard } from "@/components/thrivepay/TrustControlsCard";
import { InvoiceSepaBeneficiaryCard } from "@/components/thrivepay/InvoiceSepaBeneficiaryCard";
import { FeaturePageHeader } from "@/components/features/FeaturePageHeader";
import { StudioFeatureShell } from "@/components/studio-reference/StudioFeatureShell";
import { KREPAY_BRAND_TUTORIAL } from "@/components/landing/kretopia/tutorialContent";
import type { TutorialStep } from "@/components/landing/kretopia/FeatureTutorial";
import {
  DollarSign,
  TrendingUp,
  Clock,
  CheckCircle,
  AlertCircle,
  ExternalLink,
  CreditCard,
  Shield,
  Zap,
  Percent,
  Landmark,
  Wallet,
  Sparkles,
  Send,
  Briefcase,
  FileText,
  Receipt,
  FilePlus,
  MoreHorizontal,
} from "lucide-react";
import { KretopiaSpinner } from "@/components/brand/KretopiaLoader";
import { useAccountTone } from "@/hooks/useAccountTone";

const KREPAY_TUTORIAL: TutorialStep[] = [
  { icon: Wallet, title: "See what's coming in", body: "Your wallet balance, available funds, and pending payouts — all in one glance." },
  { icon: Send, title: "Get paid in seconds", body: "Share a payment link or send an invoice — no waiting on a bank transfer to clear." },
  { icon: FileText, title: "Track invoices & expenses", body: "Every invoice, quote, and expense lives here, so nothing falls through at tax time." },
];

interface ConnectRequirements {
  status: string;
  chargesEnabled?: boolean;
  payoutsEnabled?: boolean;
  detailsSubmitted?: boolean;
  disabledReason?: string | null;
  requirements: string[];
  pastDue: number;
  currentlyDue: number;
  eventuallyDue: number;
  deadline?: string | null;
}

export default function ThrivePay() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { toast } = useToast();
  const [loading, setLoading] = useState(true);
  const { isBusiness: isBrand } = useAccountTone();
  const [commandTab, setCommandTab] = useState("get-paid");
  const [connectStatus, setConnectStatus] = useState<string>("not_connected");
  const [accountId, setAccountId] = useState<string | null>(null);
  const [subscriptionTier, setSubscriptionTier] = useState<string | null>("free");
  const [connectDetails, setConnectDetails] = useState<ConnectRequirements | null>(null);
  const [checkingStatus, setCheckingStatus] = useState(false);
  const [payoutDialogOpen, setPayoutDialogOpen] = useState(false);

  // Wallet state
  const [recentTransactions, setRecentTransactions] = useState<any[]>([]);
  const [topUpDialogOpen, setTopUpDialogOpen] = useState(false);
  const [transferDialogOpen, setTransferDialogOpen] = useState(false);
  const [walletBalance, setWalletBalance] = useState(0);
  const [selectedTransaction, setSelectedTransaction] = useState<TransactionDetail | null>(null);

  const [activeTab, setActiveTab] = useState(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get("tab") || "earnings";
  });

  // What the address says (a Stripe return, a top-up return, a tab): handled when the address changes. It loads nothing by itself.
  useEffect(() => {
    if (searchParams.get("success") === "true") {
      toast({
        title: "Account Connected!",
        description: "Your Stripe account has been successfully connected.",
      });
      navigate(ROUTES.krepay, { replace: true });
    }

    // Handle top-up success
    if (searchParams.get("topup") === "success") {
      const topupId = searchParams.get("topup_id");
      if (topupId) {
        supabase.functions.invoke("wallet-topup-confirm", {
          body: { topupId },
        }).then(({ data }) => {
          if (data?.success) {
            toast({
              title: "Wallet Topped Up!",
              description: `$${data.amount?.toFixed(2)} has been added to your wallet.`,
            });
            // The balance is read once on arrival, so it is read again here, now that the top-up is confirmed.
            void fetchWallet();
          }
        });
      }
      navigate(ROUTES.krepay, { replace: true });
    }

    const tabParam = searchParams.get("tab");
    if (tabParam) {
      setActiveTab(tabParam);
    }
  }, [searchParams]);

  // The account and the wallet are read once per person, together. They used to be read again on every change of the address (a tab, a
  // return from Stripe), and the first one waited for Stripe's balance before the page could draw.
  useEffect(() => {
    if (user) {
      fetchAccountStatus();
      fetchWallet();
    }
  }, [user?.id]);

  useEffect(() => {
    setCommandTab(isBrand ? "activity" : "get-paid");
  }, [isBrand]);

  // Invoices, expenses and wallet movements saved here or on another device refresh the figures and Recent Activity at once.
  const { live } = useKrePayLiveSync(user?.id, () => void fetchWallet());

  // Paid invoices as proofs of payment: a payment that arrives while the page is open says so once and opens its proof on request.
  const [openProof, setOpenProof] = useState<PaymentProof | null>(null);
  const proofsQuery = useKrePayProofs();
  usePaymentArrivals(isBrand ? undefined : proofsQuery.data, setOpenProof);

  // The invoice form lives in the Activity tab: open that tab, then hand the form its request (and a Kreto proposal, if there is one).
  const openInvoiceFlow = (prefill?: InvoicePrefill) => {
    setCommandTab("activity");
    dispatchWhenHandled("thrivepay:create-document", { type: "invoice", ...(prefill ? { prefill } : {}) });
  };

  // --- Payment account / Connect logic ---
  const fetchAccountStatus = async () => {
    try {
      setLoading(true);
      const { data: rows } = await supabase.rpc("get_own_payment_identifiers");
      const profile = Array.isArray(rows) ? rows[0] : rows;

      if (profile?.subscription_tier) setSubscriptionTier(profile.subscription_tier);

      if (profile?.stripe_account_id) {
        setAccountId(profile.stripe_account_id);
        setConnectStatus(profile.stripe_account_status || "pending");

        if (profile.stripe_account_status === "pending" || profile.stripe_account_status === "restricted") {
          void checkConnectStatus();
        }
      }
    } catch (error) {
      console.error("Error fetching account status:", error);
    } finally {
      setLoading(false);
    }
  };

  const checkConnectStatus = async () => {
    try {
      setCheckingStatus(true);
      const { data, error } = await supabase.functions.invoke("check-connect-status");
      if (error) throw error;
      if (data) {
        setConnectDetails(data);
        if (data.status && data.status !== connectStatus) {
          setConnectStatus(data.status);
          if (data.status === "active") {
            toast({ title: "Account Active!", description: "Your Stripe account is now fully verified." });
          }
        }
      }
    } catch (error) {
      console.error("Error checking connect status:", error);
    } finally {
      setCheckingStatus(false);
    }
  };

  const handleManageAccount = async () => {
    try {
      const { data, error } = await supabase.functions.invoke("create-connect-login-link");
      if (error) throw error;
      if (data?.url) {
        window.open(data.url, "_blank");
      }
    } catch (error) {
      console.error("Error creating login link:", error);
      toast({ title: "Error", description: "Couldn't open your payout dashboard. Try again.", variant: "destructive" });
    }
  };

  // --- Wallet logic ---
  const fetchWallet = async () => {
    if (!user) return;
    // The balance and the recent transactions do not depend on each other: one round trip, not two.
    const [{ data: wallet }, { data: transactions }] = await Promise.all([
      supabase
        .from("wallets")
        .select("user_id, balance")
        .eq("user_id", user.id)
        .maybeSingle(),
      supabase
        .from("transactions")
        .select("id, type, amount, description, created_at, status, related_project_id")
        .eq("user_id", user.id)
        .order("created_at", { ascending: false })
        .limit(15),
    ]);

    if (wallet) {
      setWalletBalance(wallet.balance || 0);
    }

    if (transactions) setRecentTransactions(transactions);
  };

  const handleTopUpSuccess = () => {
    fetchWallet();
    fetchAccountStatus();
  };

  const handleTransferComplete = () => {
    fetchWallet();
  };

  const tabDefs: KrePayTabDef[] = [
    { id: "get-paid", label: isBrand ? "Payment links" : "Get Paid", hint: "Links and invoices clients can pay", icon: Send, scene: "announcement" },
    { id: "activity", label: "Activity", hint: "Invoices, expenses, every movement", icon: FileText, scene: "workspace" },
    { id: "payouts", label: "Payouts & Fees", hint: "Stripe, your bank and your rate", icon: CreditCard, scene: "krepay" },
  ];

  if (loading) {
    return (
      <StudioFeatureShell>
        <Skeleton className="h-8 sm:h-12 w-48 sm:w-64" />
        <div className="grid gap-3 grid-cols-2">
          <Skeleton className="h-20 sm:h-32 col-span-2 sm:col-span-1" />
          <Skeleton className="h-20 sm:h-32" />
          <Skeleton className="h-20 sm:h-32" />
        </div>
      </StudioFeatureShell>
    );
  }

  return (
    <>
      <SEO
        title="KrePay — Wallet & Payments"
        description="Manage your wallet, earnings, status, and payment account"
        url={getShareUrl(ROUTES.krepay)}
      />

      <div className="relative">

      <FeaturePageHeader
        scene="krepay"
        eyebrow={isBrand ? "KrePay" : "Your money, daily"}
        company={isBrand}
        title={isBrand ? "Pay your team" : "KrePay."}
        accentTitle={isBrand ? "Keep work moving" : "Without the spreadsheet."}
        subtitle={
          isBrand
            ? "Everything about paying the creators you hire, in one place."
            : "Everything about getting paid for your creative work, in one place."
        }
        tutorial={
          isBrand
            ? { featureKey: "krepay-brand", label: "How KrePay works for Brands", steps: KREPAY_BRAND_TUTORIAL }
            : { featureKey: "krepay", label: "How KrePay works", steps: KREPAY_TUTORIAL }
        }
      />
      </div>

      <div className="accent-pay min-h-screen">
       <StudioFeatureShell wrapped={{ name: isBrand ? "Company Pay" : "KrePay" }}>
        {/* Creator-only money deck and Scan. It sits above the tabs so the scan flow is mounted on every tab (the
            deck's scan button and the phone's floating button both open it). Company has no expense scanning. */}
        {!isBrand && (
          <>
            <KrePayCommandCenter
              onCreateInvoice={openInvoiceFlow}
              onOpenActivity={() => setCommandTab("activity")}
              proofs={
                <KrePayProofs
                  proofs={proofsQuery.data}
                  loading={proofsQuery.isLoading}
                  failed={proofsQuery.isError}
                  live={live}
                  onRetry={() => void proofsQuery.refetch()}
                  onOpen={setOpenProof}
                  onUseDraft={openInvoiceFlow}
                />
              }
            />
            <SnapReceiptFAB mobileOnly />
          </>
        )}
        {isBrand && (
          <div className="mb-6">
            <KrePayHero
              kicker="Pay your team"
              primary={
                <Button size="lg" className={`${KREPAY_CTA} min-h-14 px-10 text-base`} onClick={() => setTransferDialogOpen(true)}>
                  <Send className="h-5 w-5" aria-hidden="true" /> Pay a creator
                </Button>
              }
            />
          </div>
        )}
        <WalletTopUpDialog open={topUpDialogOpen} onOpenChange={setTopUpDialogOpen} />
        <WalletTransferDialog
          open={transferDialogOpen}
          onOpenChange={setTransferDialogOpen}
          walletBalance={walletBalance}
          onTransferComplete={handleTransferComplete}
        />

        {/* Existing payment workflows remain available in both modes. */}
        <Tabs value={commandTab} onValueChange={setCommandTab} className="space-y-4">
          <KrePayTabBar tabs={tabDefs} />

          {/* 1. Get Paid — Payment Links */}
          <TabsContent value="get-paid" className="mt-0">
            <KrePayTabIntro scene="announcement" title={isBrand ? "Payment links" : "Get paid"} body="Share a link or an invoice and the client pays online. Stripe handles the card; you see the proof here." />
            <section>
              <PaymentLinksSection />
            </section>
          </TabsContent>

          {/* 2. Activity — Invoices & Earnings + Recent Activity */}
          <TabsContent value="activity" className="mt-0 space-y-6">
        <KrePayTabIntro scene="workspace" title={isBrand ? "Invoices & expenses" : "Invoices & earnings"} body="Every invoice, quote and expense, then the live feed of what just moved." />
        <section className="space-y-3">
          <FreeTierGate
            feature="expenses"
            featureLabel="Creative Earnings"
            description="Upgrade to Pro for unlimited expense tracking, invoicing, and earnings insights."
          >
            <AccountingDashboard />
          </FreeTierGate>
        </section>

        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-lg sm:text-xl font-black tracking-tight flex items-center gap-2">
              <Wallet className="h-5 w-5 text-primary" /> Recent Activity
            </h2>
            <Button variant="link" size="sm" onClick={() => navigate("/payment-history")}>
              View All
            </Button>
          </div>
          <KrePayRecentActivity
            walletTransactions={recentTransactions}
            live={live}
            onOpenTransaction={(id) => {
              const tx = recentTransactions.find((t) => t.id === id);
              if (tx) setSelectedTransaction(tx as TransactionDetail);
            }}
          />
        </section>
          </TabsContent>

          {/* 3. Payouts & Fees — Stripe Connect + fee rate */}
          <TabsContent value="payouts" className="mt-0 space-y-6">
        <KrePayTabIntro scene="krepay" title="Payouts & fees" body="How you are paid out, where it lands and what it costs, in one place." />
        <section className="space-y-3">

          <StripeConnectPanel
            status={connectStatus}
            details={connectDetails}
            checking={checkingStatus}
            onSetup={() => setPayoutDialogOpen(true)}
            onRefresh={() => { void checkConnectStatus(); void fetchAccountStatus(); }}
            onManage={handleManageAccount}
          />
        </section>

        {/* Sandbox manual-SEPA extension — separate from the wallet payout
            setup above: that's how Kretopia pays you, this is how a client
            can pay you directly for one invoice, bypassing the wallet. */}
        <section className="space-y-3">
          <h2 className="text-lg sm:text-xl font-black tracking-tight flex items-center gap-2">
            <Landmark className="h-5 w-5 text-primary" /> Bank transfer for invoices
          </h2>
          <InvoiceSepaBeneficiaryCard />
        </section>

        {/* Trust & controls */}
        <section className="space-y-3">
          <h2 className="text-lg sm:text-xl font-black tracking-tight flex items-center gap-2">
            <Shield className="h-5 w-5 text-primary" /> Trust & security
          </h2>
          <TrustControlsCard />
        </section>

        {/* 5. Fees */}
        <section className="mb-6 space-y-3">
          <h2 className="text-lg sm:text-xl font-black tracking-tight flex items-center gap-2">
            <Percent className="h-5 w-5 text-primary" /> Your fee rate
          </h2>
          <Card className="rounded-2xl border-border/60 shadow-none">
            <CardContent className="p-4 flex items-center justify-between">
              <div>
                <div className="k-gradient-text inline-block text-4xl font-black tracking-tight">{getFeeDisplayText(subscriptionTier)}</div>
                <p className="text-xs text-muted-foreground">per transaction · Stripe fees (~2.9% + 30¢) separate</p>
              </div>
              {subscriptionTier === "free" && (
                <Button className={KREPAY_CTA} onClick={() => navigate("/subscription")}>
                  Upgrade to Save
                </Button>
              )}
            </CardContent>
          </Card>
          <div className="grid gap-4 lg:grid-cols-2">
            <FeeStructure currentTier={subscriptionTier} />
            <FeeCalculator subscriptionTier={subscriptionTier} />
          </div>
        </section>
          </TabsContent>
        </Tabs>
      </StudioFeatureShell>
      </div>

      <PayoutSetupDialog
        open={payoutDialogOpen}
        onOpenChange={setPayoutDialogOpen}
        status={connectStatus}
        requirements={connectDetails?.requirements}
        onConnected={() => void fetchAccountStatus()}
      />

      <PaymentProofDialog proof={openProof} onOpenChange={(open) => !open && setOpenProof(null)} />

      <TransactionDetailDrawer
        transaction={selectedTransaction}
        onOpenChange={(open) => !open && setSelectedTransaction(null)}
      />
    </>
  );
}
