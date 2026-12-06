import { useState } from "react";
import { Mail } from "lucide-react";
import { Button } from "@/components/ui/button";
import { InputOTP, InputOTPGroup, InputOTPSlot } from "@/components/ui/input-otp";
import { KretopiaSpinner } from "@/components/brand/KretopiaLoader";
import type { useGuestVerification } from "@/components/booking/useGuestVerification";

type Verification = ReturnType<typeof useGuestVerification>;

/** The six-digit code the guest received by email. Submits by itself when the sixth digit is typed. */
export function GuestCodeStep({ verification, onVerified, onBack }: { verification: Verification; onVerified: (token: string) => void; onBack: () => void }) {
  const [code, setCode] = useState("");
  const busy = verification.phase === "verifying";
  const submit = async (value: string) => {
    if (value.length !== 6 || busy) return;
    const token = await verification.submit(value);
    if (token) onVerified(token); else setCode("");
  };
  return (
    <div className="space-y-4" aria-live="polite">
      <div className="flex items-start gap-3">
        <Mail className="mt-0.5 h-5 w-5 shrink-0 text-muted-foreground" aria-hidden="true" />
        <div>
          <h2 className="text-base font-semibold text-foreground">Enter the code we emailed you</h2>
          <p className="text-sm text-muted-foreground">We sent a 6-digit code to <span className="break-all font-medium text-foreground">{verification.email}</span>. It works for 10 minutes.</p>
        </div>
      </div>
      <InputOTP maxLength={6} value={code} onChange={(v) => { setCode(v.replace(/\D/g, "")); if (v.length === 6) void submit(v.replace(/\D/g, "")); }} disabled={busy} autoFocus inputMode="numeric" pattern="[0-9]*" aria-label="6-digit code" containerClassName="justify-start">
        <InputOTPGroup>{[0, 1, 2, 3, 4, 5].map((i) => <InputOTPSlot key={i} index={i} className="h-12 w-11 text-lg" />)}</InputOTPGroup>
      </InputOTP>
      {verification.error && <p role="alert" className="text-sm text-destructive">{verification.error}</p>}
      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" variant="hero" className="min-h-11" disabled={code.length !== 6 || busy} onClick={() => void submit(code)}>
          {busy ? <><KretopiaSpinner className="h-4 w-4" /> Checking…</> : "Confirm"}
        </Button>
        <Button type="button" variant="ghost" className="min-h-11" disabled={verification.cooldown > 0 || busy} onClick={() => void verification.resend()}>
          {verification.cooldown > 0 ? `Send again in ${verification.cooldown}s` : "Send a new code"}
        </Button>
        <Button type="button" variant="ghost" className="min-h-11" disabled={busy} onClick={onBack}>Change email</Button>
      </div>
    </div>
  );
}
