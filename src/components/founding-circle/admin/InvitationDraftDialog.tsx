import { useState } from "react";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { INVITATION_DRAFT as T } from "@/content/foundingCircle";

/**
 * One personal message for one invited person, for the reviewer to copy and send from their own address.
 * There is no send button on purpose: nothing here emails anyone, and the text is editable only in the reviewer's own mail app.
 */
export function InvitationDraftDialog({ open, who, subject, body, onClose }: { open: boolean; who: string; subject: string; body: string; onClose: () => void }) {
  const [note, setNote] = useState<string | null>(null);
  const copy = async (text: string) => {
    try { await navigator.clipboard.writeText(text); setNote(T.copied); } catch { setNote(T.copyFailed); }
  };
  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) { setNote(null); onClose(); } }}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{T.title}</DialogTitle>
          <DialogDescription>{T.help}</DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <p className="text-xs text-muted-foreground">For {who}</p>
          <div className="space-y-1.5">
            <Label htmlFor="fc-draft-subject">{T.subjectLabel}</Label>
            <Input id="fc-draft-subject" readOnly value={subject} onFocus={(e) => e.currentTarget.select()} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="fc-draft-body">{T.bodyLabel}</Label>
            <Textarea id="fc-draft-body" readOnly rows={12} value={body} onFocus={(e) => e.currentTarget.select()} />
          </div>
          <p role="status" aria-live="polite" className="min-h-5 text-xs text-muted-foreground">{note}</p>
        </div>
        <DialogFooter className="gap-2">
          <Button variant="outline" className="min-h-11" onClick={() => void copy(subject)}>{T.copySubject}</Button>
          <Button className="min-h-11" onClick={() => void copy(body)}>{T.copyBody}</Button>
          <Button variant="ghost" className="min-h-11" onClick={() => { setNote(null); onClose(); }}>{T.close}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
