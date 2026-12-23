import type { ReactNode } from "react";
import { ChevronRight } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { BrandLogo } from "@/components/BrandLogo";
import { cn } from "@/lib/utils";

/** Every private-first screen is drawn on sample data for now, and says so. */
export function PreviewShell({ children, wide = false }: { children: ReactNode; wide?: boolean }) {
  return (
    <div className="min-h-screen bg-background px-4 py-6">
      <div className={cn("mx-auto flex w-full flex-col gap-4", wide ? "max-w-xl" : "max-w-md")}>
        <div className="flex justify-center"><BrandLogo size="sm" lockup /></div>
        <Alert>
          <AlertDescription className="text-xs">Preview with sample data. Names are fictional and nothing here is saved or sent.</AlertDescription>
        </Alert>
        {children}
        <p className="pt-2 text-center text-[10px] font-semibold uppercase tracking-[0.28em] text-muted-foreground/60">Kretopia · The verified record of creative work</p>
      </div>
    </div>
  );
}

export function Eyebrow({ children }: { children: ReactNode }) {
  return <p className="text-xs font-bold uppercase tracking-[0.14em] text-muted-foreground">{children}</p>;
}

/** A tappable row with an icon, a title, a hint and (optionally) a trailing label. 64px tall at least, so it is easy to hit. */
export function ActionRow({ icon, title, hint, trailing, onClick, expanded, disabled }: {
  icon: ReactNode; title: string; hint: string; trailing?: ReactNode; onClick: () => void; expanded?: boolean; disabled?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-expanded={expanded}
      className="flex min-h-16 w-full items-center gap-3 rounded-xl border border-border bg-card p-4 text-left transition-colors hover:border-foreground/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:opacity-60"
    >
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-border bg-muted" aria-hidden>{icon}</span>
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="text-base font-bold">{title}</span>
        <span className="text-xs text-muted-foreground">{hint}</span>
      </span>
      {trailing ?? <ChevronRight className="h-5 w-5 shrink-0 text-muted-foreground" aria-hidden />}
    </button>
  );
}

/** A quiet text link-button, 44px tall. */
export function TextAction({ children, onClick }: { children: ReactNode; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="inline-flex min-h-11 items-center text-sm font-semibold underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
      {children}
    </button>
  );
}

/** The badge a flagged credit wears: dashed, because it is under review (a PROPOSAL, see the document). */
export function DisputedBadge() {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-dashed border-border bg-muted/30 px-3 py-1 text-xs font-medium text-muted-foreground">
      Disputed · under review
    </span>
  );
}

export function TagRow({ tags }: { tags: string[] }) {
  if (!tags.length) return null;
  return (
    <ul className="flex flex-wrap gap-2" aria-label="Status and intent">
      {tags.map((t) => <li key={t} className="rounded-full border border-border bg-muted/30 px-3 py-1 text-xs font-medium text-muted-foreground">{t}</li>)}
    </ul>
  );
}
