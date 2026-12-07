# CTO evidence package: December Earn-In (Annex B)

Built only from `git log origin/main` and the GitHub pull-request list (refreshed 2026-12-07 from the GitHub REST pull-request list, last 100 PRs). Test evidence is stated only where it was run in a Claude session I can vouch for; everything else says `UNVERIFIED - Noé to fill`.
**Status labels:** merged / open draft / local only / simulated-tested only / not deployed. A PR's repo status and its deployment status are separate: "merged" never means "deployed".

> **Correction to earlier instructions:** GitHub shows **#409, #410 and #455 as merged** into `main` (not draft); **#456 (this package's PR) is also merged** (2026-12-07); **#457 is an open draft** (follow-ups: `/join` visit counter, `book-meeting` overlap check; not merged). #455's migrations and functions are **not applied or deployed to my knowledge** (UNVERIFIED - Noé to confirm). PR links: `https://github.com/Kretopia/kretopia-connect/pull/<number>`.

## 1. Architecture & backend
| Deliverable | Status | Date | Link | Test evidence | Known limitation |
|---|---|---|---|---|---|
| Service booking data model (services, hours, projects, sessions, holds, quotes, ledger, no-double-booking constraint) | merged; **not deployed** | 2026-12-06 | #454 / `700d17db` | 4 SQL suites + 2 parallel-race checks on scratch PG16 (simulated-tested only); manual, not in CI | Rewritten after a context loss, review as new; migrations not applied on the legacy backend |
| Guest booking endpoint `booking-public`, Studio endpoint `booking-studio`, Kreto tools `kreto-booking-tools` | merged; **not deployed** | 2026-12-06 | #454, #455 | Pure logic unit-tested; esbuild syntax check only | **Edge functions never executed (no Deno available).** First real run is the smoke test in `docs/product/SERVICE_BOOKING_RELEASE.md` |
| Reviews, credits, free plan + 30-day trial (billing stub), funnel counters, admin metrics | merged; **not deployed** | 2026-12-06 | #455 / `b47a94a0`, `f4d31f4d` | SQL suite `service_booking_trust.sql` (simulated-tested only) | Plan limits are placeholders; no real billing; no retention policy for payment proofs |
| KrePay 2.0 ledger (shadow mode: money, states, split, append-only ledger; invoices, payouts, disputes, Paddle payments/refunds/chargebacks) | merged (shadow mode, review-only migration); not deployed UNVERIFIED | 2026-12-03 to 2026-12-04 | #444 to #449 | UNVERIFIED - Noé to fill | Shadow mode: records, does not post; migration review-only |
| Paddle billing sandbox, checkout page, go-live runbook | merged | 2026-11-28 | #412, #414, #415, #416 | UNVERIFIED - Noé to fill | Live-mode switch and production parity: UNVERIFIED - Noé to fill |

## 2. Security & privacy
| Deliverable | Status | Date | Link | Test evidence | Known limitation |
|---|---|---|---|---|---|
| 24 selected security findings fixed (access control, prompt isolation, URL validation) | merged | 2026-12-03 | #442 / `1cc6c24f` | UNVERIFIED - Noé to fill | Findings list lives in the commit; not re-audited since |
| Repository cleanup, file classification, security audit, unused vulnerable dependency removed | merged | 2026-12-03 | #443 / `e4807fff` | UNVERIFIED - Noé to fill | None recorded |
| Members can delete their own account (`delete_my_account` RPC + paste kit) | merged; paste kit applied: UNVERIFIED - Noé to fill | 2026-11-26 | #397 | UNVERIFIED - Noé to fill | Booking tables reference `owner_id` without cascade and will block deletion of an owner with bookings (booking pilot limitation) |
| Booking privacy design: guest OTP hashed, scoped tokens hashed, rate limits, private proof/QRIS buckets, counts-only metrics | merged; **not deployed** | 2026-12-06 | #454, #455 | SQL suites (simulated-tested only) | No proof-retention policy; legal/privacy notice sign-off pending |
| Scout admin-only import enforced server-side | merged | 2026-12-05 | #451 / `3f561669` | Admin end-to-end test (#452, #453) | `extract-gig-details` function **not deployed** |
| Public web search fail-closed, username auth rate limiting, other items recorded in project rules | merged (dates not found in this git read) | UNVERIFIED - Noé to fill | UNVERIFIED - Noé to fill | UNVERIFIED - Noé to fill | Legacy backend cannot receive deployments from this repo |

## 3. Deployment & infrastructure
| Deliverable | Status | Date | Link | Test evidence | Known limitation |
|---|---|---|---|---|---|
| Booking release gates, ordered migration list, bucket and function deploy list, smoke test, rollback | merged (documentation) | 2026-12-06 | #455 / `2cbcc1d4` | n/a (document) | Describes steps nobody has run yet |
| Paddle go-live runbook and production parity check | merged | 2026-11-28 | #415, #416 | UNVERIFIED - Noé to fill | Not confirmed that production matches |
| Production deployments of any item above | **not deployed** unless Noé confirms otherwise | UNVERIFIED - Noé to fill | n/a | n/a | No deployment was performed or verified by these sessions |

## 4. Code quality, testing, docs
| Deliverable | Status | Date | Link | Test evidence | Known limitation |
|---|---|---|---|---|---|
| Final booking verification: 838 vitest tests across booking, Kreto and page suites, `tsc`, `vite build`, 4 SQL suites | merged | 2026-12-06 | #455 | Run by Claude on 2026-12-06 (targeted suites, not the whole repo) | Not the full repository suite; SQL suites are manual |
| Pre-existing failing tests | known failure | observed 2026-12-06 | n/a | 7 tests fail on a clean checkout of `main`: `premiumSwitch.test.ts` (4) and `edge/thriveAiChatProfiles.test.ts` (3) | Unrelated to booking; not fixed |
| Kreto tool policy audit test (every registered tool has a policy; locked list asserted) | merged | 2026-12-06 | #455 | Passing at final run | Registry rows are data; policy is the floor |
| Documentation | merged | 2026-12-06 | #455 | n/a | Mostly in git-ignored `docs/`, force-added per file |

## 5. Delivery of agreed product scope
| Deliverable | Status | Date | Link | Test evidence | Known limitation |
|---|---|---|---|---|---|
| Scout: post an opportunity from Scout, in either account mode | merged | 2026-12-04 | #450 | Test "a creator posts a barter model call from Scout and finds it" (`5eed6df1`) | Not browser/phone checked |
| Scout admin import from pasted text or screenshot + MODEL CALL SANUR test | merged | 2026-12-05 | #451, #452, #453 | Admin end-to-end test (`c1ce5cec`) | `extract-gig-details` **not deployed**; not browser/phone checked |
| Match overhaul (fused Browse with discovery lenses, persistence, never-empty deck) | merged | 2026-11-28 to 2026-12-03 | #411, #423, #439, #442 | Match tests updated (`79cf334f`); rest UNVERIFIED - Noé to fill | Not browser/phone checked |
| SEE Awards (hub, printed-card activation, viewer-only SoundStage join, 17:00-01:00 Bali activation, QR blur) | merged | 2026-11-29 to 2026-11-30 | #418, #419, #420, #421, #422 | UNVERIFIED - Noé to fill | Event outcome: UNVERIFIED - Noé to fill |
| Public discovery search for visitors; Search page `/search` | merged | 2026-11-27 to 2026-11-28 | #409, #410 | UNVERIFIED - Noé to fill | Earlier instructions called #410 a draft; GitHub shows merged |
| `book-meeting` fixes (window time zone, double-booking unique index, overlap check), Talent Manager audit + referral policy, `/join` visit counter, direct-payment disclaimer | #456 merged (2026-12-07); overlap check and visit counter in #457 **open draft** (not merged); all migrations review-only, **not deployed** | 2026-12-07 | #456, #457 | Unit tests + scratch-PostgreSQL race (simulated-tested only); function never run | No browser/phone checks; booking page still shows overlapping slots as free until the page filter lands |
| Service booking pilot (tattoo first) | merged; **not deployed** | 2026-12-06 | #454, #455 | See sections 1 and 4 | Legal/payment sign-offs and production smoke test outstanding |

## 6. Honest limits that apply to everything above
- No browser or phone checks were done in these sessions.
- Booking edge functions have never run; booking SQL was tested only on a local scratch PostgreSQL.
- 7 pre-existing failing tests remain (see section 4).
- `extract-gig-details` is not deployed.
- CI: `verify` is red on `main` because of 7 pre-existing failing tests (`premiumSwitch`, `thriveAiChatProfiles`) since `PREMIUM_ENFORCED` was set to `true` in `1cc6c24f` (2026-12-03); a product decision is pending, nothing was changed.
- Any date or link not found in git is marked `UNVERIFIED - Noé to fill`.
