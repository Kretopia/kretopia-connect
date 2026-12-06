import { useQuery } from "@tanstack/react-query";
import { StarRating } from "@/components/booking/ReviewPrompt";
import { fetchReviews } from "@/lib/booking/bookingPublicEndpoint";

/** Reviews the professional chose to show, each written by a client who allowed it. Renders nothing when there are none or they can't be read. */
export function PublicReviews({ handle }: { handle: string }) {
  const query = useQuery({ queryKey: ["booking-reviews", handle], queryFn: () => fetchReviews(handle), enabled: handle.length >= 3, staleTime: 60_000, retry: false });
  const data = query.data;
  if (!data || data.count === 0) return null;
  return (
    <section aria-labelledby={`reviews-${handle}`} className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <h2 id={`reviews-${handle}`} className="text-lg font-semibold text-foreground">Reviews</h2>
        {data.average !== null && <span className="flex items-center gap-1.5 text-sm text-muted-foreground"><StarRating value={Math.round(data.average)} />{data.average.toFixed(1)} · {data.count} {data.count === 1 ? "review" : "reviews"}</span>}
      </div>
      <ul className="space-y-3">
        {data.reviews.map((r, i) => (
          <li key={`${r.published_at}-${i}`} className="rounded-md border border-border bg-card p-3">
            <div className="flex items-center gap-2"><StarRating value={r.rating} /><span className="text-sm font-medium text-foreground">{r.name ?? "A client"}</span></div>
            {r.body && <p className="mt-1.5 whitespace-pre-line break-words text-sm text-foreground">{r.body}</p>}
          </li>
        ))}
      </ul>
    </section>
  );
}
