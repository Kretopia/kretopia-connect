import { Link } from "react-router-dom";
import { ArrowRight } from "lucide-react";

import type { KretoSceneId } from "@/components/brand/kretoScenes";
import { KretoArt, useKretoPointer } from "./KretoArt";
import { cn } from "@/lib/utils";

/**
 * What the Radar says when there is nothing to show yet: Kreto in the form that fits the subject, floating and following the pointer, a
 * line in his voice and one way forward. The words are the Radar's own honest ones (nothing is promised that is not there).
 */
export function KretoEmpty({ scene, title, body, detail, to, cta, large = false, className }: {
  scene: KretoSceneId; title?: string; body: string; detail?: string; to?: string; cta?: string; large?: boolean; className?: string;
}) {
  const p = useKretoPointer<HTMLDivElement>();
  return (
    <div
      ref={p.ref}
      onPointerMove={p.onPointerMove}
      onPointerLeave={p.onPointerLeave}
      className={cn("k-kr-empty relative flex flex-wrap items-center gap-x-4 gap-y-3 overflow-hidden rounded-2xl border border-border bg-card p-3 sm:p-4", large && "min-h-[148px] sm:p-5", className)}
    >
      <span aria-hidden className="k-kr-scan pointer-events-none absolute inset-x-0 top-0 h-px" style={{ background: "linear-gradient(90deg, transparent, var(--k-g-2), transparent)" }} />
      <KretoArt scene={scene} className={cn("k-kr-float shrink-0 rounded-xl border border-border", large ? "h-24 w-28 sm:h-28 sm:w-36" : "h-16 w-20 sm:h-20 sm:w-28")} />
      <div className="min-w-[11rem] flex-1">
        {title ? <p className="font-mono text-[10px] font-bold uppercase tracking-[0.18em] text-muted-foreground">{title}</p> : null}
        <p className={cn("text-foreground", title ? "mt-1.5" : "", large ? "text-base font-semibold" : "text-sm font-medium")}>{body}</p>
        {detail ? <p className="mt-1 text-xs text-muted-foreground">{detail}</p> : null}
      </div>
      {to && cta ? (
        <Link to={to} className="inline-flex min-h-11 w-full shrink-0 items-center justify-center gap-1.5 rounded-full sm:w-auto border border-[hsl(var(--energy)/0.5)] bg-[hsl(var(--energy)/0.1)] px-3.5 text-[13px] font-semibold text-foreground transition-colors hover:bg-[hsl(var(--energy)/0.2)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[hsl(var(--energy)/0.6)]">
          {cta}<ArrowRight className="h-3.5 w-3.5" aria-hidden />
        </Link>
      ) : null}
    </div>
  );
}

export default KretoEmpty;
