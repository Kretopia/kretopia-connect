import { Dialog, DialogContent } from "@/components/ui/dialog";
import { DialogBrandHeader } from "@/components/ui/dialogBrand";
import { DIALOG_BODY } from "@/components/ui/dialogBrand.tokens";
import { ShareQRPanel } from "@/components/brand/ShareQRPanel";
import { SEE_AWARDS_QR_URL } from "@/config/seeAwards";

/**
 * "Share this Stage", as the Kretopia modals draw it: the branded header and the Passport's QR card. The QR opens the Stage's link; for the
 * SEE Awards Stage it opens the awards page instead (SEE Awards x Kretopia), where a visitor can watch and claim their Passport.
 */
export function StageShareDialog({ open, onOpenChange, title, stageUrl, awards }: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  /** The link to this Stage (https, public). */
  stageUrl: string | null;
  /** This is the SEE Awards Stage. */
  awards: boolean;
}) {
  const url = awards ? SEE_AWARDS_QR_URL : stageUrl;
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent brand className="max-w-sm p-0">
        <DialogBrandHeader
          title={awards ? "SEE Awards × Kretopia" : "Share this Stage"}
          description={awards ? "SEE Events Bali Awards 2026 · Powered by Kretopia" : <>Anyone with this link can walk on to <span className="font-medium text-foreground">{title}</span> while it's live.</>}
        />
        <div className={DIALOG_BODY}>
          {url ? (
            <ShareQRPanel
              url={url}
              caption={awards ? "Scan to watch the awards live" : "Scan to walk on to this Stage"}
              ariaLabel={awards ? "Kretopia QR code for the SEE Awards" : `Kretopia QR code for ${title}`}
              fileName={awards ? "see-awards-kretopia-qr.png" : "kretopia-stage-qr.png"}
              shareTitle={awards ? "SEE Events Bali Awards 2026 × Kretopia" : `Join "${title}" on Kretopia`}
            />
          ) : (
            <p className="text-center text-sm text-muted-foreground">This Stage has no link to share yet.</p>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
