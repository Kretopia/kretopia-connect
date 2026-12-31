import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { NEW_YEAR_AT, NEW_YEAR_STRIP_UNTIL } from "@/components/newyear/clock";
import { NewYearWait } from "@/components/newyear/NewYearWait";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { OutlineCtaButton } from "@/components/public/PublicCta";
import kreto from "@/assets/brand/newyear/kreto-new-year-clock.webp";
import poster from "@/assets/brand/newyear/kretopia-new-year-2027-poster.webp";
import "./NewYearCountdown.css";


/** The teaser is a plain file in public/videos: it is only requested once the dialog is open. */
const TEASER_URL = "/videos/kretopia-new-year-2027-teaser.mp4";

const pad = (n: number) => String(n).padStart(2, "0");

const parts = (ms: number) => {
  const total = Math.max(0, Math.floor(ms / 1000));
  return { days: Math.floor(total / 86400), hours: Math.floor((total % 86400) / 3600), minutes: Math.floor((total % 3600) / 60), seconds: total % 60 };
};

const plural = (n: number, unit: string) => `${n} ${unit}${n === 1 ? "" : "s"}`;

/** What a screen reader hears. It only changes when the minute does, so it is not read out every second. */
const spoken = (p: ReturnType<typeof parts>) =>
  [p.days && plural(p.days, "day"), (p.days || p.hours) && plural(p.hours, "hour"), plural(p.minutes + (p.days || p.hours ? 0 : 1), "minute")]
    .filter(Boolean)
    .join(", ");

/**
 * A slim strip at the top of Home: the time left until 2027, then "Happy New Year 2027". "Watch the teaser" opens the
 * 30 second film; the file is only requested once the dialog is open.
 */
export const NewYearCountdown = () => {
  const [now, setNow] = useState(() => Date.now());
  const [open, setOpen] = useState(false);
  const [waiting, setWaiting] = useState(false);

  useEffect(() => {
    if (Date.now() >= NEW_YEAR_STRIP_UNTIL) return;
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  if (now >= NEW_YEAR_STRIP_UNTIL) return null;

  const left = NEW_YEAR_AT - now;
  const arrived = left <= 0;
  const p = parts(left);

  return (
    <div className="kt-ny" data-state={arrived ? "arrived" : "counting"}>
      <div className="kt-ny__row">
        <img className="kt-ny__kreto" src={kreto} alt="" width={48} height={48} decoding="async" />
        {arrived ? (
          <p className="kt-ny__text">
            <span className="k-gradient-text">Happy New Year 2027.</span> Here is to the work ahead.
          </p>
        ) : (
          <p className="kt-ny__text" role="timer">
            <span className="kt-ny__lead">The New Year film starts in</span>{" "}
            <span aria-hidden="true" className="kt-ny__clock">
              {p.days > 0 && <>{p.days}d </>}
              {pad(p.hours)}h {pad(p.minutes)}m {pad(p.seconds)}s
            </span>
            <span className="sr-only">{spoken(p)}</span>
          </p>
        )}
        <OutlineCtaButton size="sm" type="button" icon={null} onClick={() => (arrived ? setOpen(true) : setWaiting(true))}>
          Watch the teaser
        </OutlineCtaButton>
        <Link to="/new-year" className="kt-ny__link">
          {arrived ? "Watch the New Year film" : "Full countdown"}
        </Link>
      </div>

      <NewYearWait open={waiting && !arrived} onOpenChange={setWaiting} left={Math.ceil(left / 1000)} year={2027} />

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-4xl gap-3 p-4 sm:p-6">
          <DialogTitle>Kretopia, 2027</DialogTitle>
          <DialogDescription>A 30 second New Year film: Kreto flies over the Earth, then 2027 and Find Your People.</DialogDescription>
          {open && (
            <video className="kt-ny__video" controls autoPlay playsInline preload="metadata" poster={poster} aria-label="Kretopia New Year 2027 film">
              <source src={TEASER_URL} type="video/mp4" />
            </video>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
};
