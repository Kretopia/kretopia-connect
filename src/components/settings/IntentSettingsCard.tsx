import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { KretopiaSpinner } from "@/components/brand/KretopiaLoader";
import { IntentPicker } from "@/components/intent/IntentPicker";
import { normalizeIntents, type PrimaryIntent } from "@/lib/intents";
import { saveIntents } from "@/lib/intentProfile";

/**
 * Where a member sets, changes or clears what brings them here (flag FEATURE_ONBOARDING_V2_HANDOFF). It is optional, always
 * editable, and reports success only after the saved row is read back; a failed save says so and keeps the choice on screen.
 */
export function IntentSettingsCard() {
  const { user } = useAuth();
  const [saved, setSaved] = useState<PrimaryIntent[] | null>(null);
  const [draft, setDraft] = useState<PrimaryIntent[]>([]);
  const [state, setState] = useState<"loading" | "idle" | "saving" | "saved" | "error" | "loadError">("loading");

  useEffect(() => {
    if (!user) return;
    let alive = true;
    (async () => {
      const { data, error } = await supabase.from("profiles").select("primary_intents, primary_intent").eq("user_id", user.id).maybeSingle();
      if (!alive) return;
      if (error) { setState("loadError"); return; }
      const current = normalizeIntents(data?.primary_intents ?? data?.primary_intent);
      setSaved(current);
      setDraft(current);
      setState("idle");
    })().catch(() => alive && setState("loadError"));
    return () => { alive = false; };
  }, [user]);

  const changed = saved !== null && (draft.length !== saved.length || draft.some((d) => !saved.includes(d)));

  const save = async (next: PrimaryIntent[]) => {
    if (!user) return;
    setState("saving");
    try {
      const kept = await saveIntents(user.id, next);
      setSaved(kept);
      setDraft(kept);
      setState("saved");
    } catch {
      setState("error");
    }
  };

  return (
    <Card id="intent">
      <CardHeader>
        <CardTitle>What brings you here</CardTitle>
        <CardDescription>
          Optional. Kretopia uses it to suggest your first steps and to match you with people looking for the same thing. Leave it empty if you prefer.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {state === "loading" && <KretopiaSpinner className="h-5 w-5" />}
        {state === "loadError" && <p role="alert" className="text-sm text-destructive">We could not read your current choice. Reload to try again.</p>}
        {state !== "loading" && state !== "loadError" && (
          <>
            <IntentPicker value={draft} onChange={(v) => { setDraft(v); if (state !== "saving") setState("idle"); }} compact />
            <div className="flex flex-wrap items-center gap-2">
              <Button type="button" className="min-h-12" disabled={!changed || state === "saving"} onClick={() => save(draft)}>
                {state === "saving" ? "Saving…" : "Save"}
              </Button>
              {saved && saved.length > 0 && (
                <Button type="button" variant="ghost" className="min-h-12" disabled={state === "saving"} onClick={() => save([])}>Clear</Button>
              )}
            </div>
            <p aria-live="polite" className="min-h-5 text-sm">
              {state === "saved" && <span className="text-muted-foreground">Saved.</span>}
              {state === "error" && <span role="alert" className="text-destructive">Your choice was not saved. Nothing changed; try again.</span>}
            </p>
          </>
        )}
      </CardContent>
    </Card>
  );
}
