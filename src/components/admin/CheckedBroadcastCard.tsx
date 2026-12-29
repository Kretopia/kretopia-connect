import { useRef, useState } from "react";
import { Send } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { extractInvokeError } from "@/lib/extractInvokeError";
import { KretopiaSpinner } from "@/components/brand/KretopiaLoader";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";

const SEGMENTS = [
  { value: "all", label: "Every member" },
  { value: "signed_in_within", label: "Signed in during the last … days" },
  { value: "not_signed_in_for", label: "No sign-in for more than … days" },
  { value: "never_signed_in", label: "Never signed in" },
] as const;

const REASONS: Record<string, string> = {
  suppressed: "unsubscribed or undeliverable",
  unsubscribed: "unsubscribed",
  email_preferences_off: "turned an email type off",
  recently_emailed: "got a bulk email recently",
  no_email: "no usable address",
};

interface Count { matched: number; willReceive: number; skipped: Record<string, number>; from?: string | null; postalAddress?: boolean }
interface Batch { sent: number; failed: number; skipped: number; stopped: string | null; next: string | null; failures?: string[]; changed?: boolean }
interface Run { sent: number; failed: number; skipped: number; state: "sending" | "stopping" | "done" | "stopped"; note?: string }

const people = (n: number) => `${n} ${n === 1 ? "person" : "people"}`;

async function call<T>(body: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.functions.invoke("send-broadcast-email", { body });
  if (error) throw new Error((await extractInvokeError(error)) || "No answer from the server.");
  return data as T;
}

/** Choose who, read how many, send yourself a test, confirm the number. Replaces the one-click broadcast when src/config/adminBroadcast.ts is on. */
export function CheckedBroadcastCard() {
  const [segment, setSegment] = useState("");
  const [days, setDays] = useState("");
  const [content, setContent] = useState({ subject: "", body: "", ctaText: "", ctaUrl: "" });
  const [count, setCount] = useState<Count | null>(null);
  /** The exact message the last test carried, and where it went. Any edit makes it stale. */
  const [tested, setTested] = useState<{ key: string; to: string } | null>(null);
  const [busy, setBusy] = useState<"count" | "test" | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [run, setRun] = useState<Run | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const stop = useRef(false);
  /** Changing the audience while a count is on its way makes that count someone else's: it is dropped. */
  const audienceVersion = useRef(0);

  const needsDays = segment === "signed_in_within" || segment === "not_signed_in_for";
  const audience = { segment, days: needsDays ? Number(days) : null };
  const audienceReady = !!segment && (!needsDays || /^[1-9]\d{0,3}$/.test(days));
  const key = JSON.stringify(content);
  const testIsCurrent = tested?.key === key;
  const sending = run?.state === "sending" || run?.state === "stopping";
  const locked = sending || busy !== null;
  const written = !!content.subject.trim() && !!content.body.trim();
  const ready = !!count && count.willReceive > 0 && count.postalAddress !== false && !!count.from && testIsCurrent;

  const edit = (field: keyof typeof content) => (e: { target: { value: string } }) => setContent((c) => ({ ...c, [field]: e.target.value }));
  const changeAudience = (apply: () => void) => { audienceVersion.current++; apply(); setCount(null); };

  const attempt = async (step: "count" | "test", work: () => Promise<void>) => {
    setBusy(step);
    setProblem(null);
    try { await work(); } catch (e) { setProblem((e as Error).message); } finally { setBusy(null); }
  };
  const countNow = () => attempt("count", async () => {
    const version = audienceVersion.current;
    const answer = await call<Count>({ action: "preview", ...audience });
    if (version === audienceVersion.current) setCount(answer);
  });
  const testNow = () => attempt("test", async () => {
    const { sentTo } = await call<{ sentTo: string }>({ action: "test", ...content });
    setTested({ key, to: sentTo });
  });

  const sendNow = async () => {
    if (!count) return;
    setConfirming(false);
    setProblem(null);
    stop.current = false;
    const total = { sent: 0, failed: 0, skipped: 0 };
    const show = (state: Run["state"], note?: string) => setRun({ ...total, state, note });
    const again = "People who already got it will not get it twice if you count and send again.";
    show("sending");
    try {
      for (let after: string | null = null; ; ) {
        const batch: Batch = await call<Batch>({ action: "send", ...audience, ...content, confirmed: count.willReceive, ...(after ? { after } : {}) });
        if (batch.changed) {
          setCount({ ...count, ...(batch as unknown as Count) });
          setRun(null);
          setProblem("The number of people changed since you counted. Nothing was sent. Check the new number, then send.");
          return;
        }
        total.sent += batch.sent; total.failed += batch.failed; total.skipped += batch.skipped;
        const refused = batch.failures?.length ? `The email provider said: ${batch.failures.join(" / ")}` : undefined;
        if (batch.stopped) { show("stopped", `The opt-out check stopped answering. ${again}`); break; }
        // Nobody in this group got through: a setting is wrong, and going on would fail for everyone.
        if (batch.sent === 0 && batch.failed > 0) { show("stopped", refused); break; }
        if (!batch.next) { show("done", refused); break; }
        if (stop.current) { show("stopped", again); break; }
        after = batch.next;
        show("sending");
      }
    } catch (e) {
      show("stopped", `${(e as Error).message} The last group may have left. ${again}`);
    }
    setCount(null); // Whatever happened, the old number no longer holds.
  };

  return (
    <Card className="rounded-2xl border-border/60 shadow-none">
      <CardHeader>
        <CardTitle className="flex items-center gap-2"><Send className="h-5 w-5" />Broadcast Email</CardTitle>
        <CardDescription>Choose who, check the number, send yourself a test, then send.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        <fieldset disabled={locked} className="space-y-3">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
            <div className="flex-1 space-y-2">
              <Label htmlFor="broadcast-segment">Who gets it</Label>
              <Select value={segment} onValueChange={(v) => changeAudience(() => setSegment(v))} disabled={locked}>
                <SelectTrigger id="broadcast-segment"><SelectValue placeholder="Choose a group" /></SelectTrigger>
                <SelectContent>{SEGMENTS.map((s) => <SelectItem key={s.value} value={s.value}>{s.label}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            {needsDays && (
              <div className="space-y-2 sm:w-28">
                <Label htmlFor="broadcast-days">Days</Label>
                <Input id="broadcast-days" inputMode="numeric" value={days} onChange={(e) => changeAudience(() => setDays(e.target.value.trim()))} />
              </div>
            )}
            <Button variant="outline" onClick={countNow} disabled={!audienceReady || locked}>
              {busy === "count" && <KretopiaSpinner className="mr-2 h-4 w-4" />}Count
            </Button>
          </div>
          {needsDays && <p className="text-xs text-muted-foreground">Based on the last sign-in. Someone who never signs out can look absent while they still use Kretopia.</p>}
        </fieldset>

        {count && (
          <div data-testid="broadcast-count" className="space-y-1 rounded-xl border border-border/60 bg-muted/30 p-4 text-sm">
            <p className="text-base font-semibold text-foreground">{people(count.willReceive)} will get this email</p>
            <p className="text-muted-foreground">{people(count.matched)} in this group.</p>
            {Object.entries(count.skipped).map(([reason, n]) => <p key={reason} className="text-muted-foreground">{people(n)} left out: {REASONS[reason] ?? reason}.</p>)}
            {count.from ? <p className="text-muted-foreground">From {count.from}</p> : <p className="text-destructive">The sender is not set up yet, so nothing can be sent.</p>}
            {count.postalAddress === false && <p className="text-destructive">The company's postal address is not set yet, so only a test can be sent.</p>}
          </div>
        )}

        <fieldset disabled={locked} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="broadcast-subject">Subject Line</Label>
            <Input id="broadcast-subject" value={content.subject} onChange={edit("subject")} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="broadcast-body">Email Body</Label>
            <Textarea id="broadcast-body" rows={8} placeholder="Use line breaks for paragraphs. Each person is greeted by name." value={content.body} onChange={edit("body")} />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="broadcast-cta">Button Text (optional)</Label>
              <Input id="broadcast-cta" value={content.ctaText} onChange={edit("ctaText")} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="broadcast-cta-url">Button URL</Label>
              <Input id="broadcast-cta-url" placeholder="https://www.kretopia.com" value={content.ctaUrl} onChange={edit("ctaUrl")} />
            </div>
          </div>
        </fieldset>

        <div aria-live="polite" className="space-y-2 text-sm">
          {problem && <p role="alert" className="text-destructive">{problem}</p>}
          {testIsCurrent && <p className="text-muted-foreground">Test sent to {tested.to}. Read it before you send.</p>}
          {tested && !testIsCurrent && <p className="text-muted-foreground">The message changed since your test. Send a new test.</p>}
          {run && (
            <div data-testid="broadcast-run">
              <p className="font-medium text-foreground">
                {{ sending: "Sending", stopping: "Stopping after this group", done: "Finished", stopped: "Stopped" }[run.state]}: {run.sent} sent, {run.failed} failed, {run.skipped} left out.
              </p>
              {run.note && <p className="text-muted-foreground">{run.note}</p>}
              {sending && <p className="text-muted-foreground">Keep this page open until it finishes.</p>}
            </div>
          )}
        </div>

        <div className="flex flex-wrap gap-3">
          <Button variant="outline" onClick={testNow} disabled={!written || locked}>
            {busy === "test" && <KretopiaSpinner className="mr-2 h-4 w-4" />}Send a test to me
          </Button>
          {sending ? (
            <Button variant="outline" disabled={run?.state === "stopping"} onClick={() => { stop.current = true; setRun((r) => (r ? { ...r, state: "stopping" } : r)); }}>
              <KretopiaSpinner className="mr-2 h-4 w-4" />Stop
            </Button>
          ) : (
            <Button onClick={() => setConfirming(true)} disabled={!ready || locked}><Send className="mr-2 h-4 w-4" />Send</Button>
          )}
        </div>
        {!ready && !sending && <p className="text-xs text-muted-foreground">Send opens once you have counted the people and sent yourself a test of this exact message.</p>}

        <AlertDialog open={confirming} onOpenChange={setConfirming}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Send to {people(count?.willReceive ?? 0)}?</AlertDialogTitle>
              <AlertDialogDescription>“{content.subject.trim()}”, from {count?.from}. An email that has left cannot be taken back.</AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Cancel</AlertDialogCancel>
              <AlertDialogAction onClick={sendNow}>Send to {people(count?.willReceive ?? 0)}</AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </CardContent>
    </Card>
  );
}
