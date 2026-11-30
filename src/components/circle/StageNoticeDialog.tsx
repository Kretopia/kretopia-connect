import { Dialog, DialogContent } from "@/components/ui/dialog";
import { DialogBrandHeader } from "@/components/ui/dialogBrand";
import { DIALOG_BODY } from "@/components/ui/dialogBrand.tokens";
import { Button } from "@/components/ui/button";
import type { StageNotice } from "@/lib/stageNotices";

/**
 * One Kretopia-branded modal for what a person in a Stage should know: that they are in, a new host, a change to the Stage's details.
 * Notices queue: the oldest is shown, "Got it" shows the next, and nothing is lost if two changes arrive together.
 */
export function StageNoticeDialog({ notices, onDismiss }: { notices: StageNotice[]; onDismiss: (key: string) => void }) {
  const current = notices[0];
  return (
    <Dialog open={!!current} onOpenChange={(open) => { if (!open && current) onDismiss(current.key); }}>
      <DialogContent brand className="max-w-sm p-0">
        {current && (
          <>
            <DialogBrandHeader title={current.title} description={current.description} />
            <div className={DIALOG_BODY}>
              {notices.length > 1 && <p className="mb-3 text-center text-xs text-muted-foreground">{notices.length - 1} more to read</p>}
              <Button className="min-h-11 w-full" onClick={() => onDismiss(current.key)} autoFocus>Got it</Button>
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
