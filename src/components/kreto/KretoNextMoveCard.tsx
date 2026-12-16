import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/contexts/AuthContext";
import { useProducerSignals } from "@/hooks/useProducerSignals";
import { isHidden, pickProducerMove, PRODUCER_HIDE_MS, type HiddenProducer, type ProducerKind } from "@/lib/kretoProducer";
import { logProducerEvent } from "@/lib/kretoProducerEvents";

const storageKey = (userId: string) => `kretopia:kreto-next-move-hidden:${userId}`;
const readHidden = (userId: string): HiddenProducer => {
  try { return JSON.parse(localStorage.getItem(storageKey(userId)) ?? "{}") as HiddenProducer; } catch { return {}; }
};

/**
 * Kreto's one proposed next move, above the chat (flag FEATURE_KRETO_PRODUCER). It says what is waiting, in one sentence made from real
 * fields, and opens the place where the person reviews it; Kreto does nothing on its own. "Draft it" hands the chat a request the
 * person can edit and send. Renders nothing while loading, when nothing is waiting, or when a signal could not be read.
 */
export function KretoNextMoveCard({ onDraft }: { onDraft: (prompt: string) => void }) {
  const { user } = useAuth();
  const userId = user?.id;
  const signals = useProducerSignals(userId);
  const [hidden, setHidden] = useState<HiddenProducer>(() => (userId ? readHidden(userId) : {}));
  useEffect(() => { if (userId) setHidden(readHidden(userId)); }, [userId]);

  const move = useMemo(() => {
    if (!signals.data) return null;
    const m = pickProducerMove(signals.data);
    return m && !isHidden(hidden, m.kind) ? m : null;
  }, [signals.data, hidden]);

  const kind: ProducerKind | undefined = move?.kind;
  useEffect(() => { if (kind) void logProducerEvent(kind, "shown"); }, [kind]);

  if (!move) return null;

  const notNow = () => {
    const next = { ...hidden, [move.kind]: Date.now() + PRODUCER_HIDE_MS };
    setHidden(next);
    if (userId) { try { localStorage.setItem(storageKey(userId), JSON.stringify(next)); } catch { /* hidden for this visit only */ } }
    void logProducerEvent(move.kind, "dismissed");
  };

  return (
    <section aria-label="Your next move" className="rounded-2xl border border-border bg-card p-4 sm:p-5" data-testid="kreto-next-move">
      <p className="text-[11px] font-semibold uppercase tracking-[0.15em] text-muted-foreground">Next move</p>
      <p className="mt-1.5 text-sm font-medium text-foreground">{move.sentence}</p>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <Button asChild size="sm" className="min-h-12 gap-1.5 px-5">
          <Link to={move.to} onClick={() => void logProducerEvent(move.kind, "opened")}>
            {move.cta}
            <ArrowRight className="h-4 w-4" aria-hidden />
          </Link>
        </Button>
        {move.draftPrompt && (
          <Button type="button" size="sm" variant="outline" className="min-h-12 px-5" onClick={() => { void logProducerEvent(move.kind, "drafted"); onDraft(move.draftPrompt!); }}>
            Draft it
          </Button>
        )}
        <Button type="button" size="sm" variant="ghost" className="min-h-12 px-4" onClick={notNow}>Not now</Button>
      </div>
    </section>
  );
}
