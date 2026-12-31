import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import kreto from "@/assets/brand/newyear/kreto-new-year-clock.webp";
import { clockParts } from "./clock";

const pad = (n: number) => String(n).padStart(2, "0");

/** Shown when someone asks for the New Year film before midnight: Kreto with the clock, and the time that is left. The film itself only starts at midnight. */
export const NewYearWait = ({ open, onOpenChange, left, year }: { open: boolean; onOpenChange: (open: boolean) => void; left: number; year: number }) => {
  const [d, h, m, s] = clockParts(left);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-sm items-center gap-3 p-6 text-center">
        <img src={kreto} alt="" width={96} height={96} decoding="async" style={{ display: "block", marginInline: "auto", height: 96, width: "auto" }} />
        <DialogTitle>Not yet, the film starts at midnight</DialogTitle>
        <DialogDescription>The New Year film plays when {year} begins where you are. Still:</DialogDescription>
        <p aria-hidden="true" style={{ margin: 0, fontSize: "1.5rem", fontWeight: 600, fontVariantNumeric: "tabular-nums", color: "hsl(var(--foreground))" }}>
          {d > 0 && <>{d}d </>}
          {pad(h)}h {pad(m)}m {pad(s)}s
        </p>
        <p className="sr-only">
          {d ? `${d} days, ` : ""}
          {h} hours, {m + 1} minutes at most
        </p>
      </DialogContent>
    </Dialog>
  );
};
