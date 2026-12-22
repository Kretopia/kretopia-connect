import card from "@/assets/brand/photos/krepay-card.webp";
import { BrandLogo } from "@/components/BrandLogo";
import { GlassCta } from "@/components/public/PublicCta";
import { KretopiaIcon, type KretopiaIconName } from "@/components/pricing/KretopiaIcon";
import { SectionHead } from "./SectionHead";

const STEPS: { icon: KretopiaIconName; name: string; text: string }[] = [
  { icon: "file", name: "Create an invoice", text: "For the work you did" },
  { icon: "send", name: "Share it", text: "By invoice or payment link" },
  { icon: "krepay", name: "Get paid", text: "Through an available payment method" },
  { icon: "success", name: "Keep the proof", text: "A receipt you can share" },
];

/** Invented figures, labelled as sample data in the preview. A status is an icon and a word, never colour alone. */
const ACTIVITY: { name: string; amount: string; status: string; icon: KretopiaIconName }[] = [
  { name: "Creative direction", amount: "£1,250", status: "Awaiting payment", icon: "timeline" },
  { name: "Brand identity", amount: "£850", status: "Paid", icon: "success" },
  { name: "Sound design", amount: "£420", status: "Paid", icon: "success" },
];

/** The KrePay screen as a small illustrative preview. Sample data only; compact leaves out the decorative card. */
export const KrePayPreview = ({ compact = false }: { compact?: boolean }) => (
  <div className="kt-kv-card" role="img" aria-label="Preview of KrePay with sample data: an amount owed, a Create invoice action and three invoices with their payment status">
    <div className="kt-kv-top" aria-hidden="true">
      <BrandLogo size="sm" lockup />
      <span className="kt-kv-tag">KrePay</span>
    </div>
    {!compact && (
      <div className="kt-kv-hero" aria-hidden="true">
        <img className="kt-kp-card" src={card} alt="" width={720} height={480} loading="lazy" decoding="async" />
      </div>
    )}
    <div className="kt-kp-body" aria-hidden="true">
      <div className="kt-kp-owed">
        <div>
          <p className="kt-kp-label">Awaiting payment · sample</p>
          <p className="kt-kp-sum">£1,250</p>
        </div>
        <span className="kt-kp-btn">
          <KretopiaIcon name="file" size={16} /> Create invoice
        </span>
      </div>
      {ACTIVITY.map((row) => (
        <div className="kt-kp-row" key={row.name}>
          <span className="kt-kp-grow kt-kp-strong">{row.name}</span>
          <span className="kt-kp-amt">{row.amount}</span>
          <span className="kt-kp-st">
            <KretopiaIcon name={row.icon} size={14} /> {row.status}
          </span>
        </div>
      ))}
    </div>
  </div>
);

/** III: what KrePay does, as a compact preview of the tool, then the six things it covers. The preview shows no amounts. */
export const KrePaySection = () => (
  <section className="kt-sec" id="krepay" aria-labelledby="krepay-title">
    <div className="kt-wrap">
      <div className="kt-sc-grid">
        <div>
          <SectionHead id="krepay-title" eyebrow="III — KrePay" title="Get paid for the work." accent="Without the spreadsheet." />
          <p className="kt-sub">Create invoices and keep your payment records connected to your creative work.</p>
          <div className="kt-actions">
            <GlassCta to="/meet-krepay">Explore KrePay</GlassCta>
          </div>
        </div>
        <figure className="kt-kv">
          <KrePayPreview />
        </figure>
      </div>
      <ol className="kt-tl kt-tl--4" aria-label="How KrePay works">
        {STEPS.map((step) => (
          <li key={step.name}>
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
    </div>
  </section>
);
