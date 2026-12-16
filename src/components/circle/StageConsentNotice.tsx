import { useState } from "react";
import { Circle } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { KretopiaSpinner } from "@/components/brand/KretopiaLoader";
import { acceptConsent } from "@/lib/stageAudition";
import {
  AUDITION_CONSENT_CHECKBOX, AUDITION_CONSENT_POINTS, AUDITION_CONSENT_TITLE, AUDITION_CONSENT_VERSION,
} from "@/content/stageAuditionConsent";

/** The three plain sentences a candidate reads before being recorded. Shared by the card and the application sheet. */
export function ConsentNoticeBody() {
  return (
    <div data-testid="stage-consent-notice" className="space-y-2">
      <p className="flex items-center gap-1.5 text-sm font-semibold">
        <Circle className="h-2.5 w-2.5 shrink-0 fill-current text-destructive" aria-hidden />
        {AUDITION_CONSENT_TITLE}
      </p>
      <ul className="list-disc space-y-1 pl-5 text-xs text-muted-foreground">
        {AUDITION_CONSENT_POINTS.map((p) => <li key={p}>{p}</li>)}
      </ul>
    </div>
  );
}

/**
 * Asks the candidate to accept the notice, then records it. The checkbox is the consent: the button stays off until it is ticked, and a failed
 * save says so and changes nothing (no "accepted" on screen unless the database has it).
 */
export function StageConsentCard({ stageId, onAccepted }: { stageId: string; onAccepted: () => void }) {
  const [ticked, setTicked] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const accept = async () => {
    setSaving(true); setError(null);
    const res = await acceptConsent(stageId, AUDITION_CONSENT_VERSION);
    setSaving(false);
    if (res.ok === false) { setError(res.message); return; }
    onAccepted();
  };

  return (
    <Card className="space-y-3 p-4" data-testid="stage-consent-card">
      <ConsentNoticeBody />
      <div className="flex items-center gap-3">
        <Checkbox id={`consent-${stageId}`} checked={ticked} onCheckedChange={(v) => setTicked(v === true)} className="h-5 w-5 shrink-0" />
        <Label htmlFor={`consent-${stageId}`} className="flex min-h-12 flex-1 cursor-pointer items-center text-sm leading-snug">{AUDITION_CONSENT_CHECKBOX}</Label>
      </div>
      {error && <p role="alert" className="text-xs text-destructive">{error}</p>}
      <Button onClick={accept} disabled={!ticked || saving} className="min-h-12 w-full">
        {saving ? <><KretopiaSpinner className="mr-2 h-4 w-4" /> Saving</> : "Accept and continue"}
      </Button>
    </Card>
  );
}
