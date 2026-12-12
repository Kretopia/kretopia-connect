# Manager Mode v2, managed jobs (WS3 slice 3): what was built (2026-12-12)

Branch `claude/ws3d-managed-jobs`. Go given by Noé on 12 Dec ("go on with P6"). Flag `FEATURE_MANAGER_V2` stays off. **The SQL is NOT applied anywhere** and the screens only work after `docs/security/MANAGER_V2_JOBS_PASTE.sql` is pasted (after `MANAGER_V2_PASTE.sql`).

## Flow
1. Ana (manager) opens **Jobs**, picks an active talent and one of her own clients, writes a title and brief, gives the **talent's rate** (before commission) and the currency (read-only when the client has one). The screen shows the split computed from the terms in force today.
2. `propose_managed_job` stores a **proposal only**, with a snapshot of the latest accepted terms. No project, no link, no money.
3. Bo (talent) sees it on `/representation` with the split computed **by the database** (`get_my_managed_jobs`), then Accepts or Declines.
4. `respond_managed_job(accept)` in ONE transaction: creates the Studio project (`created_by` = the manager; client name, currency, deadline, brief), adds Bo as an accepted `creative` collaborator, writes the `project_management_links` row carrying the snapshot terms, marks the proposal accepted. Decline creates nothing. If any insert is refused the whole accept rolls back and the proposal stays open.

## Rules enforced in the database (44 cases on a throwaway PostgreSQL 16, `scripts/test-manager-v2-sql.sh`, plus the 91 existing)
Only the representation's manager can propose, only for an **active** representation (paused/ended refused), only with their own client, currency must match the client's, amount > 0, at most 20 open proposals per representation. Only the talent can answer; a closed, withdrawn or answered proposal cannot be answered again; a representation that paused or ended since the proposal blocks acceptance. The terms stay the ones at proposal time even if new terms are accepted meanwhile. Users cannot insert, update or delete proposals directly; another manager, another talent and strangers read nothing; anon has no access. A deliberately broken guard makes the tests fail (checked).

## Choices I made without Ethan (change before pasting if wrong)
- **Money is never written.** `client_price`, `creative_payout`, `margin_*` and `budget` stay empty (they are also locked columns in the legacy backend). The agreed amount lives on the proposal only. Nothing is charged, held or paid.
- Who may tag a project: only this function, and only for a project it creates itself (manager = creator).
- The project shows the **client's name** (needed for the brief); nothing else about the client reaches the talent. The form says so.
- Defaults of the first script apply: D1 bearer from the terms (default talent), D3 cap 20%, D7 minimum = active manager profile. Ethan still owns these.
- Pause by the talent blocks new proposals and acceptance (same meaning as "no new managed jobs").

## NOT verified
- **The real backend.** The test stubs `projects` and `project_collaborators` with the real column names, but not their real constraints, triggers or RLS. Section 13 of the smoke checklist is the check. A real constraint failure rolls back cleanly and shows a generic error.
- Nothing is wired to the ledger: accepted jobs create the link, but no payment writes a commission line yet (needs the `capture-milestone-payment` hook, USD caveat, your go).
- The legal notes still apply: copy "you see the exact split on each job before you accept that job" is true only once this SQL is pasted.
- Screens checked in a throwaway preview with seeded data at 390 and 1440 px, Daylight and Midnight; not in the real signed-in app. No email or notification is sent to the talent when a proposal arrives (they see it on /representation); adding one is a separate go.
