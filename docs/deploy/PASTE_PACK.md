# Paste pack: manual rollout on the LEGACY backend

**REVIEW DOCUMENT. Nothing here has been run on production.** Built only from files already in `supabase/migrations/` and `supabase/functions/`. The SQL is **not copied here**: paste each file as it is in the repository, in this order, in the legacy backend's SQL editor. Every file is safe to paste twice. Run the precheck before and the postcheck after each one; stop at the first surprise.

## 0. Before anything
- Back up (or confirm point-in-time recovery for) the legacy database.
- Do it off-peak, with one pilot professional in mind. Keep all booking services **unpublished** until section 4 passes.
- `btree_gist` must be allowed (used only by file 12). On Supabase: Database > Extensions.

## 1. Migrations, in this order
| # | File | Purpose | Precheck | Postcheck | Rollback |
|---|---|---|---|---|---|
| 1 | `20261206100000_booking_core` | services, versions, resources, hours, clients, activity log | `select to_regclass('public.booking_services');` (null = not yet applied) | `select to_regclass('public.booking_services') is not null;` | None by design: append-only tables, nothing public until a service is published |
| 2 | `20261206110000_booking_projects_sessions` | projects, sessions, holds, quotes, no-double-booking constraint | `select to_regclass('public.booking_projects');` | `select count(*) from pg_constraint where conname = 'booking_no_double_booking';` = 1 | None (see 1) |
| 3 | `20261206120000_booking_payments_ledger` | payment destinations, requests, claims, append-only receipt ledger | `select to_regclass('public.booking_payment_requests');` | `select to_regclass('public.booking_receipt_ledger') is not null;` | None (see 1) |
| 4 | `20261206130000_booking_trust` | reviews, credit drafts, review guard | `select to_regclass('public.booking_reviews');` | `select to_regclass('public.booking_credit_drafts') is not null;` | None (see 1) |
| 5 | `20261206140000_booking_guest_access` | guest email code, hashed scoped tokens, rate buckets, guest booking functions | `select to_regclass('public.booking_guest_tokens');` | `select to_regprocedure('public.booking_guest_verify(uuid,uuid,text,text,integer)') is not null;` | None (see 1) |
| 6 | `20261206150000_booking_studio` | owner workflow functions, payment claim handling; **creates the two private storage buckets** (when `storage.buckets` exists) | `select to_regprocedure('public.booking_owner_inbox(uuid)');` | `select id, public from storage.buckets where id in ('booking-payment-qris','booking-payment-proofs');` = 2 rows, `public = false` | Header: drop the functions and the column it creates; buckets stay empty |
| 7 | `20261206160000_booking_trust_plans_kreto` | review/credit functions, plans + 30-day trial, Kreto tool registry rows | `select to_regclass('public.booking_plan_limits');` | `select count(*) from public.booking_plan_limits;` = 3; if `orch_tool_registry` exists: `select tool_name from public.orch_tool_registry where tool_name like 'booking_%';` = 4 rows | No rollback block: unpublish services; remove the 4 registry rows by hand if needed |
| 8 | `20261206170000_booking_metrics` | funnel counters, admin-only metrics function (reads `user_roles`) | `select to_regclass('public.booking_funnel_counts');` | `select to_regclass('public.booking_funnel_counts') is not null;` | No rollback block: drop the function and table |
| 9 | `20261207100000_meetings_profile_slot_unique` | unique index for `book-meeting` (same start can't be booked twice) | **Duplicates (must return no rows):** `select host_id, scheduled_for, count(*) from public.meetings where source = 'profile' group by 1, 2 having count(*) > 1;` | `select indexname from pg_indexes where indexname = 'meetings_profile_slot_unique';` | `drop index if exists public.meetings_profile_slot_unique;` |
| 10 | `20261207110000_talent_referrals_own_insert_only` | referral insert only for the talent themself, no self-referral, one manager per talent | **Duplicates (must return no rows):** `select talent_user_id, count(*) from public.talent_referrals group by 1 having count(*) > 1;` | `select policyname from pg_policies where tablename = 'talent_referrals' and cmd = 'INSERT';` = `Talent records own referral` only | Header: drop the policy and index, recreate the old policy |
| 11 | `20261207120000_referral_link_visits` | per-manager daily visit counter | `select to_regclass('public.referral_link_visits');` | `select to_regprocedure('public.record_referral_visit(text)') is not null;` | `drop function public.record_referral_visit(text); drop table public.referral_link_visits;` |
| 12 | `20261207130000_meetings_profile_no_overlap` | `scheduled_end` + exclusion constraint against overlapping profile bookings (**needs `btree_gist`**, brief lock on `meetings`) | `select column_name from information_schema.columns where table_name = 'meetings' and column_name = 'scheduled_end';` | `select conname from pg_constraint where conname = 'meetings_profile_no_overlap';` | Header: drop the constraint and the column |

Notes: file 9 is not in the booking series but `book-meeting` relies on it; apply 9 before 12. Files 10 and 11 can wait if you only want the booking pilot.

## 2. Functions (deploy by hand on the legacy backend; shared files travel with them)
| Function | Notes |
|---|---|
| `booking-public` | **`verify_jwt = false`** (guests have no account); entry already in `supabase/config.toml` |
| `booking-studio` | default JWT verification |
| `kreto-booking-tools` | default JWT verification; called by the orchestrator with the user's token |
| `book-meeting` **together with the booking page** | The page and the function now read availability on the window's own time zone. Deploy both in the same release: either alone shows or accepts the wrong times. Merge of the page and deploy of the function must be close together |

Env vars these already rely on (check, do not invent): `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_ANON_KEY`, `DAILY_API_KEY` (book-meeting), `APP_URL`.

## 3. Email templates and other registrations
- Register both templates with `send-transactional-email`: `booking-verification`, `booking-destination-changed` (files in `supabase/functions/_shared/transactional-email-templates/`; the registry already lists them, so deploying the function that owns the registry is the step).
- Storage buckets `booking-payment-qris` and `booking-payment-proofs` come from migration 6 (private, no policies on purpose: only the service role reads or writes). Confirm with the postcheck. (The earlier release note said to create them by hand; the migration does it.)

## 4. Go-live checklist
1. Migrations 1 to 8 applied; every postcheck passed.
2. Functions deployed; send one verification email to a real inbox.
3. Smoke test with a **test professional**: publish one service, book as a guest, "I have paid", confirm as owner, finish, invite and write a review, check the Passport shows it only after publishing. Run `book-meeting` once for a Bali window and check the slot time.
4. Legal and payment sign-offs recorded (see `docs/product/SERVICE_BOOKING_RELEASE.md`).
5. Publish services for **one pilot professional only**.
6. **Rollback:** unpublish the services (stops all new bookings). For `book-meeting`, redeploy the previous function and page together, or drop the index/constraint (files 9 and 12). Booking tables are append-only and are not dropped.

## 5. Known limits
Functions have never run (no Deno in the build environment); the SQL ran only on a scratch PostgreSQL; CI is red on `main` for 7 unrelated tests pending a product decision.
