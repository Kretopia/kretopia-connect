import { useState, type ReactNode } from "react";
import { ArrowRight, Clock, MapPin, Ticket } from "lucide-react";
import { KretoScene } from "@/components/brand/KretoScene";
import { BrandLogo } from "@/components/BrandLogo";

interface FeaturedEventCardProps {
  title: string;
  coverUrl?: string | null;
  category: string;
  when: string;
  place: string;
  price: string;
  host: string;
  cta: string;
  onOpen: () => void;
  icon?: ReactNode;
}

/** The one event Events leads with: a wide cover, the facts that decide whether to go, and one action. Facts only; no cover means Kreto's scene, not a stock photo. */
export function FeaturedEventCard({ title, coverUrl, category, when, place, price, host, cta, onOpen }: FeaturedEventCardProps) {
  const [failed, setFailed] = useState(false);
  return (
    <section aria-label="Featured event" className="k-today-face group relative isolate overflow-hidden rounded-2xl border-[1.5px] border-border bg-card">
      <div className="grid md:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
        <div className="relative h-52 md:order-2 md:h-auto md:min-h-[18rem]">
          {coverUrl && !failed ? (
            <img src={coverUrl} alt="" loading="eager" decoding="async" onError={() => setFailed(true)} className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.03] motion-reduce:transition-none motion-reduce:group-hover:scale-100" />
          ) : (
            <KretoScene scene="event" className="h-full w-full" />
          )}
          <span aria-hidden className="pointer-events-none absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-card to-transparent md:inset-y-0 md:right-auto md:left-0 md:h-auto md:w-20 md:bg-gradient-to-r" />
          <span className="absolute left-3 top-3 inline-flex items-center gap-1.5 rounded-full border border-border bg-card/90 py-1 pl-1.5 pr-3 text-[10px] font-bold uppercase tracking-[0.16em] text-foreground">
            <BrandLogo iconOnly size="sm" className="[&_img]:h-4 [&_img]:w-4" />Next up
          </span>
        </div>
        <div className="flex min-w-0 flex-col gap-3 p-4 sm:p-6 md:order-1">
          <p className="font-mono text-[10px] font-bold uppercase tracking-[0.18em] text-muted-foreground">{category} · Hosted by {host}</p>
          <h2 className="break-words text-2xl font-black leading-tight tracking-[-0.02em] text-foreground sm:text-3xl"><span className="k-gradient-text">{title}</span></h2>
          <ul className="space-y-1.5 text-sm text-foreground">
            <li className="flex items-start gap-2"><Clock className="mt-0.5 h-4 w-4 shrink-0 text-[hsl(var(--energy))]" aria-hidden />{when}</li>
            <li className="flex items-start gap-2"><MapPin className="mt-0.5 h-4 w-4 shrink-0 text-[hsl(var(--energy))]" aria-hidden />{place}</li>
            <li className="flex items-start gap-2"><Ticket className="mt-0.5 h-4 w-4 shrink-0 text-[hsl(var(--energy))]" aria-hidden />{price}</li>
          </ul>
          <button
            type="button"
            onClick={onOpen}
            aria-label={`${cta}: ${title}`}
            className="mt-auto inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-full border border-[hsl(var(--energy)/0.55)] bg-[hsl(var(--energy)/0.14)] px-5 text-sm font-semibold text-foreground transition-colors hover:bg-[hsl(var(--energy)/0.24)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[hsl(var(--energy)/0.6)] sm:w-auto sm:self-start"
          >
            {cta}<ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" aria-hidden />
          </button>
        </div>
      </div>
    </section>
  );
}

export default FeaturedEventCard;
