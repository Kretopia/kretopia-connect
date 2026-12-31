import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { KretopiaIcon } from "@/components/pricing/KretopiaIcon";
import { SEO } from "@/components/SEO";
import { OutlineCtaButton } from "@/components/public/PublicCta";
import { clockParts, FILM_YEAR, newYearClock } from "@/components/newyear/clock";
import { NewYearWait } from "@/components/newyear/NewYearWait";
import { createFireworks, type Fireworks } from "@/components/newyear/fireworks";
import earth from "@/assets/brand/photos/hero-earth.webp";
import filmPoster from "@/assets/brand/newyear/kretopia-new-year-2027-poster.webp";
import "@/components/landing/kretopia/landing-sections.css";
import "./NewYear.css";

/** The film is a plain file in public/videos, so the build stays light and it is only requested when wanted. */
const filmUrl = "/videos/kretopia-new-year-2027-film.mp4";

type FilmMode = "live" | "preview";
interface FilmNotice {
  text: string;
  action: string;
}

/** The film is only fetched in the last ten minutes, or once it is wanted: the page itself stays light. */
const WARM_SECONDS = 600;
const UNITS = ["Days", "Hours", "Minutes", "Seconds"] as const;

/** Each digit has its own fixed cell: the digits of the brand typeface do not share one width. */
const Digits = ({ value }: { value: number }) => (
  <span className="kt-nyp__number">
    {Array.from(String(value).padStart(2, "0"), (digit, i) => (
      <span key={i}>{digit}</span>
    ))}
  </span>
);

/**
 * The New Year page: a live countdown to local midnight, fireworks behind it, and, once 2027 begins, the Happy New Year 2027
 * film over the whole window (muted at first: browsers only allow sound after a click). Everything is read in the visitor's own
 * time zone. The site header and footer come from App.
 */
const NewYear = () => {
  const reduced = useMemo(() => typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches, []);
  const [now, setNow] = useState(() => Date.now());
  const [previewing, setPreviewing] = useState(false);
  const [waiting, setWaiting] = useState(false);
  const [filmMode, setFilmMode] = useState<FilmMode | null>(null);
  const [notice, setNotice] = useState<FilmNotice | null>(null);
  const [muted, setMuted] = useState(true);
  const [motionOff, setMotionOff] = useState(reduced);
  const [fullscreenOn, setFullscreenOn] = useState(false);

  const sky = useRef<Fireworks | null>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const backButton = useRef<HTMLButtonElement>(null);
  const replayButton = useRef<HTMLButtonElement>(null);
  const playedLive = useRef<number | null>(null);
  const attempt = useRef(0);
  const modeRef = useRef<FilmMode | null>(null);

  // The clock re-reads wall time on every tick, so a sleeping tab never drifts.
  useEffect(() => {
    let timeout = 0;
    const tick = () => {
      window.clearTimeout(timeout);
      setNow(Date.now());
      timeout = window.setTimeout(tick, 1000 - (Date.now() % 1000));
    };
    const onVisible = () => (document.hidden ? window.clearTimeout(timeout) : tick());
    tick();
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("pageshow", tick);
    return () => {
      window.clearTimeout(timeout);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("pageshow", tick);
    };
  }, []);

  const { year, newYearsDay, left } = newYearClock(now);
  const celebrating = previewing || newYearsDay;
  const warm = left <= WARM_SECONDS || celebrating || filmMode !== null;

  // The fireworks.
  useEffect(() => {
    if (!canvas.current) return;
    const fireworks = createFireworks(canvas.current, false);
    sky.current = fireworks;
    const redraw = new MutationObserver(() => fireworks.draw());
    redraw.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
    return () => {
      redraw.disconnect();
      fireworks.destroy();
      sky.current = null;
    };
  }, []);
  useEffect(() => {
    sky.current?.pause(motionOff || filmMode !== null);
  }, [motionOff, filmMode]);
  useEffect(() => {
    sky.current?.celebrate(celebrating);
  }, [celebrating]);

  useEffect(() => {
    modeRef.current = filmMode;
  }, [filmMode]);

  useEffect(() => {
    if (newYearsDay) {
      setPreviewing(false);
      setWaiting(false);
    }
  }, [newYearsDay]);

  // For the team only: /new-year?preview plays the midnight film now. Nothing on the page links to it.
  useEffect(() => {
    if (new URLSearchParams(window.location.search).has("preview")) setPreviewing(true);
  }, []);

  const play = useCallback(() => {
    const film = video.current;
    if (!film) return;
    const mine = ++attempt.current;
    setNotice(null);
    if (film.error) {
      setNotice({ text: "The New Year film could not be loaded.", action: "Try again" });
      return;
    }
    // Muted playback is allowed by most browsers without a click; sound is a deliberate opt-in.
    const started = film.play() as Promise<void> | undefined;
    started?.catch((error: Error) => {
      if (mine !== attempt.current) return;
      setNotice({
        text: error.name === "NotAllowedError" ? "Your browser needs a click to start the film." : "The film could not start automatically.",
        action: "Play film",
      });
    });
  }, []);

  const closeFilm = useCallback((restoreFocus: boolean) => {
    const mode = modeRef.current;
    if (!mode) return;
    attempt.current++;
    video.current?.pause();
    if (mode === "preview") setPreviewing(false);
    setFilmMode(null);
    setNotice(null);
    if (restoreFocus) window.setTimeout(() => replayButton.current?.focus({ preventScroll: true }), 0);
  }, []);

  // The film opens from here; `play` runs once the layer and its source are in the page.
  useEffect(() => {
    if (newYearsDay && year === FILM_YEAR && playedLive.current !== year) {
      // One real launch per visit. If midnight arrives during a preview, the real celebration restarts.
      playedLive.current = year;
      setFilmMode("live");
    } else if (previewing && year === FILM_YEAR && filmMode === null) {
      setFilmMode("preview");
    } else if (!celebrating && filmMode !== null) {
      closeFilm(false);
    }
  }, [newYearsDay, year, previewing, celebrating, filmMode, closeFilm]);

  useEffect(() => {
    if (!filmMode) return;
    const film = video.current;
    if (film) {
      film.pause();
      film.muted = true;
      try {
        film.currentTime = 0;
      } catch {
        /* The metadata is still loading; the film starts from the top anyway. */
      }
    }
    setMuted(true);
    backButton.current?.focus({ preventScroll: true });
    play();
  }, [filmMode, play]);

  // While the film is open the page behind it cannot be reached, by mouse, keyboard or screen reader.
  useEffect(() => {
    if (!filmMode) return;
    const app = document.getElementById("root");
    app?.setAttribute("inert", "");
    document.documentElement.classList.add("kt-nyf-open");
    return () => {
      app?.removeAttribute("inert");
      document.documentElement.classList.remove("kt-nyf-open");
    };
  }, [filmMode]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      if (filmMode) closeFilm(true);
      else if (previewing) setPreviewing(false);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [filmMode, previewing, closeFilm]);

  useEffect(() => {
    const onChange = () => setFullscreenOn(Boolean(document.fullscreenElement));
    document.addEventListener("fullscreenchange", onChange);
    return () => document.removeEventListener("fullscreenchange", onChange);
  }, []);

  const toggleFullscreen = async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    } catch {
      /* Full screen is not available here: the page works the same. */
    }
  };

  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const minutes = -new Date(now).getTimezoneOffset();
  const offset = `UTC${minutes < 0 ? "−" : "+"}${Math.floor(Math.abs(minutes) / 60)}${Math.abs(minutes) % 60 ? ":" + String(Math.abs(minutes) % 60).padStart(2, "0") : ""}`;
  const place = zone?.includes("/") && !zone.startsWith("Etc/") ? zone.split("/").pop()!.replace(/_/g, " ") : "Local time";

  const values = clockParts(left);
  const heading = celebrating ? "Happy New Year" : "Countdown to";
  const title = `${celebrating ? "Happy New Year" : "Countdown to"} ${year}`;

  const layer = (
    <div
      className="kt dark kt-nyf"
      role="dialog"
      aria-modal="true"
      aria-label="Kretopia New Year 2027 film"
      hidden={filmMode === null}
    >
      <video
        ref={video}
        className="kt-nyf__video"
        src={warm ? filmUrl : undefined}
        poster={filmPoster}
        muted={muted}
        controls
        playsInline
        preload="auto"
        aria-label="Happy New Year 2027, Kretopia"
        onVolumeChange={(event) => setMuted(event.currentTarget.muted)}
        onPlaying={() => setNotice(null)}
        onError={() => filmMode && setNotice({ text: "The New Year film could not be loaded.", action: "Try again" })}
        onEnded={() => filmMode && setNotice({ text: "Happy New Year 2027!", action: "Replay film" })}
      />
      <div className="kt-nyf__bar">
        <OutlineCtaButton ref={backButton} size="md" icon={<KretopiaIcon name="arrow-left" size={20} />} onClick={() => closeFilm(true)}>
          {filmMode === "preview" ? "Back to countdown" : "Back to celebration"}
        </OutlineCtaButton>
        <OutlineCtaButton
          size="md"
          icon={null}
          aria-pressed={!muted}
          onClick={() => {
            const film = video.current;
            if (!film) return;
            film.muted = !film.muted;
            setMuted(film.muted);
            if (film.paused && !film.ended) play();
          }}
        >
          {muted ? "Enable sound" : "Mute sound"}
        </OutlineCtaButton>
      </div>
      {notice && (
        <div className="kt-nyf__notice">
          <p role="status">{notice.text}</p>
          <OutlineCtaButton
            size="md"
            icon={null}
            onClick={() => {
              const film = video.current;
              if (!film) return;
              if (film.error) film.load();
              if (film.ended) film.currentTime = 0;
              play();
            }}
          >
            {notice.action}
          </OutlineCtaButton>
        </div>
      )}
    </div>
  );

  return (
    <section className="kt kt-nyp" data-celebrating={celebrating || undefined} aria-labelledby="new-year-title">
      <SEO
        title={`${title} · Kretopia`}
        description="The countdown to the New Year, in your own time zone, and Kretopia's Happy New Year 2027 film at midnight."
      />
      <div className="kt-nyp__scene" aria-hidden="true">
        <img className="kt-nyp__planet" src={earth} alt="" width={1672} height={941} decoding="async" />
        <canvas ref={canvas} className="kt-nyp__sky" />
      </div>

      <div className="kt-nyp__controls">
        <OutlineCtaButton
          size="sm"
          className="h-11 w-11 !p-0"
          icon={<KretopiaIcon name={motionOff ? "play" : "pause"} size={20} />}
          aria-label={motionOff ? "Play fireworks" : "Pause fireworks"}
          title={motionOff ? "Play fireworks" : "Pause fireworks"}
          onClick={() => setMotionOff((off) => !off)}
        >
          {null}
        </OutlineCtaButton>
        {typeof document !== "undefined" && document.fullscreenEnabled && (
          <OutlineCtaButton
            size="sm"
            className="h-11 w-11 !p-0"
            icon={<KretopiaIcon name={fullscreenOn ? "collapse" : "expand"} size={20} />}
            aria-label={fullscreenOn ? "Exit full screen" : "Full screen"}
            title={fullscreenOn ? "Exit full screen" : "Full screen"}
            onClick={toggleFullscreen}
          >
            {null}
          </OutlineCtaButton>
        )}
      </div>

      <div className="kt-nyp__display">
        <h1 id="new-year-title" className="kt-nyp__title">
          {heading} <span className="k-gradient-text kt-nyp__year">{year}</span>
        </h1>
        {!celebrating && (
          <>
            <div className="kt-nyp__timer" data-long={values[0] > 99 || undefined} role="timer" aria-label="Time until local midnight on New Year’s Day">
              {values.map((value, i) => (
                <div key={UNITS[i]} className="kt-nyp__group">
                  {i > 0 && <span className="kt-nyp__colon" aria-hidden="true" />}
                  <div className="kt-nyp__unit">
                    <Digits value={value} />
                    <span>{UNITS[i]}</span>
                  </div>
                </div>
              ))}
            </div>
            <p className="kt-nyp__zone">
              <KretopiaIcon name="globe" size={20} aria-hidden />
              <span>{place}</span>
              <span className="kt-nyp__dot" aria-hidden="true" />
              <span>{offset}</span>
            </p>
          </>
        )}
      </div>

      {(!celebrating || newYearsDay) && (
        <div className="kt-nyp__action">
          <OutlineCtaButton
            ref={replayButton}
            size="md"
            icon={<KretopiaIcon name="play" size={20} />}
            onClick={() => (newYearsDay && year === FILM_YEAR ? setFilmMode("live") : setWaiting(true))}
          >
            Watch the New Year film
          </OutlineCtaButton>
        </div>
      )}

      <NewYearWait open={waiting && !celebrating} onOpenChange={setWaiting} left={left} year={FILM_YEAR} />

      <div role="status" className="sr-only">
        {previewing ? "Midnight preview. " : ""}
        {title}
      </div>
      {typeof document !== "undefined" && createPortal(layer, document.body)}
    </section>
  );
};

export default NewYear;
