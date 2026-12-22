import { useState } from "react";
import { Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import type { TutorialStep } from "@/components/features/tutorial";
import { FeatureTutorialDialogContent } from "./FeatureTutorialDialogContent";

/** The "How this works" sticker above a page title. It only opens when asked: a visitor never meets a tour on arrival. */
export function FeatureTutorialTrigger({ label, steps }: { label: string; steps: TutorialStep[] }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={() => setOpen(true)}
        className="mt-0 inline-flex h-auto items-center gap-1.5 rounded-full border-border bg-background/80 px-3 py-1.5 text-[11px] font-semibold text-muted-foreground hover:text-foreground"
      >
        <Sparkles className="h-3 w-3" aria-hidden />
        How this works
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <FeatureTutorialDialogContent label={label} steps={steps} onDismiss={() => setOpen(false)} />
      </Dialog>
    </>
  );
}
