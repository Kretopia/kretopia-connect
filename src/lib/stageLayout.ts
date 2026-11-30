// How a Stage's tiles are laid out, and the viewer's own choice of it. Pure (storage is passed in), so the rules are tested rather than
// trusted. "auto" is exactly what the room did before this choice existed: an Audience stage spotlights its first performer, a 1:1 stage
// splits in two, a group stage balances a grid. A choice is the viewer's own, kept in their browser, and changes nothing for anyone else.

export type StageLayout = "auto" | "grid" | "spotlight";
export type StageDensity = "compact" | "comfortable" | "large";
export interface StageLayoutPrefs { layout: StageLayout; density: StageDensity }

export const DEFAULT_STAGE_PREFS: StageLayoutPrefs = { layout: "auto", density: "comfortable" };
export const STAGE_LAYOUTS: readonly { id: StageLayout; label: string; hint: string }[] = [
  { id: "auto", label: "Auto", hint: "The layout this Stage was made for" },
  { id: "grid", label: "Grid", hint: "Everyone the same size" },
  { id: "spotlight", label: "Spotlight", hint: "One performer large, the others small" },
];
export const STAGE_DENSITIES: readonly { id: StageDensity; label: string }[] = [
  { id: "compact", label: "Compact" },
  { id: "comfortable", label: "Comfortable" },
  { id: "large", label: "Large" },
];

const KEY = "kretopia.stage.layout.v1";
const isLayout = (v: unknown): v is StageLayout => v === "auto" || v === "grid" || v === "spotlight";
const isDensity = (v: unknown): v is StageDensity => v === "compact" || v === "comfortable" || v === "large";

type StorageLike = Pick<Storage, "getItem" | "setItem">;

export function readStagePrefs(storage: StorageLike | null | undefined): StageLayoutPrefs {
  try {
    const raw = storage?.getItem(KEY);
    const parsed = raw ? JSON.parse(raw) : null;
    return { layout: isLayout(parsed?.layout) ? parsed.layout : DEFAULT_STAGE_PREFS.layout, density: isDensity(parsed?.density) ? parsed.density : DEFAULT_STAGE_PREFS.density };
  } catch {
    return DEFAULT_STAGE_PREFS;
  }
}

export function writeStagePrefs(storage: StorageLike | null | undefined, prefs: StageLayoutPrefs): void {
  try { storage?.setItem(KEY, JSON.stringify(prefs)); } catch { /* private mode: the choice lasts until the page closes */ }
}

/** The layout actually drawn: auto resolves to what the stage's format calls for. */
export const effectiveLayout = (layout: StageLayout, format: string | null | undefined): "grid" | "spotlight" =>
  layout === "auto" ? (format === "audience" ? "spotlight" : "grid") : layout;

/** Columns for a grid of video tiles. Comfortable keeps the room's original count-based balance. */
export function videoGridClass(count: number, density: StageDensity): string {
  if (density === "compact") return "grid-cols-3 sm:grid-cols-4";
  if (density === "large") return "grid-cols-1 sm:grid-cols-2";
  if (count <= 1) return "grid-cols-1";
  if (count === 2) return "grid-cols-1 sm:grid-cols-2";
  if (count === 3) return "grid-cols-2 sm:grid-cols-3";
  if (count === 4) return "grid-cols-2";
  return "grid-cols-2 sm:grid-cols-3";
}

/** Columns for the audio avatars. Comfortable keeps the room's original columns. */
export function audioGridClass(density: StageDensity): string {
  return density === "compact" ? "grid-cols-4 sm:grid-cols-6" : density === "large" ? "grid-cols-2 sm:grid-cols-3" : "grid-cols-3 sm:grid-cols-4";
}
