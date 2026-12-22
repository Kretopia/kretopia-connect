import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Badge } from "@/components/ui/badge";
import { SUBSCRIPTION_PRODUCTS, type BillingInterval } from "@/lib/subscriptionConfig";
import { getCreatorPlans, type PlanCard } from "@/lib/subscriptionPlans";
import { FeaturePageHeader } from "@/components/public/PublicPageHeader";
import { StudioFeatureShell } from "@/components/studio-reference/StudioFeatureShell";
import { SectionHead } from "@/components/landing/kretopia/SectionHead";
import { Link } from "react-router-dom";
import { cn } from "@/lib/utils";
import * as AccordionPrimitive from "@radix-ui/react-accordion";
import { Accordion, AccordionItem, AccordionContent } from "@/components/ui/accordion";
import { Card } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { GlassCta, GlassCtaButton, JoinCta, OutlineCtaButton } from "@/components/public/PublicCta";
import { KretopiaIcon } from "@/components/pricing/KretopiaIcon";
import { SegmentedControl } from "@/components/pricing/SegmentedControl";
import { CREATIVE_COPY, COMPANY_OPTIONS, COMPANY_BENEFITS, COMPARISON_GROUPS, getCreativeFaqs, COMPANY_FAQS } from "@/components/pricing/pricingContent";
import { ClosingCta } from "@/components/landing/kretopia/ClosingCta";
import { SEO } from "@/components/SEO";
import { useReducedMotion } from "@/hooks/useReducedMotion";
import "@/components/landing/kretopia/landing-sections.css";
import "./Pricing.css";

const money = (value: number, decimals = 0) => new Intl.NumberFormat("en-US", {
  style: "currency", currency: "USD", minimumFractionDigits: decimals, maximumFractionDigits: decimals,
}).format(value);
const PRICING_SIGNUP = "/auth?tab=signup&src=pricing&next=%2Fsubscription";



export default function Pricing() {
  const navigate = useNavigate();
  const [viewMode, setViewMode] = useState<"creator" | "brand">("creator");
  const [billingInterval, setBillingInterval] = useState<BillingInterval>("monthly");
  const reducedMotion = useReducedMotion();
  const [compareOpen, setCompareOpen] = useState(true);
  const [founderOpen, setFounderOpen] = useState(false);

  const confirmPlan = (plan: PlanCard) => {
    if (plan.isFounder) setFounderOpen(true);
    else navigate(PRICING_SIGNUP);
  };

  const plans = getCreatorPlans(billingInterval, SUBSCRIPTION_PRODUCTS.founder.maxSpots);
  const company = viewMode === "brand";
  const faqs = company ? COMPANY_FAQS : getCreativeFaqs();
  const annualSavingsPercent = Math.max(0, Math.round(100 * Math.max(
    1 - SUBSCRIPTION_PRODUCTS.pro.yearlyPrice / (12 * SUBSCRIPTION_PRODUCTS.pro.price),
    1 - SUBSCRIPTION_PRODUCTS.creator_pro.yearlyPrice / (12 * SUBSCRIPTION_PRODUCTS.creator_pro.price),
  )));

  function exploreAudience(value: "creator" | "brand") {
    setViewMode(value);
    requestAnimationFrame(() => {
      document.querySelector(".k-pricing__selectors")?.scrollIntoView({ behavior: "auto", block: "start" });
      document.querySelector<HTMLButtonElement>('.k-pricing [aria-label="Pricing audience"] button[aria-pressed="true"]')?.focus({ preventScroll: true });
    });
  }

  function showComparison() {
    setCompareOpen(true);
    requestAnimationFrame(() => {
      const heading = document.getElementById("pricing-compare-title");
      heading?.scrollIntoView({ behavior: reducedMotion ? "instant" : "smooth", block: "start" });
      heading?.focus({ preventScroll: true });
    });
  }

  return (
    <div className="k-pricing landing-theme min-h-screen">
      <SEO title="Pricing | Kretopia" description="Compare Kretopia plans for creatives and ways to work with us for companies." />
      <FeaturePageHeader
        editorial
        eyebrow={company ? "PLANS FOR COMPANIES" : "PLANS FOR CREATIVES"}
        title={company ? "Find the right people." : "Choose"}
        accentTitle={company ? "Build better work." : "the right plan."}
        subtitle={company ? "Discover creative talent, explore relevant experience, and bring the right people together for your next project." : "Find the tools that fit the way you create. Start free, discover new opportunities, and grow at your own pace."}
      />

      <StudioFeatureShell className="kt pt-0 pb-12">

        <section className="k-pricing__section kt-after-hero" aria-labelledby="pricing-options-title">
          {company ? <>
            <SectionHead id="pricing-options-title" eyebrow="I — Plans" title="Great work begins" accent="with the right connections." side="Finding creative talent is about more than matching a title to a role." />
            <div className="k-pricing__body">
              <p>It's about understanding experience, recognising contributions, and connecting with people who can bring something valuable to the work.</p>
              <p>Kretopia is designed to help companies approach creative discovery and collaboration with greater clarity.</p>
            </div>
          </> : <SectionHead id="pricing-options-title" eyebrow="I — Plans" title="More possibilities" accent="for your creative work." side="From discovering your next opportunity to managing more ambitious projects, Kretopia gives you room to grow." />}
          <div className="k-pricing__selectors my-6 flex justify-center">
            <div className="flex flex-col items-center gap-5">
          <SegmentedControl label="Pricing audience" value={viewMode} onChange={(next) => setViewMode(next as typeof viewMode)} options={[["creator", "For Creatives"], ["brand", "For Companies"]] as const} />
          {!company && <div className="flex flex-wrap items-center justify-center gap-3">
            <SegmentedControl label="Billing period" value={billingInterval} onChange={(next) => setBillingInterval(next as typeof billingInterval)} options={[["monthly", "Monthly"], ["yearly", "Yearly"]] as const} />
            {annualSavingsPercent > 0 && <span className="k-pricing__saving-badge">Save up to {annualSavingsPercent}% yearly</span>}
          </div>}
        </div>
          </div>


          {company ? <>
            <p className="mb-5 text-sm text-muted-foreground">Access options and workflows are confirmed through direct enquiry.</p>
            <div className="k-pricing__plans grid gap-6 md:grid-cols-2">
              {COMPANY_OPTIONS.map(option => <Card key={option.name} className="k-pricing__card">
                <div className="k-pricing__plan-header">
                  <div className="k-pricing__plan-name"><KretopiaIcon name={option.icon} size={26} /><h3 className="text-lg font-semibold">{option.name}</h3></div>
                </div>
                <p className="text-sm font-semibold">{option.tagline}</p>
                <p className="text-sm leading-relaxed text-muted-foreground">{option.description}</p>
                <p className="k-pricing__enquiry-price">{option.price}</p>
                <h4 className="text-sm font-semibold">Designed around</h4>
                <ul className="k-pricing__features">{option.features.map(feature => <li key={feature}><KretopiaIcon name="check" size={16} /><span>{feature}</span></li>)}</ul>
                <div className="mt-auto space-y-3"><GlassCta to="/contact" className="w-full whitespace-normal">{option.ctaLabel}</GlassCta><p className="text-xs leading-relaxed text-muted-foreground">{option.footnote}</p></div>
              </Card>)}
            </div>
          </> : <div className="k-pricing__plans grid grid-cols-1 items-stretch gap-6 sm:grid-cols-2 xl:grid-cols-4">
            {plans.map(plan => {
              const copy = CREATIVE_COPY[plan.tier];
              const recurring = !plan.oneTime && plan.price > 0;
              const yearly = recurring && billingInterval === "yearly";
              const product = plan.tier === "pro" ? SUBSCRIPTION_PRODUCTS.pro : plan.tier === "creator_pro" ? SUBSCRIPTION_PRODUCTS.creator_pro : null;
              const savings = product ? product.price * 12 - product.yearlyPrice : 0;
              return <Card key={plan.tier} className={cn("k-pricing__card", plan.popular && "k-pricing__card--featured", plan.isFounder && "k-pricing__card--founder")}>
                  <div className="k-pricing__plan-header">
                    <div className="k-pricing__plan-name"><KretopiaIcon name={copy.icon} size={26} /><h3 className="text-lg font-semibold">{copy.name}</h3></div>
                    {plan.popular ? <Badge variant="secondary" className="k-pricing__popular-badge">Recommended</Badge> : null}
                  </div>
                  <div><p className="text-sm font-semibold">{copy.tagline}</p>{plan.isFounder && <p className="k-pricing__lifetime-label">One-time purchase · Lifetime Creator access</p>}</div>
                  <p className="text-sm leading-relaxed text-muted-foreground">{copy.description}</p>
                  <div className="k-pricing__price" aria-live="polite" aria-atomic="true">
                    <p key={plan.oneTime ? "founder" : `${plan.tier}-${billingInterval}`} className="k-pricing__price-change"><span className="k-pricing__amount">{money(yearly ? plan.price / 12 : plan.price, yearly ? 2 : 0)}</span><span className="ml-1 text-sm text-muted-foreground">{plan.oneTime ? "/ one-time" : recurring ? "/ month" : "/ Free"}</span></p>
                    <p className="k-pricing__billing">{plan.oneTime ? "Paid once. Not a subscription." : recurring ? (yearly ? `Billed yearly: ${money(plan.price)} a year` : "Billed monthly") : "No payment required"}</p>
                    {yearly && <><p className="mt-2 text-sm text-muted-foreground">Monthly equivalent of the yearly price</p><p className="mt-1 text-xs font-medium text-foreground">Save {money(savings)}/year compared with monthly billing</p></>}
                  </div>
                  <h4 className="text-sm font-semibold">What's included</h4>
                  <ul className="k-pricing__features">{copy.features.map(feature => <li key={feature}><KretopiaIcon name="check" size={16} /><span>{feature}</span></li>)}</ul>
                  <div className="mt-auto space-y-3">
                    {plan.popular
                      ? <GlassCtaButton className="w-full whitespace-normal" onClick={() => confirmPlan(plan)}>{copy.ctaLabel}</GlassCtaButton>
                      : <OutlineCtaButton className="w-full whitespace-normal" onClick={() => confirmPlan(plan)}>{copy.ctaLabel}</OutlineCtaButton>}
                    <p className="text-xs leading-relaxed text-muted-foreground">{copy.footnote}</p>
                  </div>
                </Card>;
            })}
          </div>}
        </section>
        {!company && <p className="k-pricing__disclosure">Prices are in US dollars. Yearly billing applies to Creator and Creator+ only; Spark is free and Founder is a one-time purchase. Subscriptions are billed by our payment provider, who handles tax and receipts. By subscribing you agree to the <Link className="underline underline-offset-2" to="/terms">Terms</Link> and the <Link className="underline underline-offset-2" to="/privacy">Privacy Policy</Link>.</p>}
        {!company && <section className="k-pricing__section k-pricing__comparison-section" aria-labelledby="pricing-compare-title">
          <SectionHead id="pricing-compare-title" tabIndex={-1} eyebrow="II — Compare" title="Compare plans" accent="at a glance." side="See how the tools, allowances and billing differ." />
          <OutlineCtaButton className="mt-6" icon={<KretopiaIcon name="chevron-down" size={16} className={cn("transition-transform motion-reduce:transition-none", compareOpen && "rotate-180")} />} aria-expanded={compareOpen} aria-controls="pricing-comparison" onClick={compareOpen ? () => setCompareOpen(false) : showComparison}>Compare All Plans</OutlineCtaButton>
          {compareOpen && <div id="pricing-comparison" className="k-pricing__comparison mt-8"><div className="overflow-x-auto rounded-[var(--radius-panel)] border border-border"><table><caption className="sr-only">Creative plans compared by product family: allowances, access and billing</caption><thead><tr><th scope="col">Included</th><th scope="col">Spark</th><th scope="col">Creator</th><th scope="col">Creator+</th><th scope="col">Founder</th></tr></thead>
            {COMPARISON_GROUPS.map(group => <tbody key={group.family}>
              <tr className="k-pricing__family"><th scope="colgroup" colSpan={5}>{group.family}</th></tr>
              {group.rows.map(([label, cells]) => <tr key={label}><th scope="row">{label}</th>{cells.map((cell, index) => <td key={index}>{cell}</td>)}</tr>)}
            </tbody>)}
            <tbody>
              <tr className="k-pricing__family"><th scope="colgroup" colSpan={5}>Billing</th></tr>
              <tr><th scope="row">Billing period</th>{plans.map(plan => <td key={plan.tier}>{plan.oneTime ? "One-time purchase" : plan.price === 0 ? "No payment required" : "Monthly or yearly"}</td>)}</tr>
              <tr><th scope="row">Price</th>{plans.map(plan => <td key={plan.tier}>{plan.oneTime ? `${money(plan.price)} one-time` : plan.price === 0 ? "Free" : billingInterval === "yearly" ? `${money(plan.price)} yearly (${money(plan.price / 12, 2)}/month equivalent)` : `${money(plan.price)}/month`}</td>)}</tr>
            </tbody>
          </table></div><p className="k-pricing__table-note">A dash means nothing further is listed for that plan on its card. Prices are in US dollars. The price row follows the billing period selected above.</p></div>}
        </section>}

        {company ? <section className="k-pricing__section" aria-labelledby="company-collaboration-title">
          <SectionHead id="company-collaboration-title" eyebrow="II — A clearer path to collaboration" title="From requirements" accent="to the right conversation." />
          <div className="k-pricing__company-steps mt-8 grid gap-6 md:grid-cols-3">
            {COMPANY_BENEFITS.map(([title, body], index) => <div className="k-pricing__step" key={title}>
              <span className="k-pricing__step-number">0{index + 1}</span>
              <h3 className="text-lg font-semibold">{title}</h3>
              <p className="mt-3 text-sm leading-relaxed text-muted-foreground">{body}</p>
            </div>)}
          </div>
        </section> : null}

        <section className="k-pricing__section" aria-labelledby="pricing-faq-title">
          <SectionHead id="pricing-faq-title" eyebrow={company ? "III — Questions" : "III — A little more clarity"} title="Frequently asked" accent="questions." />
          <Accordion key={viewMode} type="single" collapsible className="mt-6">
            {faqs.map(([question, answer], index) => <AccordionItem key={question} value={`pricing-faq-${index}`} className="k-pricing__faq-item"><AccordionPrimitive.Header><AccordionPrimitive.Trigger className="k-pricing__faq-trigger">{question}<KretopiaIcon name="chevron-down" size={18} /></AccordionPrimitive.Trigger></AccordionPrimitive.Header><AccordionContent className="max-w-3xl leading-relaxed text-muted-foreground">{answer}</AccordionContent></AccordionItem>)}
          </Accordion>
          <OutlineCtaButton className="mt-6" onClick={() => exploreAudience(company ? "creator" : "brand")}>{company ? "View Creator Plans" : "Explore Company Plans"}</OutlineCtaButton>
        </section>

        <ClosingCta
          lead={company ? "Every great project" : "Make room for"}
          phrases={company ? ["starts with people.", "needs a clear brief.", "grows with a team.", "deserves clarity."] : ["your next project.", "your next collaboration.", "your next opportunity.", "your next creative chapter."]}
          text={company ? "Discover the perspectives, experience, and creative talent that can bring your ideas to life." : "Start where you are. Choose the possibilities that support your creative work."}
          primary={{ label: company ? "Discuss Team Requirements" : "Get started free", to: company ? "/contact" : PRICING_SIGNUP }}
        />
      </StudioFeatureShell>


      <Dialog open={founderOpen} onOpenChange={setFounderOpen}>
        <DialogContent aria-describedby="founder-offer-description">
          <DialogHeader>
            <DialogTitle>Explore Founder Access</DialogTitle>
            <DialogDescription id="founder-offer-description">
              {CREATIVE_COPY.founder.description}
            </DialogDescription>
          </DialogHeader>

          <p className="text-2xl font-semibold">
            {money(SUBSCRIPTION_PRODUCTS.founder.price)} · one-time
          </p>

          <ul className="k-pricing__features">
            {CREATIVE_COPY.founder.features.map(feature =>
              <li key={feature}>
                <KretopiaIcon name="check" size={16} />
                <span>{feature}</span>
              </li>
            )}
          </ul>

          <p className="text-xs text-muted-foreground">
            Offer benefits and availability are subject to applicable terms.
          </p>

          <JoinCta to={PRICING_SIGNUP} />
        </DialogContent>
      </Dialog>
    </div>
  );
}
