# Migration health audit — 2026-12-10

Scope: read-only. Repo analysis only (no database, no provider, no deploy). Nothing here was applied or run against a live backend.
Inputs: `supabase/migrations/` (835 files, 2.2 MB), `drizzle/migrations/` (11 files, Lovable Cloud backend), existing paste/verify scripts in `docs/security/`.
Method: a throw-away static scanner (regex on comment-stripped SQL; script kept out of the repo, logic described below). **Static scans are indicators, not verdicts**: they cannot see dynamic SQL (`EXECUTE format(...)`) reliably, and cannot see anything applied outside the repo. The authoritative check is `docs/security/MIGRATION_HEALTH_READONLY.sql` run on each backend.

## 0. Bottom line

1. **The repo is not the complete history.** 835 files vs "~1000 applied this week/overall" (Noé's figure). At least ~165 applied migrations (or manual pastes) are not in the repo, or the count includes the Cloud backend. Several edge functions still read tables the repo drops (section 5). Until a ledger export is compared (`scripts/audit/compare_migrations.py`), no claim of "nothing regressed" can be made.
2. **No structural red flag in the repo itself**: ordering is monotonic, no object is used before it is created, no `DROP COLUMN`, 2 `RENAME`s (both safe/compatible), every `SECURITY DEFINER` function without `search_path` is fixed by a later `ALTER FUNCTION`.
3. **Real findings to act on**: 4 duplicate timestamps (9 files); 3 tables dropped in the repo but still queried by 6 edge functions; 15 permissive write policies surviving statically (7 service-role, 7 deliberate public forms, 1 `projects` insert to confirm live); 207 foreign keys without a supporting index (static estimate); the 21 newest migrations (3–9 Dec) lack explicit precheck/postcheck headers (new rule from this brief).
4. **Nothing was changed.** No history rewritten, squashed, renamed or reordered.

## 1. Count, order, timestamps

| Check | Result |
|---|---|
| Files | 835 (`20250930…` → `20261209160000_founding_circle_email_prep.sql`) |
| Lexicographic order = timestamp order | yes |
| By month | 2025-09:19, 10:163, 11:11, 12:54, 2026-01:19, 02:56, 03:59, 04:136, 05:115, 06:35, 07:7, 08:31, 09:63, 10:27, 11:11, 12:29 |
| Since 3 Dec 2026 | 28 files (KrePay ledger ×9, booking ×11, referral, meetings, founding circle ×5) |
| Duplicate timestamps | **4 versions, 9 files** (below) |

Duplicate versions (same 14-digit prefix):

| Version | Files |
|---|---|
| `20260910140000` | `close_icdb_role_claim_rewrite_gap`, `lock_manager_earnings_and_transfer_limit_rpcs` |
| `20260910150000` | `lock_projects_financial_columns_update`, `oauth_client_secret_rotation` |
| `20260910160000` | `ai_feature_rate_limit_infra`, `lock_profile_split_tables` |
| `20260915100000` | `agent_action_source_and_receipts`, `close_event_ticket_capacity_race_and_status_drift`, `document_call_transcript_host_only_visibility` |

Why it matters: the Supabase CLI ledger key is the version. A `supabase db push` / `migration up` records only one file per version and may refuse the second. Under manual paste this is harmless as long as **each file was pasted once**; the risk is that one of each pair was never applied. The comparison script lists these. **Do not rename** files that were already applied (would break the ledger); if a pair turns out half-applied, apply the missing one by paste and record it in the runbook.

Lovable-generated files (`<timestamp>_<uuid>.sql`) are mixed with hand-named ones; no action.

## 2. Row-level security

- Static scan: 426 tables created, 16 dropped. 14 tables looked like "no RLS": `activation_*` (4) and `fc_*` (10). **All 14 verified manually: RLS is enabled via `EXECUTE format('alter table … enable row level security')` loops** (`20261129100000_see_awards_activation_codes.sql:51`, `20261209100000_founding_circle_core.sql:351`), and those tables also `REVOKE ALL … FROM public, anon, authenticated`. So: 0 confirmed gaps in the repo. Live check: section 3 of the SQL script.
- Tables with RLS on and zero policies are deny-all for API roles. That is correct for service-only tables (activation, fc, ledgers) and wrong for anything the app reads with the user's JWT. The SQL script lists them (section 4) for a human to confirm.

## 3. Permissive policies and anon grants

- `USING (true)` / `WITH CHECK (true)`: 133 policy statements, 45 on writes. **30 of those 45 are dropped by name in a later migration** (e.g. `oauth_codes`/`oauth_tokens` "Service role manages…" had no `TO service_role`, so they applied to every role, and were dropped four days later in `20260211031317`; `deleted_credits`, `site_analytics`, `client_error_logs`, `agent_runs "anyone insert"` likewise). The static list that survives to the end of the repo history is **15**:
  - Service-role only (`TO service_role`, fine): `curated_stage_reminders_sent`, `agent_runs`, `profile_core/creative/business/media/account` (7).
  - Intentional public/anon inserts (forms, RSVPs, unsubscribe, share clicks): `email_unsubscribes`, `partner_signups`, `newsletter_subscribers` ("Anyone can subscribe"), `guest_rsvps`, `circle_guest_rsvps`, `event_share_clicks`, `partner_submissions` (authenticated) (7). These accept any row; abuse control (rate limit, captcha) is not RLS. Review for spam exposure, not for data leakage.
  - `projects` "Users can create their own projects" INSERT `WITH CHECK (true)` for authenticated (1): looks open, but `set_project_created_by_trigger` (`20251005013601`) forces `created_by = auth.uid()` on insert, so impersonating an owner is blocked; keep as a REVIEW item and confirm live with section 5 of the SQL script.
  - Caveat: a policy re-created under a different name, or removed by a dynamic `DROP POLICY` loop, is invisible to this scan. The live result of SQL section 5 is the truth.
- `GRANT … TO anon`: 103 statements. Three since 3 Dec, all deliberate public RPCs (`record_referral_visit`, `fc_public_status`, `fc_badge_for`). One broad item: `20251020015856` grants ALL on schema `net` (pg_net) to anon/authenticated — review whether the live DB still has it (SQL script section 8 shows table grants; pg_net functions are not covered, check `\df net.*` privileges by hand if wanted).
- Proposal only (RLS): nothing applied or drafted yet; any fix needs Noé's "go".

## 4. SECURITY DEFINER hygiene

323 files define such functions. Static scan found 10 definitions without `SET search_path` in the same statement (`generate_invite_codes`, `use_invite_code`, `update_community_member_count`, `update_challenge_entry_count`, `update_entry_vote_count`, and the pgmq email functions `enqueue_email`, `read_email_batch`, `delete_email`, `move_to_dlq`). **All are covered by later `ALTER FUNCTION … SET search_path`** (`20260623215804`, `20261009090000`) or `REVOKE … FROM PUBLIC` + `GRANT … TO service_role` (`20260413000526`). Live check: SQL script section 6.

`20261009090000_lock_down_public_definer_functions.sql` renames 14 original functions to `<name>_impl` and re-creates the original names as guard wrappers with the same signature. Both steps are guarded by `to_regprocedure`. Callers keep working; any caller of `*_impl` directly would be new. This is the only place the repo renames RPCs, and it was done compatibly.

## 5. Dropped objects still referenced by code

Tables dropped and **not re-created anywhere in the repo**, with live code references:

| Table | Dropped in | Referenced by |
|---|---|---|
| `verified_credits` | `20260406203637` | `connect-platform` (2×), `fetch-discogs-credits`, `fetch-musicbrainz-credits` |
| `portfolio_items` | `20260406203637` | `update-verification-score`, `generate-ice-breakers` |
| `challenge_achievements` | `20260301085402` | `finalize-challenges` |
| `spark_room_*`, `challenge_*` (rest) | `20260301085402` | re-created same day at `20260301235658` — OK |

Two explanations, and they differ in severity: (a) the live DB has these tables from a migration that is **not in the repo** (consistent with the ~165 missing migrations) → no bug, but repo is not reproducible; (b) they really are dropped → those functions fail at runtime for every call. SQL script section 11 style check: `select to_regclass('public.verified_credits'), to_regclass('public.portfolio_items'), to_regclass('public.challenge_achievements');` — run it, then decide. I did not touch the functions.

Columns: no `DROP COLUMN` in 835 files. One `RENAME COLUMN credits TO project_credits` (20251001032158); code reads `project_credits`. No type changes (`ALTER COLUMN … TYPE`): none. Enum changes: 19 `ADD VALUE` (additive).

## 6. Destructive statements

| Kind | Files | Note |
|---|---|---|
| `DROP TABLE` | 2 | 16 tables, March/April 2026 (section 5) |
| `DROP FUNCTION` | 13 | signature clean-ups |
| `DROP POLICY` | 173 | normal when rewriting policies; normal when rewriting policies (not individually verified) |
| `DROP TRIGGER` | 86 | idempotent re-creates |
| `DELETE FROM` | 19 | 2 since 3 Dec: expiry cleanup of booking guest tokens/challenges (`20261206140000`), availability rule replace (`20261206150000`) — scoped by `WHERE` |
| `TRUNCATE` | 4 files | **all four are `BEFORE TRUNCATE` guard triggers** on immutable ledgers (KrePay journal, booking activity, receipts, founding circle) — protective, not destructive |
| `REVOKE` | 108 | hardening |
| `RENAME` | 2 | section 4 and the column above |

No `DELETE FROM storage.*` (no bucket deletion). Nothing deletes user content outside expiry cleanup.

## 7. Indexes

- Static estimate: **207 foreign keys without an index whose leading column is the FK column** (covers inline `REFERENCES` and `ADD COLUMN … REFERENCES`; composite primary keys and unique constraints are not counted as indexes, so this over-reports). Impact: slow cascades/deletes and joins on large tables. Authoritative list: SQL script section 9 (uses `pg_index` and `pg_constraint`). Proposal: add indexes only for tables that are large or on hot paths, with `CREATE INDEX CONCURRENTLY IF NOT EXISTS` as paste scripts. Not done here (touches production schema).
- Invalid indexes (failed `CONCURRENTLY`): SQL script section 10.

## 8. Differences between the two backends

| | Legacy production backend | Lovable Cloud backend |
|---|---|---|
| History in repo | `supabase/migrations/` (835) — incomplete | `drizzle/migrations/` (11: `0000_public_presence_search_quota` … `0009_drop_ai_credit_config_public_read`) |
| How it changes | Noé's manual paste (CLI/MCP not usable) | Lovable pipeline |
| Hosts | everything user-facing | `username-auth`, public web search, Kreto control endpoint/ledger |
| Auto-generated schema files | n/a | regenerated empty (AGENTS.md) |

Consequence: a migration in `supabase/migrations/` is **never** applied to Cloud automatically, and a Cloud `drizzle` migration is never applied to legacy. Run the SQL script on both and compare section 1–2 outputs; they are expected to differ by design.

## 9. Migrations 3–9 December vs the new header rule

New rule: every migration has a header with precheck, postcheck and rollback.
- 28 files since 3 Dec. Fully compliant: 7 (all `founding_circle_*`). **21 have a rollback note but no explicit precheck/postcheck** (KrePay ledger series, booking series ×11, referral, meetings). 3 have no rollback text at all (`booking_payments_ledger`, `booking_trust`, `booking_metrics`). Already applied files are not edited; apply the rule from the next migration (WS3/WS4 drafts follow it).
- Files created for the founding circle prep belong to the parallel prompt; not touched.

## 10. What I could not check from here

Live ledger contents, live RLS/policy/grant state, whether duplicate-version pairs were both applied, whether the 3 "dropped" tables exist live, what the ~165 non-repo migrations contain, index usage. All covered by the script below.

## 11. How Noé verifies (read-only)

1. Run `docs/security/MIGRATION_HEALTH_READONLY.sql` in the SQL editor of **each** backend. Save the result grid as CSV. It reads catalogs only (no user rows) and cannot raise an error. Tested on a throw-away local PostgreSQL 16 with and without a ledger table.
2. In the same editor run `select version, name from supabase_migrations.schema_migrations order by version;` → export CSV → `python3 scripts/audit/compare_migrations.py ledger.csv`. It lists applied-not-in-repo, repo-not-applied (before/after the newest applied), and duplicate versions on both sides.
3. Run `select to_regclass('public.verified_credits'), to_regclass('public.portfolio_items'), to_regclass('public.challenge_achievements');`
4. Send me the three outputs (or paste into `docs/audit/`); I will turn them into the final verdict and fix list.

## 12. Regression smoke checklist (after every paste batch)

Run on production with two test accounts (A creator, B brand). Record pass/fail and screenshot at 390 px and 1440 px.

| # | Flow | Pass condition |
|---|---|---|
| 1 | Sign-up (email) and sign-in by `@username` | Account created, onboarding saves, owner profile row exists; username login returns generic error for unknown names |
| 2 | Profile visibility | Logged-out `/<username>` shows public-safe view only; no private fields; owner sees edit controls |
| 3 | Apply to a Studio project / opportunity | B posts, A applies, B sees the application; A cannot read other applicants |
| 4 | Milestone | Create, submit, approve; amounts and currency display unchanged; **no live charge** unless Stripe live is intentionally enabled (it is not) |
| 5 | Event RSVP | Signed-in and guest RSVP both succeed; capacity respected; confirmation page reflects real state |
| 6 | Live room join | Host creates stage, guest joins, host sees participant count; recording indicator state is truthful |
| 7 | Notifications | A new notification arrives and its link opens the right (renamed) route |
| 8 | Negative RLS | A cannot read B's private rows (invoices, wallets, messages); anon cannot write to `profiles`, `projects`, `wallets` |

## 13. Needs Noé

- Run the SQL on both backends, export the ledger, run the compare script (sections 11).
- Confirm whether the three dropped tables exist live (section 5).
- Decide how to handle the half-applied risk of the 4 duplicate versions (section 1).
- Decide whether to triage the "worth a human look" policy list (section 3) — any change is an RLS proposal and waits for his "go".
