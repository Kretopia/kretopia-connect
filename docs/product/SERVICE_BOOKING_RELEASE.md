# Service booking pilot: acceptance and release gates

Status: **REVIEW. Nothing below is applied, deployed or live.** One workspace is one owner. First vertical: tattoo (hair and makeup, photography exist as templates only). Branch `claude/service-booking-core`; no pull request has been opened.

## 1. What was built, step by step
| Step | What | Where |
|---|---|---|
| 1 | Data model: services, hours, resources, projects, sessions, holds, quotes, payment requests, append-only ledger and logs, no-double-booking constraint | migrations `100000`–`130000` |
| 2 | Public pages and guest booking (email code, scoped token, holds, enquiries, portal) | `140000`, `booking-public`, `ServiceBookingPage`, `BookingPortalPage` |
| 3 | Studio workflow, direct-payment evidence ("I have paid" → owner checks own account → receipt) | `150000`, `booking-studio`, `/manage/bookings` |
| 4 | Reviews, credits, free plan + 30-day trial (billing stub), two Kreto tools, two locked | `160000`, `kreto-booking-tools`, Reviews/Plan tabs |
| 5 | Funnel counters and an admin-only metrics function | `170000`, `booking-public` |

## 2. Acceptance checks and what proves each
| Requirement | Proof | Kind |
|---|---|---|
| Two people cannot hold or book the same time (staff and guest paths) | both race checks in `scripts/test-booking-sql.sh` | automated, local PG16 |
| Money is only recorded after the owner checks their own account; a claim is evidence only | `service_booking_studio.sql` | automated |
| A guest sees only their own bookings; tokens are hashed, expire, are revocable; OTP limited (hash, 5 tries, 10 min) | `service_booking_guest.sql` | automated |
| A review needs invitation + attended work, is private until client consent AND owner choice; credits are a separate yes; "no" withdraws | `service_booking_trust.sql` | automated |
| Plan limits and one trial per workspace; pro only via service role | `service_booking_trust.sql` | automated |
| Kreto: two safe tools run alone and send nothing; money tools locked; every registered tool has a policy | `kretoToolPolicy.test.ts`, `kretoBookingTools.test.ts` | automated |
| Metrics contain counts only, admin only | `service_booking_trust.sql` §6 | automated |
| Screens, request parsing, error messages | vitest (838 tests across booking, Kreto and page suites passing at the final run), `tsc`, `vite build` | automated |
| The migrations replay and re-paste harmlessly | each suite loads the last migration twice | automated |

Run the database suites with `bash scripts/test-booking-sql.sh` (needs local PostgreSQL 16). They are **manual, not in CI**.

## 3. Release gates (all must be true before real clients)
1. **Sign-offs (not engineering):** legal review of cancellation terms and the guest privacy notice; confirmation that Kretopia is not holding client funds (payments go to the professional's own QRIS/bank; Kretopia only records evidence); QRIS/bank detail handling approved.
2. **Apply, in order, on the legacy backend (paste by hand):** `20261206100000` → `110000` → `120000` → `130000` → `140000` → `150000` → `160000` → `170000`. Each is safe to paste twice. After `160000`, confirm the two Kreto registry rows exist (it only inserts when `orch_tool_registry` exists).
3. **Create storage buckets** `booking-payment-qris` and `booking-payment-proofs` (private).
4. **Deploy functions** on the legacy backend: `booking-public` (**verify_jwt = false**), `booking-studio`, `kreto-booking-tools`; also `_shared` files travel with them. Deploy the two email templates (`booking-verification`, `booking-destination-changed`) with `send-transactional-email`.
5. **Smoke test on production with a test professional** (not a client): publish a service; book a time as a guest with a real inbox; confirm the code email arrives; send "I have paid"; confirm as owner; finish the session; invite and write a review; check the Passport shows it only after publishing; ask Kreto "what needs my attention".
6. **Turn-on:** keep services unpublished until step 5 passes; publish one pilot professional first.
7. **Rollback:** unpublish services (stops all new bookings). Tables are append-only by design; there is no data deletion path in this release.

## 4. Known gaps and assumptions (read before relying on this)
- **Edge functions have never run.** There is no Deno in the build environment; they were syntax-checked and their pure logic unit-tested only. The first real run is the smoke test above.
- Steps 1 and 2 were **re-written** from the transcript after a context loss; they are not the exact earlier reviewed versions. Review them as new.
- The original brief PDF was unavailable; step 4 and 5 scope was inferred. **Plan limits (free: 3 published services, 20 new bookings a month) and the two Kreto tools are placeholders.**
- Billing is a stub: nothing is charged anywhere; `pro` can only be set by the service role.
- A published credit is not connected to the Passport's own credit system.
- `owner_id` references have no cascade, which will block account deletion until a retention and deletion policy is written. There is **no retention policy for payment proofs**.
- Availability is one window per weekday; no time-off table. Walk-ins cannot be in the past; their policy acceptance is attested by the owner.
- Quote services cannot offer slots until quoted (`service_needs_quote`). Convert-a-call assumes `meetings.id` / `scheduled_for`.
- Guests whose email is suppressed will not receive codes.
- Owner notification of new bookings (`new_booking`) is best effort. Exception labels cover only partial payment, overpayment and late hold expiry.
- Funnel counters are per call, not per unique visitor, and "services viewed" is under-counted because the list is cached.
- Pre-existing, unrelated: 7 tests in `premiumSwitch.test.ts` and `edge/thriveAiChatProfiles.test.ts` fail on a clean checkout.
- GitHub push access was lost for a while during this work; it is restored.

## 5. Not part of this release
Real billing, multi-staff workspaces, hair/makeup and photography as live verticals, refunds or payouts, a metrics dashboard UI.
