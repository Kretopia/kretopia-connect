import { KretopiaIcon, type KretopiaIconName } from "@/components/pricing/KretopiaIcon";
import { BrandLogo } from "@/components/BrandLogo";
import { GlassCta } from "@/components/public/PublicCta";
import { KretoPerspectives } from "@/components/brand/kreto-perspectives/KretoPerspectives";
import { SectionHead } from "./SectionHead";

const PROMPTS: { icon: KretopiaIconName; name: string }[] = [
  { icon: "edit", name: "Draft a pitch" },
  { icon: "passport", name: "Improve my Passport" },
  { icon: "scout", name: "Find matching opportunities" },
  { icon: "send", name: "Prepare a follow-up" },
];

/** IV: Meet Kreto and preview the assistant. */
export const MeetKretoSection = () => (
  <section className="kt-sec" id="kreto" aria-labelledby="meet-kreto-title">
    <div className="kt-wrap">
      <div className="kt-sc-grid">
        <div>
          <SectionHead id="meet-kreto-title" eyebrow="IV — Meet Kreto" title="The Executive Producer" accent="for your creative career." />
          <p className="kt-sub">Your AI Executive Producer, helping you connect opportunities, prepare projects and move creative work forward.</p>
          <div className="kt-actions">
            <GlassCta to="/meet-kreto">Meet Kreto</GlassCta>
          </div>
        </div>
        <figure className="kt-kv">
          <div className="kt-kv-card">
            <div className="kt-kv-top" aria-hidden="true">
              <BrandLogo size="sm" lockup />
              <span className="kt-kv-tag">Kreto</span>
            </div>
            <KretoPerspectives variant="home" />
            <div aria-hidden="true">
              <p className="kt-kv-q">What should we work on?</p>
              <p className="kt-kv-s">Kreto drafts, searches and prepares. Anything that goes out waits for your approval.</p>
              <ul className="kt-kv-chips">
                {PROMPTS.map((prompt) => (
                  <li key={prompt.name}>
                    <KretopiaIcon name={prompt.icon} size={18} />
                    {prompt.name}
                  </li>
                ))}
              </ul>
              <div className="kt-kv-ask">
                <span>Ask Kreto anything…</span>
                <div className="kt-kv-tools">
                  <KretopiaIcon name="attachment" size={18} />
                  <span className="kt-kv-pill">Kreto Scout · Quick <KretopiaIcon name="chevron-down" size={14} /></span>
                  <span className="kt-kv-pill"><KretopiaIcon name="visibility" size={14} /> Auto <KretopiaIcon name="chevron-down" size={14} /></span>
                  <span className="kt-kv-send"><KretopiaIcon name="arrow-up" size={16} /></span>
                </div>
              </div>
            </div>
          </div>
        </figure>
      </div>
    </div>
  </section>
);
