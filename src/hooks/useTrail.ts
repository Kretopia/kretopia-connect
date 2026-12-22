import { useEffect, useRef, useState } from "react";
import { useReducedMotion } from "./useReducedMotion";

/** Lights a row of steps one after the other, once, when the row first comes into view. Reduced motion shows the finished trail. */
export const useTrail = (count: number, intervalMs = 1300) => {
  const reduced = useReducedMotion();
  const ref = useRef<HTMLDivElement>(null);
  const [step, setStep] = useState(-1);
  const complete = step === count - 1;
  useEffect(() => {
    const node = ref.current;
    if (!node || reduced || complete) return;
    if (typeof IntersectionObserver === "undefined") {
      setStep(count - 1);
      return;
    }
    let timer = 0;
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      observer.disconnect();
      let next = 0;
      setStep(0);
      timer = window.setInterval(() => {
        next += 1;
        setStep(next);
        if (next >= count - 1) window.clearInterval(timer);
      }, intervalMs);
    }, { threshold: 0.4 });
    observer.observe(node);
    return () => {
      observer.disconnect();
      window.clearInterval(timer);
    };
  }, [count, intervalMs, reduced, complete]);
  return { ref, step: reduced ? count - 1 : step };
};
