// The numbers on the public landing. A count the server did not send is unknown, and unknown is not rendered
// (never as 0, never as a made-up figure). Labels say what is counted: "creators" are finished profiles and
// "connections" are accepted connections; neither is a verification.

export interface RawPublicStats {
  creators?: unknown;
  connections?: unknown;
  credits?: unknown;
  countries?: unknown;
}

export type StatKey = "creators" | "connections" | "credits" | "countries";

const LABELS: Record<StatKey, string> = {
  creators: "Creators",
  connections: "Connections",
  credits: "Credits logged",
  countries: "Countries",
};

const known = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v) && v >= 0;

export function headlineStatItems(raw: RawPublicStats | null | undefined): { key: StatKey; label: string; value: number }[] {
  if (!raw) return [];
  return (Object.keys(LABELS) as StatKey[])
    .filter((k) => known(raw[k]))
    .map((k) => ({ key: k, label: LABELS[k], value: raw[k] as number }));
}
