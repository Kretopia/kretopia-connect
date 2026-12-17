import { useCallback, useRef, useState, type ReactNode } from "react";
import {
  AlertDialog, AlertDialogCancel, AlertDialogAction, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  EXTERNAL_READ_CANCEL, EXTERNAL_READ_CONFIRM, externalReadLine, externalReadTitle, type ExternalReadKind,
} from "@/content/externalReadConsent";

/**
 * Asks, every time, before a receipt, a document or pasted invoice text leaves for an outside model provider. Nothing is remembered:
 * a "yes" covers this one send. `confirm()` resolves true only on an explicit tap; closing the dialog any other way is a "no", and
 * the caller must then do nothing (no request, no state change).
 *
 *   const { confirm, consentDialog } = useExternalReadConsent();
 *   if (!(await confirm("receipt"))) return;
 *   …render {consentDialog} once in the component…
 */
export function useExternalReadConsent(): { confirm: (kind: ExternalReadKind) => Promise<boolean>; consentDialog: ReactNode } {
  const [kind, setKind] = useState<ExternalReadKind | null>(null);
  const resolver = useRef<((ok: boolean) => void) | null>(null);

  const settle = useCallback((ok: boolean) => {
    resolver.current?.(ok);
    resolver.current = null;
    setKind(null);
  }, []);

  const confirm = useCallback((next: ExternalReadKind) => new Promise<boolean>((resolve) => {
    resolver.current?.(false); // a second ask never leaves the first hanging
    resolver.current = resolve;
    setKind(next);
  }), []);

  const consentDialog = (
    <AlertDialog open={kind !== null} onOpenChange={(open) => { if (!open) settle(false); }}>
      <AlertDialogContent data-testid="external-read-consent">
        <AlertDialogHeader>
          <AlertDialogTitle>{kind ? externalReadTitle(kind) : ""}</AlertDialogTitle>
          <AlertDialogDescription>{kind ? externalReadLine(kind) : ""}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel className="min-h-12">{EXTERNAL_READ_CANCEL}</AlertDialogCancel>
          <AlertDialogAction className="min-h-12" onClick={() => settle(true)}>{EXTERNAL_READ_CONFIRM}</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );

  return { confirm, consentDialog };
}
