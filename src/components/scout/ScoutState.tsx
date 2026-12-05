import type { ReactNode } from "react";

import { KretoScene, type KretoSceneId } from "@/components/brand/KretoScene";
import { Skeleton } from "@/components/ui/skeleton";

/**
 * What Scout says when there is nothing to show: Kreto's illustration, one plain sentence of what happened, and at most one way forward.
 * Used for a failed read, an empty catalog and a search that matched nothing, so the three look and read the same everywhere.
 */
export function ScoutState({ scene, title, children, action, role, testId }: { scene: KretoSceneId; title: string; children?: ReactNode; action?: ReactNode; role?: "alert" | "status"; testId?: string }) {
  return (
    <div role={role} data-testid={testId} className="flex flex-col items-center gap-4 rounded-2xl border border-border bg-card p-5 text-center sm:flex-row sm:text-left">
      <KretoScene scene={scene} size="thumb" className="h-24 w-40 shrink-0 rounded-xl border border-border" />
      <div className="min-w-0 flex-1 space-y-1">
        <p className="text-sm font-bold text-foreground">{title}</p>
        {children ? <p className="text-sm text-muted-foreground">{children}</p> : null}
        {action ? <div className="pt-2">{action}</div> : null}
      </div>
    </div>
  );
}

/** The shape of three cards while the list loads, so the page does not jump when they arrive. Announced once, not per card. */
export function ScoutCardSkeletons({ label }: { label: string }) {
  return (
    <div role="status" aria-label={label} aria-busy="true" className="flex gap-3 overflow-hidden">
      {[0, 1, 2].map((i) => (
        <div key={i} aria-hidden className="w-[min(82vw,320px)] shrink-0 space-y-3 rounded-2xl border border-border bg-card p-4">
          <Skeleton className="aspect-[16/9] w-full rounded-xl" />
          <Skeleton className="h-5 w-4/5" />
          <Skeleton className="h-3 w-1/2" />
          <div className="flex gap-2"><Skeleton className="h-5 w-16 rounded-full" /><Skeleton className="h-5 w-20 rounded-full" /></div>
          <Skeleton className="h-9 w-full rounded-lg" />
        </div>
      ))}
    </div>
  );
}
