import { useState } from "react";
import { format, formatDistanceToNowStrict } from "date-fns";
import { Copy, Link2, UserMinus } from "lucide-react";
import { toast } from "sonner";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { KretopiaLoader, KretopiaSpinner } from "@/components/brand/KretopiaLoader";
import { FeaturePanel } from "@/components/features/kit/FeaturePanel";
import { APP_URL } from "@/lib/constants";
import { KREPAY_CTA, KREPAY_CTA_QUIET } from "@/lib/krePayCta";
import { MV2_MAX_BPS, bpsToPercent, parsePercentToBps, type Bearer } from "@/lib/managerV2";
import { useTalentProfiles } from "../useTalentManager";
import { TermsPreview } from "./TermsPreview";
import { useCreateInvitation, useEndRepresentation, useInvitations, useProposeTerms, useRepresentations, useRevokeInvitation, type InvitationRow, type RepresentationRow } from "./useManagerV2";

const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]?.toUpperCase()).join("") || "?";

function latestAccepted(r: RepresentationRow) {
  return [...r.representation_terms].filter((t) => t.accepted_at).sort((a, b) => b.version - a.version)[0] ?? null;
}
function pending(r: RepresentationRow) {
  return r.representation_terms.find((t) => !t.accepted_at) ?? null;
}
function invitationState(i: InvitationRow): "accepted" | "revoked" | "declined" | "expired" | "open" {
  if (i.accepted_representation_id) return "accepted";
  if (i.revoked_at) return "revoked";
  if (i.declined_at) return "declined";
  return new Date(i.expires_at).getTime() <= Date.now() ? "expired" : "open";
}

/** A rate and who bears it: the form used both to invite and to propose new terms. Refuses what the database would refuse. */
function TermsForm({ idPrefix, busy, submitLabel, onSubmit }: { idPrefix: string; busy: boolean; submitLabel: string; onSubmit: (bps: number, bearer: Bearer) => void }) {
  const [pct, setPct] = useState("10");
  const [bearer, setBearer] = useState<Bearer>("talent");
  const bps = parsePercentToBps(pct);
  return (
    <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); if (bps !== null) onSubmit(bps, bearer); }}>
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <Label htmlFor={`${idPrefix}-rate`}>Commission (%)</Label>
          <Input id={`${idPrefix}-rate`} inputMode="decimal" value={pct} onChange={(e) => setPct(e.target.value)} aria-invalid={bps === null} aria-describedby={`${idPrefix}-help`} className="min-h-12" />
          <p id={`${idPrefix}-help`} className={bps === null ? "mt-1 text-xs text-destructive" : "mt-1 text-xs text-muted-foreground"} role={bps === null ? "alert" : undefined}>
            {bps === null ? `Enter a rate between 0 and ${bpsToPercent(MV2_MAX_BPS)}, with at most two decimals.` : `Maximum ${bpsToPercent(MV2_MAX_BPS)}. A rate change applies only to jobs created after the talent accepts it.`}
          </p>
        </div>
        <fieldset>
          <legend className="text-sm font-medium">Who bears it</legend>
          <div className="mt-1 grid gap-2">
            {([["talent", "Deducted from the talent's share", "The client's price does not change."], ["client", "Added to the client's price", "The talent keeps their whole rate."]] as const).map(([v, t, d]) => (
              <label key={v} className="flex min-h-12 cursor-pointer items-start gap-2 rounded-xl border border-border/70 p-2 text-sm has-[:checked]:border-primary">
                <input type="radio" name={`${idPrefix}-bearer`} value={v} checked={bearer === v} onChange={() => setBearer(v)} className="mt-1" />
                <span><span className="block font-medium">{t}</span><span className="block text-xs text-muted-foreground">{d}</span></span>
              </label>
            ))}
          </div>
        </fieldset>
      </div>
      {bps !== null && <TermsPreview bps={bps} bearer={bearer} title="Preview of what the talent will see" />}
      <Button type="submit" className={KREPAY_CTA} disabled={busy || bps === null}>{busy && <KretopiaSpinner />}{submitLabel}</Button>
    </form>
  );
}

/** Roster and invitations in one place: who I represent on which terms, what I have asked, and the way to end or change an agreement. */
export function RepresentationTab({ managerId }: { managerId: string }) {
  const reps = useRepresentations(managerId);
  const profiles = useTalentProfiles((reps.data ?? []).map((r) => r.talent_user_id)).data ?? {};
  const invites = useInvitations(managerId);
  const [link, setLink] = useState<{ url: string; expires: string } | null>(null);
  const [ending, setEnding] = useState<RepresentationRow | null>(null);
  const [proposing, setProposing] = useState<string | null>(null);
  const create = useCreateInvitation((r) => {
    if (!r) return;
    setLink({ url: `${APP_URL}/representation/${r.token}`, expires: r.expires_at });
    toast.success("Invitation ready. Copy the link now: it is shown only once.");
  });
  const revoke = useRevokeInvitation();
  const end = useEndRepresentation();
  const propose = useProposeTerms();

  if (reps.isLoading || invites.isLoading) return <div className="py-10"><KretopiaLoader label="Loading your representations" /></div>;
  if (reps.isError || invites.isError) {
    return (
      <FeaturePanel title="Representation isn't available yet">
        <p role="alert" className="text-sm text-muted-foreground">We couldn't load this section. Nothing was changed. If this keeps happening, the feature may not be switched on for your account yet.</p>
        <Button className={`${KREPAY_CTA} mt-3`} onClick={() => { void reps.refetch(); void invites.refetch(); }}>Try again</Button>
      </FeaturePanel>
    );
  }
  const live = (reps.data ?? []).filter((r) => r.status !== "ended");
  const endedCount = (reps.data ?? []).length - live.length;

  const copy = async () => {
    if (!link) return;
    try { await navigator.clipboard.writeText(link.url); toast.success("Link copied."); } catch { toast.error("Couldn't copy. Select the link and copy it by hand."); }
  };

  return (
    <div className="space-y-4">
      <FeaturePanel title="Invite a creative" description="Each invitation carries the exact terms. The talent sees them, with an example, before accepting, and can leave at any time.">
        <TermsForm idPrefix="mv2-invite" busy={create.isPending} submitLabel="Create invitation link" onSubmit={(bps, bearer) => create.mutate({ p_commission_bps: bps, p_base: "talent_net", p_bearer: bearer, p_ttl_days: 14 })} />
        {link && (
          <div className="mt-4 rounded-2xl border border-primary/40 bg-primary/5 p-3" data-testid="new-invite-link">
            <p className="flex items-center gap-2 text-sm font-semibold"><Link2 className="h-4 w-4" aria-hidden="true" />Your invitation link</p>
            <p className="mt-1 break-all font-mono text-xs">{link.url}</p>
            <p className="mt-1 text-xs text-muted-foreground">Valid until {format(new Date(link.expires), "d MMM yyyy, HH:mm")}. Anyone signed in who opens it can accept, so send it only to the person you mean. It is not shown again.</p>
            <Button type="button" variant="outline" className={`${KREPAY_CTA_QUIET} mt-2`} onClick={() => void copy()}><Copy className="h-4 w-4" aria-hidden="true" />Copy link</Button>
          </div>
        )}
      </FeaturePanel>

      <FeaturePanel title="Represented talents" description="Only talents who accepted your terms appear here.">
        {live.length === 0 ? (
          <p className="text-sm text-muted-foreground">No one yet. Create an invitation above and send the link.</p>
        ) : (
          <ul className="space-y-2">
            {live.map((r) => {
              const p = profiles[r.talent_user_id];
              const t = latestAccepted(r);
              const pend = pending(r);
              return (
                <li key={r.id} className="rounded-2xl border border-border/70 bg-background/40 p-3">
                  <div className="flex flex-wrap items-center gap-3">
                    <Avatar className="size-10"><AvatarImage src={p?.avatar_url ?? undefined} alt="" /><AvatarFallback>{initials(p?.full_name ?? "")}</AvatarFallback></Avatar>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold">{p?.full_name ?? "Talent (profile not public)"}</p>
                      <p className="text-xs text-muted-foreground">{t ? `${bpsToPercent(t.commission_bps)} · ${t.bearer === "talent" ? "deducted from the talent's share" : "added to the client's price"} · v${t.version}` : "Terms not accepted yet"}</p>
                    </div>
                    <Badge variant={r.status === "paused" ? "secondary" : "default"}>{r.status === "paused" ? "Paused by the talent" : "Active"}</Badge>
                  </div>
                  {pend && <p className="mt-2 text-xs text-muted-foreground">Waiting for the talent: {bpsToPercent(pend.commission_bps)} (v{pend.version}). The current terms stay in force until they accept.</p>}
                  <div className="mt-2 flex flex-wrap gap-2">
                    {!pend && <Button type="button" variant="outline" className={KREPAY_CTA_QUIET} onClick={() => setProposing(proposing === r.id ? null : r.id)} aria-expanded={proposing === r.id}>Propose new terms</Button>}
                    <Button type="button" variant="outline" className={KREPAY_CTA_QUIET} onClick={() => setEnding(r)}><UserMinus className="h-4 w-4" aria-hidden="true" />End representation</Button>
                  </div>
                  {proposing === r.id && !pend && (
                    <div className="mt-3 border-t border-border/60 pt-3">
                      <TermsForm idPrefix={`mv2-propose-${r.id}`} busy={propose.isPending} submitLabel="Send proposal" onSubmit={(bps, bearer) => propose.mutate({ p_representation: r.id, p_commission_bps: bps, p_base: "talent_net", p_bearer: bearer }, { onSuccess: () => setProposing(null) })} />
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
        {endedCount > 0 && <p className="mt-3 text-xs text-muted-foreground">{endedCount} ended representation{endedCount === 1 ? "" : "s"}. Past records are kept as they were.</p>}
      </FeaturePanel>

      <FeaturePanel title="Invitations" description="Links you created. A link can be withdrawn until it is accepted.">
        {(invites.data ?? []).length === 0 ? (
          <p className="text-sm text-muted-foreground">No invitation yet.</p>
        ) : (
          <ul className="divide-y divide-border/60">
            {(invites.data ?? []).map((i) => {
              const st = invitationState(i);
              return (
                <li key={i.id} className="flex min-h-12 flex-wrap items-center justify-between gap-2 py-2 text-sm">
                  <span>{bpsToPercent(i.commission_bps)} · {i.bearer === "talent" ? "from the talent's share" : "on top for the client"} · {st === "open" ? `expires in ${formatDistanceToNowStrict(new Date(i.expires_at))}` : st}</span>
                  {st === "open" && <Button type="button" variant="outline" className={KREPAY_CTA_QUIET} disabled={revoke.isPending} onClick={() => revoke.mutate({ p_invitation: i.id })}>Withdraw</Button>}
                </li>
              );
            })}
          </ul>
        )}
      </FeaturePanel>

      <AlertDialog open={!!ending} onOpenChange={(o) => { if (!o) setEnding(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>End this representation?</AlertDialogTitle>
            <AlertDialogDescription>It stops for new jobs. Commission lines already recorded stay as they are, and jobs already started keep the terms they started with. This can't be undone, but you can invite the talent again.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep it</AlertDialogCancel>
            <AlertDialogAction onClick={() => { if (ending) end.mutate({ p_representation: ending.id }); setEnding(null); }}>End representation</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
