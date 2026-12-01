import { useEffect, useState } from "react";

/** A number that counts up to its value over about 700 ms with an ease-out (not at all under reduced motion, or when `active` is false). */
export function useCountUp(value: number, reduced: boolean, active = true): number {
  const [shown, setShown] = useState(reduced || !active ? value : 0);
  useEffect(() => {
    if (reduced || !active) { setShown(value); return; }
    let raf = 0;
    const t0 = performance.now();
    const tick = (now: number) => {
      const p = Math.min(1, (now - t0) / 700);
      setShown(Math.round(value * (1 - Math.pow(1 - p, 3))));
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value, reduced, active]);
  return shown;
}

export default useCountUp;
