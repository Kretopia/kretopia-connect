import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { ConsoleStaff } from "@/lib/foundingCircle/console";

const ROLES: { id: ConsoleStaff["role"]; label: string }[] = [{ id: "reviewer", label: "Reviewer" }, { id: "backup", label: "Backup" }, { id: "appeal_contact", label: "Appeal contact" }];

/** Administrators only. Naming someone here is what allows them to review; reviewer, backup and appeal contact stay three different people per candidate. */
export function StaffPanel({ staff, isAdmin, busy, error, onSet }: {
  staff: ConsoleStaff[]; isAdmin: boolean; busy: boolean; error?: string | null; onSet: (username: string, role: ConsoleStaff["role"], active: boolean) => void;
}) {
  const [username, setUsername] = useState("");
  const [role, setRole] = useState<ConsoleStaff["role"]>("reviewer");
  return (
    <section className="space-y-3 rounded-2xl border border-border bg-card p-4" aria-label="Review team">
      <h2 className="text-sm font-semibold text-foreground">Review team</h2>
      {staff.length === 0 ? <p className="text-sm text-muted-foreground">Nobody is on the review team yet.</p> : (
        <ul className="divide-y divide-border">
          {staff.map((s) => (
            <li key={s.user_id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
              <span><span className="font-medium text-foreground">@{s.username ?? s.user_id.slice(0, 8)}</span> <span className="text-muted-foreground">· {ROLES.find((r) => r.id === s.role)?.label}{s.active ? "" : " · inactive"}</span></span>
              {isAdmin && <Button size="sm" variant="ghost" className="min-h-11 sm:min-h-0" disabled={busy || !s.username} onClick={() => s.username && onSet(s.username, s.role, !s.active)}>{s.active ? "Deactivate" : "Reactivate"}</Button>}
            </li>
          ))}
        </ul>
      )}
      {isAdmin ? (
        <form className="flex flex-wrap items-end gap-2" onSubmit={(e) => { e.preventDefault(); if (username.trim()) { onSet(username.trim().replace(/^@/, ""), role, true); setUsername(""); } }}>
          <div className="min-w-0 flex-1 space-y-1.5">
            <Label htmlFor="fc-staff-user">Username</Label>
            <Input id="fc-staff-user" value={username} onChange={(e) => setUsername(e.target.value)} placeholder="@username" autoComplete="off" />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="fc-staff-role">Role</Label>
            <select id="fc-staff-role" value={role} onChange={(e) => setRole(e.target.value as ConsoleStaff["role"])} className="h-10 min-h-11 rounded-md border border-input bg-background px-2 text-sm sm:min-h-10">
              {ROLES.map((r) => <option key={r.id} value={r.id}>{r.label}</option>)}
            </select>
          </div>
          <Button type="submit" className="min-h-11" disabled={busy || !username.trim()}>Add or update</Button>
        </form>
      ) : <p className="text-xs text-muted-foreground">Only an administrator can change the team.</p>}
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    </section>
  );
}
