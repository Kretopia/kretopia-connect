import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { KretopiaLoader, KretopiaSpinner } from "@/components/brand/KretopiaLoader";
import { WEEKDAYS, describeStudioError, fetchHours, formatMinute, ownerRpc, parseClock } from "@/lib/booking/bookingStudioApi";

interface Day { on: boolean; from: string; to: string }
const DEFAULT_DAY: Day = { on: false, from: "10:00", to: "18:00" };
const ORDER = [1, 2, 3, 4, 5, 6, 0];   // Monday first; the database numbers Sunday 0

/** Weekly opening hours on the professional's own clock. One window per day; the one calendar belongs to this workspace. */
export function StudioHours({ ownerId }: { ownerId: string }) {
  const queryClient = useQueryClient();
  const hours = useQuery({ queryKey: ["booking-studio", "hours", ownerId], queryFn: () => fetchHours(ownerId) });
  const [days, setDays] = useState<Day[]>(() => WEEKDAYS.map(() => ({ ...DEFAULT_DAY })));
  const [timezone, setTimezone] = useState("Asia/Makassar");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (hours.data === undefined) return;
    const next = WEEKDAYS.map(() => ({ ...DEFAULT_DAY }));
    for (const r of hours.data?.rules ?? []) next[r.weekday] = { on: true, from: formatMinute(r.start_minute), to: formatMinute(r.end_minute) };
    setDays(next);
    if (hours.data?.timezone) setTimezone(hours.data.timezone);
  }, [hours.data]);

  const save = useMutation({
    mutationFn: async () => {
      const rules: Array<{ weekday: number; start_minute: number; end_minute: number }> = [];
      for (const weekday of ORDER) {
        const d = days[weekday];
        if (!d.on) continue;
        const start = parseClock(d.from), end = parseClock(d.to);
        if (start === null || end === null || end <= start) throw new Error(`Check the hours for ${WEEKDAYS[weekday]}: the end must be after the start.`);
        rules.push({ weekday, start_minute: start, end_minute: end });
      }
      await ownerRpc("booking_owner_save_hours", { p_owner: ownerId, p_name: null, p_timezone: timezone.trim() || null, p_rules: rules });
    },
    onSuccess: () => { setError(null); toast.success("Hours saved."); void queryClient.invalidateQueries({ queryKey: ["booking-studio", "hours", ownerId] }); },
    onError: (e) => setError(e instanceof Error && !e.message.startsWith("Something") ? e.message : describeStudioError(e)),
  });

  if (hours.isPending) return <KretopiaLoader label="Loading your hours" />;
  if (hours.isError) return <p role="alert" className="text-sm text-destructive">We couldn't load your hours. <button type="button" className="underline" onClick={() => void hours.refetch()}>Try again</button></p>;

  return (
    <Card className="space-y-4 p-4">
      <div><h2 className="text-base font-semibold text-foreground">Weekly hours</h2><p className="text-sm text-muted-foreground">Clients can only book inside these hours. Each day has one window.</p></div>
      <ul className="space-y-2">
        {ORDER.map((weekday) => {
          const d = days[weekday];
          const set = (patch: Partial<Day>) => setDays(days.map((x, i) => (i === weekday ? { ...x, ...patch } : x)));
          return (
            <li key={weekday} className="grid grid-cols-[7.5rem_1fr] items-center gap-3 sm:grid-cols-[9rem_auto_auto]">
              <div className="flex items-center gap-2"><Switch id={`day-${weekday}`} checked={d.on} onCheckedChange={(v) => set({ on: v })} aria-label={`Open on ${WEEKDAYS[weekday]}`} /><Label htmlFor={`day-${weekday}`} className="text-sm">{WEEKDAYS[weekday]}</Label></div>
              {d.on ? (
                <div className="flex items-center gap-2 sm:contents">
                  <Input aria-label={`${WEEKDAYS[weekday]} opens`} className="h-11 w-24" inputMode="numeric" value={d.from} onChange={(e) => set({ from: e.target.value })} />
                  <Input aria-label={`${WEEKDAYS[weekday]} closes`} className="h-11 w-24" inputMode="numeric" value={d.to} onChange={(e) => set({ to: e.target.value })} />
                </div>
              ) : <span className="text-sm text-muted-foreground">Closed</span>}
            </li>
          );
        })}
      </ul>
      <div className="space-y-1.5"><Label htmlFor="hours-tz">Time zone</Label><Input id="hours-tz" className="h-11 max-w-xs" value={timezone} onChange={(e) => setTimezone(e.target.value)} aria-describedby="hours-tz-hint" /><p id="hours-tz-hint" className="text-xs text-muted-foreground">Bali is Asia/Makassar. Use 24-hour times like 09:30.</p></div>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <Button type="button" variant="hero" className="min-h-11" disabled={save.isPending} onClick={() => save.mutate()}>{save.isPending ? <><KretopiaSpinner className="h-4 w-4" /> Saving…</> : "Save hours"}</Button>
    </Card>
  );
}
