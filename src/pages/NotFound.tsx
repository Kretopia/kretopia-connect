import { BrandLogo } from "@/components/BrandLogo";
import { PageTransition } from "@/components/PageTransition";
import { SEO } from "@/components/SEO";
import { KretopiaIcon } from "@/components/pricing/KretopiaIcon";
import { GlassCta, OutlineCta } from "@/components/public/PublicCta";
import kreto from "@/assets/brand/kreto/kreto-uncertain.webp";
import "@/components/landing/kretopia/landing-sections.css";
import "@/components/landing/kretopia/public-tokens.css";
import "./NotFound.css";

const Arrow = () => <KretopiaIcon name="arrow-right" className="h-4 w-4 transition-transform group-hover:translate-x-0.5" aria-hidden />;

/** An address that is not a page. It says so and offers a way on, instead of sending people Home without a word.
 *  Its header is the logo alone (owner, 2026-12-31): NotFound.css puts the app's bars away while this page is open. */
const NotFound = () => (
  <PageTransition>
    <SEO title="Page not found | Kretopia" description="This page isn't here. Go to Home or contact the Kretopia team." noindex />
    <section className="kt k-public k-404" aria-labelledby="not-found-title">
      <header className="k-404__header"><BrandLogo size="lg" linkToHome /></header>
      <div className="k-404__body">
        <div className="k-404__sign" aria-hidden="true">
          <span className="k-404__digit k-404__digit--start">4</span>
          <img className="k-404__kreto" src={kreto} alt="" width={776} height={840} />
          <span className="k-404__digit k-404__digit--end">4</span>
        </div>
        <p className="landing-eyebrow">Error 404</p>
        <h1 className="kt-h1" id="not-found-title">
          This page isn't here.
          <br />
          <span className="k-gradient-text">Let's get you back.</span>
        </h1>
        <p className="kt-sub">The link may be out of date, or the address may have a typo.</p>
        <div className="kt-actions">
          <GlassCta to="/" icon={<Arrow />}>Go to Home</GlassCta>
          <OutlineCta to="/contact" icon={<Arrow />}>Contact</OutlineCta>
        </div>
      </div>
    </section>
  </PageTransition>
);

export default NotFound;
