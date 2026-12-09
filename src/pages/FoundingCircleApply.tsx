import { useState } from "react";
import { Link, Navigate, useNavigate } from "react-router-dom";
import { SEO } from "@/components/SEO";
import { FeaturePageHeader } from "@/components/features/FeaturePageHeader";
import { StudioFeatureShell } from "@/components/studio-reference/StudioFeatureShell";
import { KretopiaLoader } from "@/components/brand/KretopiaLoader";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useAuth } from "@/hooks/useAuth";
import { useFeatureFlag } from "@/lib/featureFlags";
import { useFoundingCircleActions, useMyStatus, usePublicStatus } from "@/hooks/useFoundingCircle";
import { validateAnswers, type ApplicationAnswers } from "@/lib/foundingCircle/candidate";
import { PrivacyNotice } from "@/components/founding-circle/ProgrammeSections";
import { FORM, PRIVACY_NOTICE } from "@/content/foundingCircle";

/** The short form. Closed unless the flag is on AND the server says a cohort is open with approved rules; the server re-checks both on submit. */
export default function FoundingCircleApply() {
  const enabled = useFeatureFlag("FEATURE_FOUNDING_CIRCLE");
  const applyFlag = useFeatureFlag("FEATURE_FOUNDING_CIRCLE_APPLY");
  const live = enabled && applyFlag;
  const { user, loading } = useAuth();
  const navigate = useNavigate();
  const status = usePublicStatus(live);
  const mine = useMyStatus(user?.id, live);
  const { apply } = useFoundingCircleActions(user?.id);
  const [a, setA] = useState<Partial<ApplicationAnswers>>({ availability: "" });
  const [consent, setConsent] = useState(false);
  const [touched, setTouched] = useState(false);
  if (!live) return <Navigate to={enabled ? "/founding-circle" : "/"} replace />;
  if (mine.data?.candidate) return <Navigate to="/founding-circle/status" replace />;

  const errors = validateAnswers(a, consent);
  const set = (k: keyof ApplicationAnswers) => (e: { target: { value: string } }) => setA((p) => ({ ...p, [k]: e.target.value }));
  const submit = () => {
    setTouched(true);
    if (Object.keys(errors).length > 0 || !status.cohortId) return;
    apply.mutate({ cohort: status.cohortId, consentVersion: PRIVACY_NOTICE.version, answers: a as ApplicationAnswers }, { onSuccess: () => navigate("/founding-circle/status") });
  };

  let body: React.ReactNode;
  if (loading || status.loading) body = <KretopiaLoader label="Loading" />;
  else if (!user) body = <p className="text-sm text-muted-foreground">{FORM.signIn} <Link className="underline" to="/auth?redirect=/founding-circle/apply">Sign in</Link></p>;
  else if (!status.open) body = <p role="status" className="text-sm text-muted-foreground">{FORM.closed} <Link className="underline" to="/founding-circle">Explore the programme</Link></p>;
  else body = (
    <form className="max-w-xl space-y-4" noValidate onSubmit={(e) => { e.preventDefault(); submit(); }}>
      <p className="text-sm text-muted-foreground">{FORM.intro}</p>
      <Field id="fc-discipline" label={FORM.discipline.label} hint={FORM.discipline.hint} error={touched ? errors.discipline : undefined}>
        <Input id="fc-discipline" value={a.discipline ?? ""} onChange={set("discipline")} maxLength={FORM.discipline.max} aria-invalid={touched && !!errors.discipline} />
      </Field>
      <Field id="fc-basedin" label={FORM.basedIn.label} hint={FORM.basedIn.hint} error={touched ? errors.based_in : undefined}>
        <Input id="fc-basedin" value={a.based_in ?? ""} onChange={set("based_in")} maxLength={FORM.basedIn.max} aria-invalid={touched && !!errors.based_in} />
      </Field>
      <fieldset className="space-y-2">
        <legend className="text-sm font-medium text-foreground">{FORM.availability.label}</legend>
        {FORM.availability.options.map((o) => (
          <label key={o.value} className="flex min-h-11 items-center gap-2 text-sm text-foreground">
            <input type="radio" name="availability" value={o.value} checked={a.availability === o.value} onChange={set("availability")} className="h-4 w-4" />
            {o.label}
          </label>
        ))}
        {touched && errors.availability && <p role="alert" className="text-sm text-destructive">{errors.availability}</p>}
      </fieldset>
      <Field id="fc-link" label={FORM.workLink.label} hint={FORM.workLink.hint} error={touched ? errors.work_link : undefined}>
        <Input id="fc-link" inputMode="url" value={a.work_link ?? ""} onChange={set("work_link")} maxLength={FORM.workLink.max} aria-invalid={touched && !!errors.work_link} />
      </Field>
      <Field id="fc-why" label={FORM.why.label} error={touched ? errors.why : undefined}>
        <Textarea id="fc-why" rows={3} value={a.why ?? ""} onChange={set("why")} maxLength={FORM.why.max} />
      </Field>
      <PrivacyNotice />
      <div className="flex items-start gap-2">
        <Checkbox id="fc-consent" checked={consent} onCheckedChange={(v) => setConsent(v === true)} className="mt-0.5" />
        <Label htmlFor="fc-consent" className="text-sm leading-snug">{FORM.consent}</Label>
      </div>
      {touched && errors.consent && <p role="alert" className="text-sm text-destructive">{errors.consent}</p>}
      {apply.error && <p role="alert" className="text-sm text-destructive">{apply.error.message}</p>}
      <Button type="submit" className="min-h-11" disabled={apply.isPending}>{FORM.submit}</Button>
    </form>
  );

  return (
    <div className="min-h-screen bg-background">
      <SEO title="Apply to the Founding Circle | Kretopia" description="The short application form." noindex />
      <FeaturePageHeader eyebrow="Founding Circle" title={FORM.title} subtitle="Free, optional programme." compact />
      <StudioFeatureShell as="main">{body}</StudioFeatureShell>
    </div>
  );
}

function Field({ id, label, hint, error, children }: { id: string; label: string; hint?: string; error?: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      {children}
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    </div>
  );
}
