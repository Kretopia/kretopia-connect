import { useRef, type PointerEvent, type ReactNode } from "react";

import { KretoScene } from "@/components/brand/KretoScene";
import type { KretoSceneId } from "@/components/brand/kretoScenes";
import { cn } from "@/lib/utils";

/**
 * Kreto in one of his forms (a scene), made to react: it drifts toward a mouse pointer and scales a little (never on touch, flat under
 * reduced motion; see `.k-kr-*` in index.css). The wrapper reports the pointer as two CSS variables on itself, so nothing re-renders.
 */
export function useKretoPointer<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const onPointerMove = (e: PointerEvent<T>) => {
    if (e.pointerType !== "mouse") return;
    const el = ref.current;
    if (!el) return;
    const b = el.getBoundingClientRect();
    el.style.setProperty("--px", String(((e.clientX - b.left) / b.width - 0.5) * 2));
    el.style.setProperty("--py", String(((e.clientY - b.top) / b.height - 0.5) * 2));
  };
  const onPointerLeave = () => { ref.current?.style.removeProperty("--px"); ref.current?.style.removeProperty("--py"); };
  return { ref, onPointerMove, onPointerLeave };
}

export function KretoArt({ scene, className, children }: { scene: KretoSceneId; className?: string; children?: ReactNode }) {
  return (
    <div aria-hidden className={cn("k-kr-art-wrap relative overflow-hidden", className)}>
      <KretoScene scene={scene} size="thumb" className="k-kr-art h-full w-full" />
      {children}
    </div>
  );
}

export default KretoArt;
