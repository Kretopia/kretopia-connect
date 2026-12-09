import { useState } from "react";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";

/** One reason, written by a person, kept in the audit log. Used for decline, send back, revoke, hold and a rejected mission. */
export function ReasonDialog({ open, title, description, label, confirmLabel, busy, error, onCancel, onConfirm }: {
  open: boolean; title: string; description: string; label: string; confirmLabel: string; busy: boolean; error?: string | null;
  onCancel: () => void; onConfirm: (reason: string) => void;
}) {
  const [reason, setReason] = useState("");
  const ok = reason.trim().length >= 3;
  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) { setReason(""); onCancel(); } }}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        <div className="space-y-2">
          <Label htmlFor="fc-reason">{label}</Label>
          <Textarea id="fc-reason" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={1000} rows={4} />
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        </div>
        <DialogFooter className="gap-2">
          <Button variant="outline" className="min-h-11" onClick={() => { setReason(""); onCancel(); }}>Cancel</Button>
          <Button className="min-h-11" disabled={!ok || busy} onClick={() => onConfirm(reason.trim())}>{confirmLabel}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export interface ExceptionInput { kind: string; reason: string; decision: "granted" | "declined"; days: number; agreedInWriting: boolean }

/** An exception is logged with its reason whether it is granted or declined. Extra days move the deadline on the server, never here. */
export function ExceptionDialog({ open, busy, error, onCancel, onConfirm }: {
  open: boolean; busy: boolean; error?: string | null; onCancel: () => void; onConfirm: (v: ExceptionInput) => void;
}) {
  const [kind, setKind] = useState("extension");
  const [reason, setReason] = useState("");
  const [decision, setDecision] = useState<"granted" | "declined">("granted");
  const [days, setDays] = useState("0");
  const [written, setWritten] = useState(false);
  const n = Number(days);
  const ok = reason.trim().length >= 3 && kind.trim().length > 0 && Number.isInteger(n) && n >= 0 && n <= 365 && (decision === "granted" || n === 0);
  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) onCancel(); }}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Log an exception</DialogTitle>
          <DialogDescription>Every exception is recorded with who decided it and when. Extra days move this person's deadline.</DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div className="space-y-1.5">
            <Label htmlFor="fc-ex-kind">Kind</Label>
            <Input id="fc-ex-kind" value={kind} onChange={(e) => setKind(e.target.value)} maxLength={60} />
          </div>
          <fieldset className="space-y-1.5">
            <legend className="text-sm font-medium">Decision</legend>
            <div className="flex gap-2">
              {(["granted", "declined"] as const).map((d) => (
                <Button key={d} type="button" size="sm" variant={decision === d ? "default" : "outline"} aria-pressed={decision === d} className="min-h-11 sm:min-h-0"
                  onClick={() => { setDecision(d); if (d === "declined") setDays("0"); }}>{d === "granted" ? "Granted" : "Declined"}</Button>
              ))}
            </div>
          </fieldset>
          <div className="space-y-1.5">
            <Label htmlFor="fc-ex-days">Extra days (0 to 365)</Label>
            <Input id="fc-ex-days" inputMode="numeric" value={days} disabled={decision === "declined"} onChange={(e) => setDays(e.target.value.replace(/[^0-9]/g, ""))} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="fc-ex-reason">Reason</Label>
            <Textarea id="fc-ex-reason" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={1000} rows={3} />
          </div>
          <div className="flex items-center gap-2">
            <Checkbox id="fc-ex-written" checked={written} onCheckedChange={(v) => setWritten(v === true)} />
            <Label htmlFor="fc-ex-written">Agreed with the candidate in writing</Label>
          </div>
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        </div>
        <DialogFooter className="gap-2">
          <Button variant="outline" className="min-h-11" onClick={onCancel}>Cancel</Button>
          <Button className="min-h-11" disabled={!ok || busy} onClick={() => onConfirm({ kind: kind.trim(), reason: reason.trim(), decision, days: n, agreedInWriting: written })}>Log exception</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export interface ManualEvidenceInput { mission: string; eventType: string; status: "self_reported" | "evidence_linked" | "externally_confirmed"; note: string; source: string; relatedParty: boolean }

/** Evidence that no existing record can supply: a peer critique, a usability session, a community activation. Stored beside the automatic evidence with the reviewer's name. */
export function ManualEvidenceDialog({ open, missions, busy, error, onCancel, onConfirm }: {
  open: boolean; missions: { id: string; label: string }[]; busy: boolean; error?: string | null; onCancel: () => void; onConfirm: (v: ManualEvidenceInput) => void;
}) {
  const [mission, setMission] = useState(missions[0]?.id ?? "");
  const [eventType, setEventType] = useState("peer_critique");
  const [status, setStatus] = useState<ManualEvidenceInput["status"]>("self_reported");
  const [note, setNote] = useState("");
  const [source, setSource] = useState("");
  const [related, setRelated] = useState(false);
  const eventOk = /^[a-z_.]{3,60}$/.test(eventType);
  const ok = !!mission && eventOk && note.trim().length >= 3 && (status === "self_reported" || source.trim().length > 0);
  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) onCancel(); }}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Add evidence by hand</DialogTitle>
          <DialogDescription>For things no existing record shows, such as a peer critique or a usability session. It is stored with your name and the note below.</DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div className="space-y-1.5">
            <Label htmlFor="fc-me-mission">Mission</Label>
            <select id="fc-me-mission" value={mission} onChange={(e) => setMission(e.target.value)} className="h-10 min-h-11 w-full rounded-md border border-input bg-background px-2 text-sm sm:min-h-10">
              {missions.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
            </select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="fc-me-event">Kind of evidence (lower case, underscores)</Label>
            <Input id="fc-me-event" value={eventType} onChange={(e) => setEventType(e.target.value)} maxLength={60} />
            {!eventOk && <p className="text-xs text-destructive">Use lower-case letters, dots and underscores, 3 to 60 characters.</p>}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="fc-me-status">Standing</Label>
            <select id="fc-me-status" value={status} onChange={(e) => setStatus(e.target.value as ManualEvidenceInput["status"])} className="h-10 min-h-11 w-full rounded-md border border-input bg-background px-2 text-sm sm:min-h-10">
              <option value="self_reported">Self-reported</option>
              <option value="evidence_linked">Evidence linked</option>
              <option value="externally_confirmed">Confirmed by someone else</option>
            </select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="fc-me-source">Link or record{status === "self_reported" ? " (optional)" : ""}</Label>
            <Input id="fc-me-source" value={source} onChange={(e) => setSource(e.target.value)} placeholder="https://…" />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="fc-me-note">What this is and how you checked it</Label>
            <Textarea id="fc-me-note" value={note} onChange={(e) => setNote(e.target.value)} maxLength={1000} rows={3} />
          </div>
          <div className="flex items-center gap-2">
            <Checkbox id="fc-me-related" checked={related} onCheckedChange={(v) => setRelated(v === true)} />
            <Label htmlFor="fc-me-related">Involves a founder or related party</Label>
          </div>
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        </div>
        <DialogFooter className="gap-2">
          <Button variant="outline" className="min-h-11" onClick={onCancel}>Cancel</Button>
          <Button className="min-h-11" disabled={!ok || busy} onClick={() => onConfirm({ mission, eventType: eventType.trim(), status, note: note.trim(), source: source.trim(), relatedParty: related })}>Add evidence</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export interface ReferralInput { username: string; note: string }

/** A referral is documented, not generated: who was introduced, and how the introduction happened. The server refuses duplicates, self-referrals and anything past the cap. */
export function ReferralDialog({ open, busy, error, onCancel, onConfirm }: {
  open: boolean; busy: boolean; error?: string | null; onCancel: () => void; onConfirm: (v: ReferralInput) => void;
}) {
  const [username, setUsername] = useState("");
  const [note, setNote] = useState("");
  const handle = username.trim().replace(/^@/, "").toLowerCase();
  const ok = /^[a-z0-9_]{3,30}$/.test(handle) && note.trim().length >= 10;
  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) { setUsername(""); setNote(""); onCancel(); } }}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Record a referral</DialogTitle>
          <DialogDescription>For a person this candidate introduced to Kretopia personally. It counts only once that person publishes a work record.</DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div className="space-y-1.5">
            <Label htmlFor="fc-rf-user">Their @username</Label>
            <Input id="fc-rf-user" value={username} onChange={(e) => setUsername(e.target.value)} maxLength={31} autoCapitalize="none" autoCorrect="off" />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="fc-rf-note">How you know this introduction happened (at least 10 characters)</Label>
            <Textarea id="fc-rf-note" value={note} onChange={(e) => setNote(e.target.value)} maxLength={1000} rows={3} />
          </div>
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        </div>
        <DialogFooter className="gap-2">
          <Button variant="outline" className="min-h-11" onClick={() => { setUsername(""); setNote(""); onCancel(); }}>Cancel</Button>
          <Button className="min-h-11" disabled={!ok || busy} onClick={() => onConfirm({ username: handle, note: note.trim() })}>Record referral</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
