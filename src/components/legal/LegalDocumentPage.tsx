import "./LegalDocumentPage.css";
import { useEffect, useState, type MouseEvent, type ReactNode } from "react";
import { useLocation } from "react-router-dom";

import { SEO } from "@/components/SEO";
import { KretoScene } from "@/components/brand/KretoScene";
import type { KretoSceneId } from "@/components/brand/kretoScenes";
import { FeaturePageHeader } from "@/components/features/FeaturePageHeader";
import { StudioFeatureShell } from "@/components/studio-reference/StudioFeatureShell";
import { OutlineCta } from "@/components/ui/glass-cta";
import { WrappedShell } from "@/components/wrapped/WrappedShell";
import { WrappedStatus } from "@/components/wrapped/WrappedStatus";
import type { LegalBlock, LegalDocument, LegalPart } from "@/content/legal/types";
import { cn } from "@/lib/utils";

const LEGAL_PAGES = [
  { to: "/terms", label: "Terms", slug: "terms" },
  { to: "/privacy", label: "Privacy", slug: "privacy" },
  { to: "/community-guidelines", label: "Community", slug: "community" },
] as const;

const prefersReducedMotion = () => typeof window !== "undefined" && !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

function scrollToSection(id: string, updateUrl: boolean) {
  const target = document.getElementById(id);
  if (!target) return;
  target.focus({ preventScroll: true });
  target.scrollIntoView({ behavior: prefersReducedMotion() ? "auto" : "smooth", block: "start" });
  if (updateUrl) window.history.replaceState(window.history.state, "", `#${id}`);
}

const Parts = ({ parts }: { parts: LegalPart[] }) => (
  <>
    {parts.map((part, i) =>
      typeof part === "string" ? (
        <span key={i}>{part}</span>
      ) : (
        <strong key={i} className="font-semibold text-foreground">
          {part.strong}
        </strong>
      ),
    )}
  </>
);

const Block = ({ block }: { block: LegalBlock }) => {
  if (block.type === "p") {
    return (
      <p>
        <Parts parts={block.content} />
      </p>
    );
  }
  if (block.type === "ul") {
    return (
      <ul className="list-disc space-y-1.5 pl-5 marker:text-muted-foreground/60">
        {block.items.map((item, i) => (
          <li key={i}>
            <Parts parts={item} />
          </li>
        ))}
      </ul>
    );
  }
  return (
    <div className="rounded-r-xl border-l-2 border-foreground/50 bg-muted/40 px-4 py-3">
      <p className="font-semibold text-foreground">{block.cap}</p>
      <p>{block.text}</p>
    </div>
  );
};

interface LegalDocumentPageProps {
  doc: LegalDocument;
  /** The Kreto scene beside the panel title. */
  scene: KretoSceneId;
  /** Optional action under the sections (Privacy: "Cookie settings"). */
  after?: ReactNode;
}

/**
 * A legal document on the frame every public Kretopia page wears (About, Events): the shared
 * cinematic header, the Studio body width and one Wrapped panel. The text comes from `doc` untouched; this
 * only lays it out: an index of its sections, then each section as a numbered row, then the three legal pages.
 */

export function LegalDocumentPage({ doc, scene, after }: LegalDocumentPageProps) {
  const { hash } = useLocation();
  const [current, setCurrent] = useState(hash.slice(1));

  // A link that arrives with #s05 lands on that section once the page is laid out.
  useEffect(() => {
    const id = hash.replace(/^#/, "");
    setCurrent(id);
    if (!id) return;
    const frame = requestAnimationFrame(() => scrollToSection(id, false));
    return () => cancelAnimationFrame(frame);
  }, [hash]);

  const onIndexClick = (event: MouseEvent<HTMLAnchorElement>, id: string) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    setCurrent(id);
    scrollToSection(id, true);
  };

  return (
    <div className="min-h-screen bg-background">
      <SEO title={`${doc.name} — Kretopia`} description={doc.seoDescription} />
      <FeaturePageHeader eyebrow={doc.name} title={doc.title} accentTitle={doc.accentTitle} subtitle={doc.subtitle} />

      <StudioFeatureShell>
        <WrappedShell
          titleId={`${doc.slug}-title`}
          eyebrow={`Kretopia · ${doc.name}`}
          title={
            <>
              {doc.panelHeading.before}
              <span className="k-gradient-text">{doc.panelHeading.accent}</span>
            </>
          }
          status={<WrappedStatus active={false} label={doc.updated} />}
          aside={<KretoScene scene={scene} size="thumb" className="hidden h-16 w-32 shrink-0 rounded-xl border border-border sm:block" />}
        >
          <div className="legal-reader">
            <nav className="legal-index" id="contents" tabIndex={-1} aria-label={`${doc.name}: sections`}>
              <label htmlFor="legal-jump">Contents</label>
              <select id="legal-jump" value={current === "contents" ? "" : current} onChange={(e) => {
                setCurrent(e.target.value);
                scrollToSection(e.target.value, true);
              }}>
                <option value="" disabled>Choose a section</option>
                {doc.sections.map((section) => <option key={section.id} value={section.id}>{section.title}</option>)}
              </select>
              <ol>
                {doc.sections.map((section) => (
                  <li key={section.id}>
                    <a href={`#${section.id}`} onClick={(event) => onIndexClick(event, section.id)}
                      aria-current={current === section.id ? "location" : undefined}>
                      <span>{section.num}</span>{section.title}
                    </a>
                  </li>
                ))}
              </ol>
            </nav>
            <div className="legal-body">
            {doc.sections.map((section) => (
              <section
                key={section.id}
                id={section.id}
                tabIndex={-1}
                aria-labelledby={`${section.id}-title`}
                className="legal-topic"
              >
                <header>
                  <p className="landing-eyebrow">{section.num}</p>
                  <h3 id={`${section.id}-title`} className="mt-2 text-lg font-semibold leading-snug text-foreground">
                    {section.title}
                  </h3>
                </header>
                <div className="space-y-4 leading-relaxed text-foreground">
                  {section.blocks.map((block, i) => (
                    <Block key={i} block={block} />
                  ))}
                </div>
                <a className="legal-return" href="#contents" onClick={(e) => onIndexClick(e, "contents")}>Back to contents</a>
              </section>
            ))}
          </div>

          </div>

          {after}

          <div className="space-y-4 text-center">
            <p className="landing-eyebrow">{doc.closing.eyebrow}</p>
            <h3 className="text-xl font-semibold leading-tight text-foreground sm:text-2xl">
              {doc.closing.heading.before}
              <span className="k-gradient-text">{doc.closing.heading.accent}</span>
            </h3>
            <div className="mx-auto grid max-w-md grid-cols-1 gap-3 sm:grid-cols-3">
              {LEGAL_PAGES.map((page) => (
                <OutlineCta
                  key={page.slug}
                  to={page.to}
                  size="sm"
                  aria-current={page.slug === doc.slug ? "page" : undefined}
                  className={cn("min-h-11 w-full", page.slug === doc.slug && "bg-muted/50")}
                >
                  {page.label}
                </OutlineCta>
              ))}
            </div>
          </div>
        </WrappedShell>
      </StudioFeatureShell>
    </div>
  );
}

export default LegalDocumentPage;
