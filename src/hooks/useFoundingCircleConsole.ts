import { useCallback } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { errorCode, friendlyError, type AuditEntry, type ConsoleOverview, type ReferralList, type EmailDryRun, type EmailTemplateId } from "@/lib/foundingCircle/console";

const KEY = ["founding-circle", "console"] as const;

// The console talks to the database only through the fc_* functions. The server decides who may call each one, so the page
// never trusts a client role: a person who is not staff gets fc_not_staff back and sees the "not on the review team" screen.
type Rpc = (fn: string, args?: Record<string, unknown>) => Promise<{ data: unknown; error: { message: string } | null }>;
const rpc: Rpc = (fn, args) => (supabase.rpc as unknown as Rpc)(fn, args ?? {});

export class ConsoleError extends Error {
  code: string | null;
  constructor(raw: string) { super(friendlyError(raw)); this.code = errorCode(raw); }
}

async function call<T>(fn: string, args?: Record<string, unknown>): Promise<T> {
  const { data, error } = await rpc(fn, args);
  if (error) throw new ConsoleError(error.message);
  return data as T;
}

export function useFoundingCircleConsole() {
  const qc = useQueryClient();
  const overview = useQuery<ConsoleOverview, ConsoleError>({
    queryKey: KEY,
    queryFn: () => call<ConsoleOverview>("fc_console_overview", {}),
    retry: (n, e) => e.code !== "fc_not_staff" && n < 1,
    staleTime: 15_000,
  });

  const act = useMutation<unknown, ConsoleError, { fn: string; args: Record<string, unknown> }>({
    mutationFn: ({ fn, args }) => call(fn, args),
    // Only refetch once the server has answered; nothing is shown as done until it is.
    // The whole console family, so an open history, application or referral list also reads what the server now holds.
    onSettled: () => qc.invalidateQueries({ queryKey: ["founding-circle"] }),
  });

  const run = useCallback((fn: string, args: Record<string, unknown>) => act.mutateAsync({ fn, args }), [act]);
  const audit = useCallback((candidate: string) => call<AuditEntry[]>("fc_console_audit", { p_candidate: candidate }), []);

  const application = useCallback((candidate: string) => call<{ application: Record<string, string>; consent_version: string; consent_at: string }>("fc_console_application", { p_candidate: candidate }), []);

  const referrals = useCallback((candidate: string) => call<ReferralList>("fc_console_referrals", { p_candidate: candidate }), []);

  // Read-only: the server marks it STABLE and it writes and sends nothing. Never goes through `run`, so it does not refresh the console.
  const emailDryRun = useCallback((template: EmailTemplateId) => call<EmailDryRun>("fc_email_dry_run", { p_template: template, p_limit: 2000 }), []);

  return {
    overview, run, audit, application, referrals, emailDryRun, busy: act.isPending,
    notStaff: overview.error?.code === "fc_not_staff",
  };
}
