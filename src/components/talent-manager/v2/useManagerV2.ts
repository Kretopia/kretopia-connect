import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { describeManagerError, type Bearer, type LedgerRow, type TermsBase } from "@/lib/managerV2";

// The v2 tables and functions exist only after docs/security/MANAGER_V2_PASTE.sql is applied, so the generated types do not know them.
// This is the one place that talks to them; every other file gets typed rows from here.
type Result<T> = Promise<{ data: T | null; error: { message?: string } | null }>;
interface Query<T> extends PromiseLike<{ data: T[] | null; error: { message?: string } | null }> {
  select: (cols: string) => Query<T>;
  eq: (col: string, v: unknown) => Query<T>;
  order: (col: string, o?: { ascending: boolean }) => Query<T>;
  limit: (n: number) => Query<T>;
  insert: (row: Record<string, unknown>) => Query<T>;
  delete: () => Query<T>;
}
interface Loose {
  from: <T>(table: string) => Query<T>;
  rpc: <T>(fn: string, args?: Record<string, unknown>) => Result<T>;
}
const db = supabase as unknown as Loose;

export interface RepresentationRow {
  id: string;
  talent_user_id: string;
  status: "invited" | "active" | "paused" | "ended";
  accepted_at: string | null;
  ended_at: string | null;
  end_reason: string | null;
  representation_terms: { version: number; commission_bps: number; base: TermsBase; bearer: Bearer; accepted_at: string | null }[];
}
export interface InvitationRow {
  id: string;
  invitee_user_id: string | null;
  commission_bps: number;
  base: TermsBase;
  bearer: Bearer;
  expires_at: string;
  revoked_at: string | null;
  declined_at: string | null;
  accepted_representation_id: string | null;
  created_at: string;
}
export interface LedgerLine extends LedgerRow { manager_id: string; talent_user_id: string; project_id: string; rate_bps: number }
export interface ClientRow { id: string; name: string; company: string | null; email: string | null; currency: string | null; notes: string | null; created_at: string }
export interface MyRepresentation {
  representation_id: string; status: "active" | "paused"; manager_name: string | null; organization: string | null; accepted_at: string | null;
  terms_id: string | null; version: number | null; commission_bps: number | null; base: TermsBase | null; bearer: Bearer | null; effective_from: string | null;
  pending_terms_id: string | null; pending_commission_bps: number | null; pending_base: TermsBase | null; pending_bearer: Bearer | null;
}
export type JobStatus = "proposed" | "accepted" | "declined" | "withdrawn";
/** What the manager reads: their own proposals (RLS). */
export interface ManagerJobRow { id: string; representation_id: string; talent_user_id: string; client_id: string | null; title: string; amount_minor: number; currency: string; deadline: string | null; status: JobStatus; project_id: string | null; created_at: string; decided_at: string | null }
/** What the talent reads: the proposal with the split the database computed from the terms snapshot. */
export interface MyJobProposal {
  id: string; status: JobStatus; title: string; brief: string | null; amount_minor: number; currency: string; deadline: string | null; created_at: string; decided_at: string | null; project_id: string | null;
  manager_name: string | null; organization: string | null; commission_bps: number; bearer: Bearer; base: TermsBase; terms_version: number;
  talent_minor: number; manager_minor: number; client_extra_minor: number;
}
export interface InvitationPreview { state: "open" | "used" | "revoked" | "declined" | "expired" | "not_found"; manager_name: string | null; organization: string | null; commission_bps: number | null; base: TermsBase | null; bearer: Bearer | null; scope: string | null; expires_at: string | null }

const fail = (e: unknown) => toast.error(describeManagerError(e));
const ok = <T,>(r: { data: T | null; error: { message?: string } | null }): T => { if (r.error) throw r.error; return r.data as T; };

export const mv2Keys = {
  reps: (m?: string) => ["mv2-reps", m] as const,
  invites: (m?: string) => ["mv2-invites", m] as const,
  clients: (m?: string) => ["mv2-clients", m] as const,
  ledger: (u?: string) => ["mv2-ledger", u] as const,
  mine: (u?: string) => ["mv2-mine", u] as const,
  jobs: (m?: string) => ["mv2-jobs", m] as const,
  myJobs: (u?: string) => ["mv2-my-jobs", u] as const,
};

export function useRepresentations(managerId: string | undefined) {
  return useQuery({
    queryKey: mv2Keys.reps(managerId), enabled: !!managerId, retry: false,
    queryFn: async () => ok<RepresentationRow[]>(await db.from<RepresentationRow>("manager_representations").select("id, talent_user_id, status, accepted_at, ended_at, end_reason, representation_terms(version, commission_bps, base, bearer, accepted_at)").eq("manager_id", managerId!).order("created_at", { ascending: false }) as never) ?? [],
  });
}
export function useInvitations(managerId: string | undefined) {
  return useQuery({
    queryKey: mv2Keys.invites(managerId), enabled: !!managerId, retry: false,
    queryFn: async () => ok<InvitationRow[]>(await db.from<InvitationRow>("manager_invitations").select("id, invitee_user_id, commission_bps, base, bearer, expires_at, revoked_at, declined_at, accepted_representation_id, created_at").eq("manager_id", managerId!).order("created_at", { ascending: false }).limit(50) as never) ?? [],
  });
}
export function useManagerClients(managerId: string | undefined) {
  return useQuery({
    queryKey: mv2Keys.clients(managerId), enabled: !!managerId, retry: false,
    queryFn: async () => ok<ClientRow[]>(await db.from<ClientRow>("manager_clients").select("id, name, company, email, currency, notes, created_at").eq("manager_id", managerId!).order("created_at", { ascending: false }) as never) ?? [],
  });
}
/** The ledger lines the signed-in user may see (RLS: their own as manager or as talent). Failure stays a failure, never zero. */
export function useLedger(userId: string | undefined) {
  return useQuery({
    queryKey: mv2Keys.ledger(userId), enabled: !!userId, retry: false,
    queryFn: async () => ok<LedgerLine[]>(await db.from<LedgerLine>("commission_ledger").select("id, kind, currency, base_minor, commission_minor, livemode, related_id, recorded_at, manager_id, talent_user_id, project_id, rate_bps").order("recorded_at", { ascending: false }).limit(500) as never) ?? [],
  });
}
export function useMyRepresentation(userId: string | undefined) {
  return useQuery({
    queryKey: mv2Keys.mine(userId), enabled: !!userId, retry: false,
    queryFn: async (): Promise<MyRepresentation | null> => {
      const rows = ok(await db.rpc<MyRepresentation[]>("get_my_representation"));
      return rows?.[0] ?? null;
    },
  });
}
export function useManagerJobs(managerId: string | undefined) {
  return useQuery({
    queryKey: mv2Keys.jobs(managerId), enabled: !!managerId, retry: false,
    queryFn: async () => ok<ManagerJobRow[]>(await db.from<ManagerJobRow>("managed_job_proposals").select("id, representation_id, talent_user_id, client_id, title, amount_minor, currency, deadline, status, project_id, created_at, decided_at").eq("manager_id", managerId!).order("created_at", { ascending: false }).limit(100) as never) ?? [],
  });
}
export function useMyManagedJobs(userId: string | undefined) {
  return useQuery({
    queryKey: mv2Keys.myJobs(userId), enabled: !!userId, retry: false,
    queryFn: async () => ok(await db.rpc<MyJobProposal[]>("get_my_managed_jobs")) ?? [],
  });
}
export function useInvitationPreview(token: string | undefined, userId: string | undefined) {
  return useQuery({
    queryKey: ["mv2-preview", token, userId], enabled: !!token && !!userId, retry: false,
    queryFn: async (): Promise<InvitationPreview> => {
      const rows = ok(await db.rpc<InvitationPreview[]>("get_manager_invitation", { p_token: token }));
      return rows?.[0] ?? { state: "not_found", manager_name: null, organization: null, commission_bps: null, base: null, bearer: null, scope: null, expires_at: null };
    },
  });
}

function useRpc<A extends Record<string, unknown>, T = unknown>(fn: string, invalidate: (qc: ReturnType<typeof useQueryClient>) => void, done?: (data: T | null) => void) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (args: A) => ok(await db.rpc<T>(fn, args)),
    onSuccess: (data) => { invalidate(qc); done?.(data); },
    onError: fail,
  });
}
const all = (qc: ReturnType<typeof useQueryClient>) => { for (const k of ["mv2-reps", "mv2-invites", "mv2-clients", "mv2-ledger", "mv2-mine", "mv2-preview", "mv2-jobs", "mv2-my-jobs"]) void qc.invalidateQueries({ queryKey: [k] }); };

export const useCreateInvitation = (done: (r: { token: string; expires_at: string } | null) => void) =>
  useRpc<{ p_commission_bps: number; p_base: TermsBase; p_bearer: Bearer; p_ttl_days: number }, { token: string; expires_at: string }[]>("manager_create_invitation", all, (rows) => done(rows?.[0] ?? null));
export const useRevokeInvitation = () => useRpc<{ p_invitation: string }>("manager_revoke_invitation", all, () => toast.success("Invitation withdrawn."));
export const useAcceptInvitation = (done: () => void) => useRpc<{ p_token: string }>("accept_manager_invitation", all, done);
export const useDeclineInvitation = (done: () => void) => useRpc<{ p_token: string }>("decline_manager_invitation", all, done);
export const useEndRepresentation = () => useRpc<{ p_representation: string; p_reason?: string }>("end_representation", all, () => toast.success("Representation ended. Past records are unchanged."));
export const usePauseRepresentation = () => useRpc<{ p_representation: string; p_paused: boolean }>("set_representation_paused", all);
export const useProposeTerms = () => useRpc<{ p_representation: string; p_commission_bps: number; p_base: TermsBase; p_bearer: Bearer }>("propose_representation_terms", all, () => toast.success("Proposal sent. It applies only if the talent accepts."));
export const useAcceptTerms = () => useRpc<{ p_terms: string }>("accept_representation_terms", all, () => toast.success("New terms accepted. They apply to jobs created from now on."));
export const useProposeJob = (done: () => void) =>
  useRpc<{ p_representation: string; p_client: string; p_title: string; p_brief: string | null; p_amount_minor: number; p_currency: string; p_deadline: string | null }>("propose_managed_job", all, () => { toast.success("Proposal sent. No project exists until the talent accepts."); done(); });
export const useWithdrawJob = () => useRpc<{ p_job: string }>("withdraw_managed_job", all, () => toast.success("Proposal withdrawn."));
export const useRespondJob = () => useRpc<{ p_job: string; p_accept: boolean }, string | null>("respond_managed_job", all, (id) => toast.success(id ? "Accepted. The project is now in your Studio." : "Declined. Nothing was created."));
export const useMarkPaidExternal = () => useRpc<{ p_accrual: string; p_reference: string }>("mark_commission_paid_external", all, () => toast.success("Recorded as settled outside Kretopia."));
export const useRaiseDispute = () => useRpc<{ p_ledger: string; p_reason: string }>("raise_commission_dispute", all, () => toast.success("Your question was sent. Kretopia support will review it."));

export function useSaveClient(managerId: string | undefined) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (c: { name: string; company?: string; email?: string; currency?: string; notes?: string }) => {
      const row = { manager_id: managerId, name: c.name.trim(), company: c.company?.trim() || null, email: c.email?.trim() || null, currency: c.currency?.trim().toUpperCase() || null, notes: c.notes?.trim() || null };
      const r = await (db.from<ClientRow>("manager_clients").insert(row) as unknown as Result<unknown>);
      if (r.error) throw r.error;
    },
    onSuccess: () => { void qc.invalidateQueries({ queryKey: ["mv2-clients"] }); toast.success("Client saved. Only you can see it."); },
    onError: fail,
  });
}
export function useDeleteClient() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => { const r = await (db.from<ClientRow>("manager_clients").delete().eq("id", id) as unknown as Result<unknown>); if (r.error) throw r.error; },
    onSuccess: () => { void qc.invalidateQueries({ queryKey: ["mv2-clients"] }); toast.success("Client removed."); },
    onError: fail,
  });
}
