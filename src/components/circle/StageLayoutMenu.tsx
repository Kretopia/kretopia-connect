import { LayoutGrid } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import { STAGE_DENSITIES, STAGE_LAYOUTS, type StageLayoutPrefs } from "@/lib/stageLayout";

/** The toolbar's view options: how the tiles are laid out and how big they are. A choice is this viewer's own and is remembered. */
export function StageLayoutMenu({ prefs, onChange, showDensity = true }: { prefs: StageLayoutPrefs; onChange: (next: StageLayoutPrefs) => void; showDensity?: boolean }) {
  const option = (active: boolean) => cn("rounded-lg border px-3 py-2 text-left text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
    active ? "border-energy/60 bg-energy/10 font-semibold" : "border-border hover:bg-muted");
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button variant="ghost" size="icon" className="h-9 w-9 shrink-0 rounded-full" aria-label="View options" title="View options"><LayoutGrid className="h-4 w-4" /></Button>
      </PopoverTrigger>
      <PopoverContent align="end" collisionPadding={12} className="max-h-[min(30rem,calc(100vh-5rem))] w-64 max-w-[calc(100vw-1.5rem)] space-y-3 overflow-y-auto p-3">
        <div role="radiogroup" aria-label="Layout" className="space-y-1.5">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Layout</p>
          {STAGE_LAYOUTS.map((l) => (
            <button key={l.id} type="button" role="radio" aria-checked={prefs.layout === l.id} onClick={() => onChange({ ...prefs, layout: l.id })} className={cn("block w-full", option(prefs.layout === l.id))}>
              <span className="block">{l.label}</span><span className="block text-[11px] font-normal text-muted-foreground">{l.hint}</span>
            </button>
          ))}
        </div>
        {showDensity && (
          <div role="radiogroup" aria-label="Tile size" className="space-y-1.5">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Tile size</p>
            {STAGE_DENSITIES.map((d) => (
              <button key={d.id} type="button" role="radio" aria-checked={prefs.density === d.id} onClick={() => onChange({ ...prefs, density: d.id })} className={cn("block w-full", option(prefs.density === d.id))}>
                <span className="block">{d.label}</span>
              </button>
            ))}
          </div>
        )}
      </PopoverContent>
    </Popover>
  );
}
