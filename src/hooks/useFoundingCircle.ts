import { useCallback } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { errorCode, friendlyError } from "@/lib/foundingCircle/console";
import type { ApplicationAnswers, MyStatus, PublicStatus } from "@/lib/foundingCircle/candidate";

type Rpc = (fn: string, args?: Record<string, unknown>) => Promise<{ data: unknown; error: { message: string } | null }>;
const rpc: Rpc = (fn, args) => (supabase.rpc as unknown as Rpc)(fn, args ?? {});

export class FcError extends Error {
  code: string | null;
  constructor(raw: string) { super(friendlyError(raw)); this.code = errorCode(raw); }
}
async function call<T>(fn: string, args?: Record<string, unknown>): Promise<T> {
  const { data, error } = await rpc(fn, args);
  if (error) throw new FcError(error.message);
  return data as T;
}

const PUBLIC_KEY = ["founding-circle", "public"] as const;
const mineKey = (userId: string | undefined) => ["founding-circle", "mine", userId ?? "guest"] as const;

/** Whether applications are open. Fails CLOSED: any error reads as "not open", so a broken call never shows an Apply button. */
export function usePublicStatus(enabled: boolean) {
  const q = useQuery<PublicStatus, FcError>({
    queryKey: PUBLIC_KEY, enabled, staleTime: 60_000, retry: 1,
    queryFn: () => call<PublicStatus>("fc_public_status", {}),
  });
  return { open: q.data?.applications_open === true, cohortId: q.data?.cohort_id ?? null, loading: q.isLoading };
}

/** The signed-in person's own record. Keyed by user, so one account's view is never shown to the next. */
export function useMyStatus(userId: string | undefined, enabled: boolean) {
  return useQuery<MyStatus, FcError>({
    queryKey: mineKey(userId), enabled: enabled && !!userId, staleTime: 15_000, retry: 1,
    queryFn: () => call<MyStatus>("fc_my_status", {}),
  });
}

export function useFoundingCircleActions(userId: string | undefined) {
  const qc = useQueryClient();
  const refresh = () => qc.invalidateQueries({ queryKey: mineKey(userId) });
  const apply = useMutation<unknown, FcError, { cohort: string; consentVersion: string; answers: ApplicationAnswers }>({
    mutationFn: ({ cohort, consentVersion, answers }) => call("fc_submit_application", { p_cohort: cohort, p_consent_version: consentVersion, p_answers: answers }),
    onSettled: refresh,
  });
  const accept = useMutation<{ ok: boolean; error?: string }, FcError, string>({
    mutationFn: (candidate) => call("fc_accept_invitation", { p_candidate: candidate }),
    onSettled: refresh,
  });
  return { apply, accept, refetch: useCallback(refresh, [qc, userId]) };
}
