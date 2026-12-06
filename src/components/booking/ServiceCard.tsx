import { Link } from "react-router-dom";
import { ArrowRight, Clock } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import type { PublicService } from "@/lib/booking/bookingPublicEndpoint";

const VERTICAL_LABEL: Record<string, string> = { tattoo: "Tattoo", hair_makeup: "Hair & makeup", photography: "Photography", other: "Service" };

/** `Rp 1.500.000`: Indonesian rupiah are written without decimals. */
export function formatIdr(amount: number): string {
  return `Rp ${Math.round(amount).toLocaleString("id-ID")}`;
}

export function formatDuration(minutes: number): string {
  if (minutes < 60) return `${minutes} min`;
  const h = Math.floor(minutes / 60), m = minutes % 60;
  return m === 0 ? `${h} h` : `${h} h ${m} min`;
}

export function priceLine(service: Pick<PublicService, "kind" | "price_idr" | "price_is_from">): string {
  if (service.price_idr === null) return service.kind === "quote" ? "Quoted for you" : "Price on request";
  return `${service.price_is_from ? "From " : ""}${formatIdr(service.price_idr)}`;
}

/** What is asked up front, in plain words; null when nothing is. */
export function depositLine(service: Pick<PublicService, "deposit_idr">): string | null {
  return service.deposit_idr > 0 ? `${formatIdr(service.deposit_idr)} deposit to secure your time. It is paid to the professional directly.` : null;
}

export function ServiceCard({ service, handle }: { service: PublicService; handle: string }) {
  const to = `/@${handle.replace(/^@/, "")}/services/${service.slug}`;
  const card = (
    <Card className="flex h-full flex-col gap-2 p-4 transition-colors hover:border-primary">
      <div className="flex items-start justify-between gap-2">
        <h3 className="min-w-0 break-words text-base font-semibold text-foreground">{service.title}</h3>
        <Badge variant="outline" className="shrink-0">{VERTICAL_LABEL[service.vertical] ?? "Service"}</Badge>
      </div>
      {service.description && <p className="line-clamp-2 text-sm text-muted-foreground">{service.description}</p>}
      <div className="mt-auto flex items-center justify-between gap-2 pt-1 text-sm">
        <span className="flex items-center gap-1 text-muted-foreground"><Clock className="h-3.5 w-3.5" aria-hidden="true" />{formatDuration(service.duration_minutes)}</span>
        <span className="font-semibold text-foreground">{priceLine(service)}</span>
      </div>
      <span className="flex items-center gap-1 text-sm font-medium text-primary">
        {service.bookable ? (service.kind === "quote" ? "Ask for a quote" : "Choose a time") : "Not available online right now"}
        {service.bookable && <ArrowRight className="h-4 w-4" aria-hidden="true" />}
      </span>
    </Card>
  );
  return service.bookable ? <Link to={to} className="block rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" aria-label={`${service.title}, ${priceLine(service)}`}>{card}</Link> : <div aria-disabled="true" className="opacity-70">{card}</div>;
}
