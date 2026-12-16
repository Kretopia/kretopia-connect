import { useState } from "react";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { Card } from "@/components/ui/card";
import { useToast } from "@/hooks/use-toast";
import { setReviewEnabled } from "@/lib/stageConsent";

/**
 * Host: turn "recorded and reviewed" on for this stage. Candidates are asked to accept the notice, and nobody who hasn't is put on stage.
 * The switch shows what the database says: it only moves after a confirmed save.
 */
export function StageReviewSwitch({ stageId, enabled, onChanged }: { stageId: string; enabled: boolean; onChanged: (value: boolean) => void }) {
  const { toast } = useToast();
  const [saving, setSaving] = useState(false);

  const change = async (value: boolean) => {
    setSaving(true);
    const res = await setReviewEnabled(stageId, value);
    setSaving(false);
    if (res.ok === false) { toast({ title: "Couldn't change audition review", description: res.message, variant: "destructive" }); return; }
    onChanged(value);
  };

  return (
    <Card className="flex items-center gap-3 p-3" data-testid="stage-review-switch">
      <Switch id={`review-${stageId}`} checked={enabled} disabled={saving} onCheckedChange={change} aria-describedby={`review-${stageId}-hint`} className="shrink-0" />
      <div className="flex-1">
        <Label htmlFor={`review-${stageId}`} className="flex min-h-12 cursor-pointer items-center text-sm font-semibold">Review the auditions afterwards</Label>
        <p id={`review-${stageId}-hint`} className="text-xs text-muted-foreground">
          {enabled
            ? "On. Candidates accept a recording notice first, and nobody who hasn't accepted can be pulled up. Ratings and notes stay private to you."
            : "Off. Turn it on before candidates apply or raise a hand, so each of them accepts the recording notice first."}
        </p>
      </div>
    </Card>
  );
}
