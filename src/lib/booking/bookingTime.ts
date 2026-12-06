// Time for the public booking screens. Every slot belongs to its professional's own zone (Bali by default); a visitor elsewhere also sees their
// own clock beside it, so a "10:00" is never misread. Pure functions over ISO instants and IANA zone names.

export const BALI_TZ = "Asia/Makassar";

export interface PublicSlot {
  start_at: string;
  end_at: string;
  resource_id: string;
  time_zone: string;
}

export function visitorZone(): string {
  try { return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC"; } catch { return "UTC"; }
}

function parts(date: Date, tz: string, options: Intl.DateTimeFormatOptions): Record<string, string> {
  const out: Record<string, string> = {};
  for (const p of new Intl.DateTimeFormat("en-GB", { timeZone: tz, ...options }).formatToParts(date)) out[p.type] = p.value;
  return out;
}

/** `YYYY-MM-DD` of an instant on the wall calendar of a zone. */
export function dayKey(iso: string | Date, tz: string): string {
  const p = parts(typeof iso === "string" ? new Date(iso) : iso, tz, { year: "numeric", month: "2-digit", day: "2-digit" });
  return `${p.year}-${p.month}-${p.day}`;
}

/** Today in a zone, optionally some days ahead. */
export function todayKey(tz: string = BALI_TZ, plusDays = 0): string {
  return addDays(dayKey(new Date(), tz), plusDays);
}

/** Calendar arithmetic on a `YYYY-MM-DD` key (no zone involved, so no daylight-saving surprises). */
export function addDays(key: string, days: number): string {
  const d = new Date(`${key}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** 24-hour clock of an instant in a zone: `10:00`. */
export function formatClock(iso: string, tz: string): string {
  const p = parts(new Date(iso), tz, { hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
  return `${p.hour}:${p.minute}`;
}

/** `Monday 14 December` in a zone. */
export function formatDayLong(iso: string, tz: string): string {
  const p = parts(new Date(iso), tz, { weekday: "long", day: "numeric", month: "long" });
  return `${p.weekday} ${p.day} ${p.month}`;
}

/** The three lines of a day chip, from a `YYYY-MM-DD` key. */
export function formatDayShort(key: string): { weekday: string; day: string; month: string } {
  const p = parts(new Date(`${key}T12:00:00Z`), "UTC", { weekday: "short", day: "numeric", month: "short" });
  return { weekday: p.weekday, day: p.day, month: p.month };
}

/** `Bali time` for the default zone, otherwise the zone's own short name (`GMT+9`, `CET`). */
export function zoneLabel(iso: string, tz: string): string {
  if (tz === BALI_TZ) return "Bali time";
  const name = parts(new Date(iso), tz, { timeZoneName: "short" }).timeZoneName;
  return name || tz;
}

/** True when the visitor's clock would show a different time or day than the professional's for this instant. */
export function differsFromVisitor(iso: string, tz: string, visitor: string): boolean {
  return formatClock(iso, tz) !== formatClock(iso, visitor) || dayKey(iso, tz) !== dayKey(iso, visitor);
}

/** One button's two lines: the professional's clock, and the visitor's when it differs. */
export function slotView(iso: string, tz: string, visitor: string): { pro: string; visitor: string | null } {
  return { pro: formatClock(iso, tz), visitor: differsFromVisitor(iso, tz, visitor) ? `${formatClock(iso, visitor)} your time` : null };
}

/** Slots grouped by the professional's own day, in order. */
export function groupSlotsByDay<T extends PublicSlot>(slots: T[]): { key: string; slots: T[] }[] {
  const byDay = new Map<string, T[]>();
  for (const slot of [...slots].sort((a, b) => Date.parse(a.start_at) - Date.parse(b.start_at))) {
    const key = dayKey(slot.start_at, slot.time_zone);
    const list = byDay.get(key);
    if (list) list.push(slot); else byDay.set(key, [slot]);
  }
  return [...byDay.entries()].map(([key, list]) => ({ key, slots: list }));
}

/** `24:59` or `1:02:03` for a remaining time; never negative. */
export function formatCountdown(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(total / 3600), m = Math.floor((total % 3600) / 60), s = total % 60;
  const two = (n: number) => String(n).padStart(2, "0");
  return h > 0 ? `${h}:${two(m)}:${two(s)}` : `${m}:${two(s)}`;
}
