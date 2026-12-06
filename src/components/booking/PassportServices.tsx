import { useQuery } from "@tanstack/react-query";
import { PublicReviews } from "@/components/booking/PublicReviews";
import { ServiceCard } from "@/components/booking/ServiceCard";
import { fetchServices } from "@/lib/booking/bookingPublicEndpoint";

/**
 * A professional's published services on their public Passport. It renders nothing at all (no heading, no skeleton, no error) when there
 * are none or the list cannot be read, so a Passport without services looks exactly as it did before.
 */
export function PassportServices({ handle }: { handle: string | null | undefined }) {
  const clean = (handle ?? "").replace(/^@/, "").toLowerCase();
  const query = useQuery({ queryKey: ["booking-services", clean], queryFn: () => fetchServices(clean), enabled: clean.length >= 3, staleTime: 30_000, retry: false });
  const services = query.data?.services ?? [];
  if (services.length === 0) return null;
  return (
    <div className="space-y-6">
    <section aria-labelledby="passport-services-heading" className="space-y-3">
      <h2 id="passport-services-heading" className="text-lg font-semibold text-foreground">Book {query.data?.owner.name?.split(" ")[0] ?? "a session"}</h2>
      <ul className="grid gap-3 sm:grid-cols-2">
        {services.map((s) => <li key={s.slug}><ServiceCard service={s} handle={clean} /></li>)}
      </ul>
    </section>
    <PublicReviews handle={clean} />
    </div>
  );
}
