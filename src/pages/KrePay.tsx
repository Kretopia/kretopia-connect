import type { CSSProperties } from "react";
import { FeaturePageHeader } from "@/components/public/PublicPageHeader";
import { PageTransition } from "@/components/PageTransition";
import { SEO } from "@/components/SEO";
import { ClosingCta } from "@/components/landing/kretopia/ClosingCta";
import { SectionHead } from "@/components/landing/kretopia/SectionHead";
import { KretopiaIcon, type KretopiaIconName } from "@/components/pricing/KretopiaIcon";
import { JOIN_LABEL, JoinCta, OutlineCta } from "@/components/public/PublicCta";
import { useTrail } from "@/hooks/useTrail";
import { useHashScroll } from "@/hooks/useHashScroll";
import { ROUTES } from "@/lib/routes";
import "@/components/landing/kretopia/landing-sections.css";
import "./KrePay.css";

interface Item {
  icon: KretopiaIconName;
  name: string;
  text: string;
}

const INTRO = "Create invoices, share payment links where available and keep your payment records organised around your creative work.";

// The same sample invoices appear in the tool previews, the workflow and the activity panel.
const OUTSTANDING = { name: "Creative direction", amount: "£1,250", status: "Awaiting payment" };
const CONFIRMED = { name: "Brand identity", amount: "£850", status: "Confirmed by provider", receipt: "Receipt available" };

const TOOLS = [
  { icon: "file", name: "Invoices", text: "Create invoices that identify your work and the amount due.",
    sample: { ...OUTSTANDING, kind: "Invoice", statusIcon: "timeline" } },
  { icon: "link", name: "Payment links", text: "Share supported payment links with your clients.",
    sample: { ...OUTSTANDING, kind: "Payment link", status: "Link shared", statusIcon: "send" } },
  { icon: "success", name: "Proofs of payment", text: "Keep relevant payment confirmations and supporting records where available.",
    sample: { ...CONFIRMED, kind: "Invoice", status: CONFIRMED.receipt, statusIcon: "success" } },
] as const;

const STEPS = [
  { icon: "edit", name: "Create", text: "Prepare an invoice or payment request.", status: "Created" },
  { icon: "send", name: "Share", text: "Send the relevant payment information to your client.", status: "Shared · awaiting payment" },
  { icon: "krepay", name: "Track payment", text: "Follow the available payment information and confirmation status.", status: CONFIRMED.status },
  { icon: "success", name: "Keep the proof", text: "Retain the relevant financial records.", status: CONFIRMED.receipt },
] as const;

const ACTIVITY = [
  {
    group: "Invoices",
    entries: [
      { ...OUTSTANDING, kind: "Invoice", icon: "timeline", extra: "Payment link shared" },
      { ...CONFIRMED, kind: "Invoice", icon: "success", extra: CONFIRMED.receipt },
      { name: "Sound design", kind: "Invoice", amount: "£420", status: "Payment reported", icon: "timeline", extra: "Awaiting provider confirmation" },
    ],
  },
  { group: "Expenses", entries: [{ name: "Studio rental", kind: "Expense", amount: "£120", status: "Recorded", icon: "file", extra: "Receipt available" }] },
] as const;

const PAYOUTS: Item[] = [
  { icon: "company", name: "Bank details", text: "Review or manage payout details where supported." },
  { icon: "krepay", name: "Card payments", text: "Use the available payment methods for your account." },
  { icon: "credits", name: "Fees", text: "Review applicable charges and payout information." },
];

const CONNECTED: Item[] = [
  { icon: "studio", name: "Studio", text: "Organise projects, collaborations, requirements and creative progress." },
  { icon: "krepay", name: "KrePay", text: "Organise invoices, payment requests and financial records." },
  { icon: "passport", name: "Creative Passport", text: "Present your professional identity, projects, roles and contributions." },
];

/** The public page for KrePay. The tool itself is in the app, behind sign-in. */
const KrePay = () => {
  useHashScroll();
  const trail = useTrail(STEPS.length);
  const invoiceStatus = STEPS[Math.max(trail.step, 0)].status;

  return (
    <PageTransition className="krepay-page">
      <SEO title="KrePay | Kretopia" description={INTRO} />
      <FeaturePageHeader
        eyebrow="KREPAY — CREATIVE PAYMENTS"
        title={<>Get paid for the work.<br /></>}
        accentTitle="Without the spreadsheet."
        subtitle={INTRO}
        editorial
        tabs={
          <div className="kt-actions">
            <JoinCta to="/auth?tab=signup&src=krepay" />
            <OutlineCta to="#how">See how it works</OutlineCta>
          </div>
        }
      />
      <div className="kt">
        <section className="kt-sec kt-after-hero" id="tools" aria-labelledby="tools-title">
          <div className="kt-wrap">
            <SectionHead id="tools-title" eyebrow="I — Get Paid" title="From invoice" accent="to proof of payment." side="Request payment, share the relevant payment information with your client and keep a clear record of what happens next." />
            <ul className="kt-kp-tools">
              {TOOLS.map((tool) => (
                <li key={tool.name}>
                  <KretopiaIcon name={tool.icon} className="kt-gi" />
                  <h3>{tool.name}</h3>
                  <p>{tool.text}</p>
                  <div className="kt-kp-mini" role="img" aria-label={`Sample ${tool.name.toLowerCase()}: ${tool.sample.name}, ${tool.sample.kind} · ${tool.sample.amount}, ${tool.sample.status}`}>
                    <div aria-hidden="true">
                      <strong>{tool.sample.name}</strong>
                      <span>{tool.sample.kind} · {tool.sample.amount}</span>
                    </div>
                    <span className="kt-kp-status" aria-hidden="true">
                      <KretopiaIcon name={tool.sample.statusIcon} /> {tool.sample.status}
                    </span>
                  </div>
                  <small className="kt-kp-sample">Sample data</small>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section className="kt-sec" id="how" aria-labelledby="how-title">
          <div className="kt-wrap">
            <SectionHead id="how-title" eyebrow="II — How It Works" title="Four steps." accent="One clear trail." />
            <div ref={trail.ref}>
              <ol className="kt-tl kt-tl--4 kt-tl--live" style={{ "--prog": trail.step < 0 ? 0 : trail.step / (STEPS.length - 1) } as CSSProperties}>
                {STEPS.map((step, index) => (
                  <li key={step.name} data-lit={index <= trail.step || undefined}>
                    <span className="kt-tl-ico" aria-hidden="true">
                      <KretopiaIcon name={step.icon} />
                    </span>
                    <div>
                      <strong>{step.name}</strong>
                      <p>{step.text}</p>
                    </div>
                  </li>
                ))}
              </ol>
              <div className="kt-kp-trail" role="img" aria-label={`Sample invoice for ${CONFIRMED.name}, ${CONFIRMED.amount}. ${invoiceStatus}.`}>
                <div aria-hidden="true">
                  <strong>{CONFIRMED.name}</strong>
                  <span>Illustrative invoice · {CONFIRMED.amount}</span>
                </div>
                <span className="kt-kp-status" aria-hidden="true">
                  <KretopiaIcon name={trail.step >= 2 ? "success" : "timeline"} /> {invoiceStatus}
                </span>
              </div>
              <p className="kt-kp-sample kt-kp-sample--c">Illustration only. Nothing is paid or recorded here.</p>
            </div>
          </div>
        </section>

        <section className="kt-sec" id="activity" aria-labelledby="activity-title">
          <div className="kt-wrap kt-kp-split">
            <div>
              <SectionHead id="activity-title" eyebrow="III — Activity" title="Know what is paid." accent="And what is not." />
              <p className="kt-sub">Keep track of invoices, expenses, outstanding amounts and available payment information in one organised space.</p>
            </div>
            <figure className="kt-kp-panel">
              <figcaption>
                <strong>KrePay</strong>
                <span>Sample data</span>
              </figcaption>
              <div className="kt-kp-owed">
                <div>
                  <span>{OUTSTANDING.status}</span>
                  <strong>{OUTSTANDING.amount}</strong>
                </div>
                <span className="kt-kp-new" aria-hidden="true">
                  <KretopiaIcon name="add" /> Create invoice
                </span>
              </div>
              {ACTIVITY.map((group) => (
                <div key={group.group} className="kt-kp-group">
                  <h3>{group.group}</h3>
                  <ul aria-label={group.group}>
                    {group.entries.map((entry) => (
                      <li key={entry.name}>
                        <span className="kt-kp-badge" aria-hidden="true"><KretopiaIcon name={entry.kind === "Expense" ? "credits" : "file"} /></span>
                        <div className="kt-kp-grow">
                          <strong>{entry.name}</strong>
                          <span>{entry.kind} · {entry.extra}</span>
                        </div>
                        <div>
                          <strong>{entry.amount}</strong>
                          <span className="kt-kp-status">
                            <KretopiaIcon name={entry.icon} /> {entry.status}
                          </span>
                        </div>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
              <p>A reported payment awaits confirmation from the provider. A payment confirmation or receipt does not confirm a payout.</p>
            </figure>
          </div>
        </section>

        <section className="kt-sec" id="payouts" aria-labelledby="payouts-title">
          <div className="kt-wrap kt-kp-split">
            <figure className="kt-kp-panel">
              <figcaption>
                <strong>Payment preferences</strong>
                <span>Sample view</span>
              </figcaption>
              <ul aria-label="Payment preferences">
                {PAYOUTS.map((item) => (
                  <li key={item.name}>
                    <div className="kt-kp-pref">
                      <KretopiaIcon name={item.icon} className="kt-gi" />
                      <div>
                        <strong>{item.name}</strong>
                        <span>{item.text}</span>
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
              <p>Illustrative preview. Availability, fees and payout details are shown in KrePay.</p>
            </figure>
            <div>
              <SectionHead id="payouts-title" eyebrow="IV — Payouts and Fees" title="Your work." accent="Your payment preferences." />
              <p className="kt-sub">Review the payment methods, payout information and applicable fees available for your account.</p>
              <p className="kt-kp-note">Stripe processes card payments. Kretopia does not hold or guarantee payments.</p>
            </div>
          </div>
        </section>

        <section className="kt-sec" id="continuity" aria-labelledby="continuity-title">
          <div className="kt-wrap">
            <SectionHead
              id="continuity-title"
              eyebrow="V — Creative Work"
              title="Three tools."
              accent="One creative account."
              side="Studio, KrePay and your Creative Passport each have their own role within your creative journey."
            />
            <ul className="kt-kp-tools kt-kp-tools--compact">
              {CONNECTED.map((item) => (
                <li key={item.name}>
                  <KretopiaIcon name={item.icon} className="kt-gi" />
                  <h3>{item.name}</h3>
                  <p>{item.text}</p>
                </li>
              ))}
            </ul>
            <p className="kt-kp-note">Payment does not independently verify a professional contribution or change its confirmation status in your Creative Passport.</p>
          </div>
        </section>

        <ClosingCta
          lead="Keep your creative payments"
          phrases={["organised.", "documented.", "easy to track."]}
          text="Create invoices, share available payment links and organise your creative payment records from your Kretopia account."
          primary={{ label: JOIN_LABEL, to: "/auth?tab=signup&src=krepay" }}
          secondary={{ label: "Open KrePay", to: ROUTES.krepay }}
        />
      </div>
    </PageTransition>
  );
};

export default KrePay;
