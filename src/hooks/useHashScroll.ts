import { useEffect } from "react";
import { useLocation } from "react-router-dom";

/** Brings the section named in the address into view, also when the same link is followed again. */
export const useHashScroll = () => {
  const { hash, key } = useLocation();

  useEffect(() => {
    if (!hash) return;
    const frame = window.requestAnimationFrame(() => {
      document.getElementById(hash.slice(1))?.scrollIntoView({ block: "start" });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [hash, key]);
};
