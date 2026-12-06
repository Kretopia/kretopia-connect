// The free times of one service: two weeks at a time, one day at a time. Every time is shown on the professional's own clock (Bali by default)
// and, when the visitor is elsewhere, on theirs too. Choosing a time is only a choice: the database re-checks it when the booking is made.
import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { CalendarX } from "lucide-react";
import { Button } from "@/components/ui/button";
import { KretopiaSpinner } from "@/components/brand/KretopiaLoader";
import { cn } from "@/lib/utils";
import { fetchSlots } from "@/lib/booking/bookingPublicEndpoint";
import { BALI_TZ, formatDayLong, formatDayShort, groupSlotsByDay, slotView, todayKey, visitorZone, type PublicSlot } from "@/lib/booking/bookingTime";

const WINDOW_DAYS = 14;
const MAX_OFFSET_DAYS = 84;

interface Props {
  handle: string;
  slug: string;
  selected: PublicSlot | null;
  onSelect: (slot: PublicSlot) => void;
  /** Changes when the parent knows the list is stale (a time was just taken): the list is read again. */
  refreshKey?: number;
}

export function SlotPicker({ handle, slug, selected, onSelect, refreshKey = 0 }: Props) {
  const [offset, setOffset] = useState(0);
  const [dayChoice, setDayChoice] = useState<string | null>(null);
  const from = todayKey(BALI_TZ, offset);
  const to = todayKey(BALI_TZ, offset + WINDOW_DAYS - 1);
  const visitorTz = visitorZone();
  // A failed read is tried once more shortly after (a phone coming out of a lift); then the guest decides.
  const query = useQuery({ queryKey: ["booking-slots", handle, slug, from, to, refreshKey], queryFn: ({ signal }) => fetchSlots(handle, slug, from, to, signal), retry: 1, retryDelay: 1000, staleTime: 15_000 });
  const days = useMemo(() => groupSlotsByDay(query.data ?? []), [query.data]);
  const activeDay = days.find((d) => d.key === dayChoice) ?? days[0];
  useEffect(() => { setDayChoice(null); }, [offset, refreshKey]);

  return (
    <section aria-label="Choose a time" className="space-y-3">
      {query.isPending ? (
        <div role="status" aria-label="Loading times" className="flex items-center gap-2 py-8 text-sm text-muted-foreground">
          <KretopiaSpinner className="h-4 w-4" /> Loading times
        </div>
      ) : query.isError ? (
        <div role="alert" className="rounded-md border border-border bg-secondary p-4 text-sm">
          <p className="text-foreground">We couldn't load the times.</p>
          <Button type="button" variant="outline" className="mt-3 min-h-11" onClick={() => void query.refetch()}>Try again</Button>
        </div>
      ) : days.length === 0 ? (
        <div className="rounded-md border border-border bg-secondary p-6 text-center">
          <CalendarX className="mx-auto mb-2 h-6 w-6 text-muted-foreground" aria-hidden="true" />
          <p className="text-sm text-foreground">No free times between {from} and {to}.</p>
          {offset + WINDOW_DAYS <= MAX_OFFSET_DAYS && <Button type="button" variant="outline" className="mt-3 min-h-11" onClick={() => setOffset(offset + WINDOW_DAYS)}>Look at the next two weeks</Button>}
        </div>
      ) : (
        <>
          <div role="group" aria-label="Day" className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
            {days.map((d) => {
              const label = formatDayShort(d.key);
              const active = d.key === activeDay?.key;
              return (
                <button key={d.key} type="button" aria-pressed={active} onClick={() => setDayChoice(d.key)}
                  className={cn("flex min-h-16 w-14 shrink-0 flex-col items-center justify-center rounded-md border text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    active ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card text-foreground hover:border-primary")}>
                  <span className="uppercase">{label.weekday}</span><span className="text-base font-semibold">{label.day}</span><span>{label.month}</span>
                </button>
              );
            })}
          </div>
          {activeDay && (
            <div>
              <h3 className="mb-2 text-xs font-medium text-muted-foreground">{formatDayLong(activeDay.slots[0].start_at, activeDay.slots[0].time_zone)}</h3>
              <ul className="grid grid-cols-3 gap-2 sm:grid-cols-4">
                {activeDay.slots.map((slot) => {
                  const view = slotView(slot.start_at, slot.time_zone, visitorTz);
                  const isSelected = selected?.start_at === slot.start_at && selected.resource_id === slot.resource_id;
                  return (
                    <li key={`${slot.start_at}-${slot.resource_id}`}>
                      <button type="button" aria-pressed={isSelected} onClick={() => onSelect(slot)}
                        className={cn("flex min-h-12 w-full flex-col items-center justify-center rounded-md border px-1 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                          isSelected ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card text-foreground hover:border-primary")}>
                        <span>{view.pro}</span>
                        {view.visitor && <span className={cn("text-[11px] font-normal", isSelected ? "text-primary-foreground/80" : "text-muted-foreground")}>{view.visitor}</span>}
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
        </>
      )}
    </section>
  );
}
