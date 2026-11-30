import { lazy, Suspense } from "react";

import { useInView } from "@/hooks/useInView";
import { useReducedMotion } from "@/hooks/useReducedMotion";
import { cn } from "@/lib/utils";

const KretoCoreCanvas = lazy(() => import("./KretoCoreCanvas"));

/** Static stand-in: the same orb as layered gradients and rings in SVG. Used while the canvas loads and wherever motion is unwelcome. */
export function KretoCoreStatic({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 200 200" role="img" aria-label="Kreto, a holographic core with orbiting rings" className={className}>
      <defs>
        <radialGradient id="kc-bloom" cx="50%" cy="50%" r="50%">
          <stop offset="0" stopColor="var(--k-g-2)" stopOpacity="0.5" />
          <stop offset="0.55" stopColor="var(--k-g-1)" stopOpacity="0.18" />
          <stop offset="1" stopColor="var(--k-g-1)" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="kc-orb" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="var(--k-g-1)" />
          <stop offset="0.5" stopColor="var(--k-g-2)" />
          <stop offset="1" stopColor="var(--k-g-4)" />
        </linearGradient>
      </defs>
      <circle cx="100" cy="100" r="98" fill="url(#kc-bloom)" />
      <circle cx="100" cy="100" r="52" fill="url(#kc-orb)" opacity="0.85" />
      <ellipse cx="100" cy="100" rx="70" ry="22" fill="none" stroke="var(--k-g-2)" strokeOpacity="0.55" transform="rotate(66 100 100)" />
      <ellipse cx="100" cy="100" rx="80" ry="26" fill="none" stroke="var(--k-g-3)" strokeOpacity="0.5" transform="rotate(-32 100 100)" />
      <ellipse cx="100" cy="100" rx="90" ry="30" fill="none" stroke="var(--k-g-4)" strokeOpacity="0.45" transform="rotate(6 100 100)" />
    </svg>
  );
}

/** Save-data, a very small device or reduced motion: no animation is started at all. */
function lowEnd(): boolean {
  if (typeof navigator === "undefined") return true;
  const n = navigator as Navigator & { connection?: { saveData?: boolean }; deviceMemory?: number };
  return !!n.connection?.saveData || (n.deviceMemory !== undefined && n.deviceMemory <= 2) || (n.hardwareConcurrency !== undefined && n.hardwareConcurrency <= 2);
}

/**
 * The Kreto "AI core" hero. The animated canvas is a separate chunk, fetched only once this is near the screen, and only on a device that
 * can take it; everywhere else the static SVG is the whole experience.
 */
export function KretoCore({ className }: { className?: string }) {
  const reduced = useReducedMotion();
  const [ref, near] = useInView<HTMLDivElement>("200px");
  const still = reduced || lowEnd();
  return (
    <div ref={ref} className={cn("relative", className)}>
      {still || !near ? (
        <KretoCoreStatic className="h-full w-full" />
      ) : (
        <Suspense fallback={<KretoCoreStatic className="h-full w-full" />}>
          <KretoCoreCanvas className="h-full w-full cursor-crosshair" />
        </Suspense>
      )}
    </div>
  );
}

export default KretoCore;
