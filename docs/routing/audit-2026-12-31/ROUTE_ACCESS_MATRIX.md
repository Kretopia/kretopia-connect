# ROUTE_ACCESS_MATRIX

**Audited:** Kretopia/kretopia-connect, `main` at `87489ec` (2026-12-31). Read-only.

## What protects a route today

| Layer | State |
|---|---|
| `ProtectedRoute` | Waits for the session, then calls `AuthGate`, which renders the page for everyone. **It blocks nobody.** Only `/subscription` passes `redirectTo`, which does redirect |
| Checks inside pages | Vary by page, see below |
| Administrator pages | Each checks a role itself. Admin, weekly note and disputes read `user_roles` |
| Database policies and functions | The real boundary. Policies exist in the migrations; the **live database was NOT VERIFIED** |

No private data was shown to a visitor in the browser test. That test used an empty mocked backend, so it proves the interface behaviour, not the database rules.

## Account states

| State | Behaviour | Status |
|---|---|---|
| Visitor | Public pages open; member pages as listed below | FAIL (R-01) |
| Onboarding not finished | Home sends to `/onboarding` or `/company-onboarding`. Other member addresses opened directly are not checked by the router | PARTIAL, code review |
| Creative account | Signed-in fixture opened Studio, Scout, KrePay, Passport, Messages, Settings, Inbox, Kreto | PASS (mocked data) |
| Company account | Separate navigation and Studio view | NOT VERIFIED in browser |
| Administrator | Non-administrator sent from `/admin` to `/stages` | PASS (mocked data) |
| Owner or collaborator | Depends on database policies | NOT VERIFIED |
| Expired session, real sign-out | Code exists | NOT VERIFIED |

## Routes wrapped in ProtectedRoute

| Route | Intended access | Visitor result | App.tsx line |
|---|---|---|---|
| `/onboarding` | Signed-in member | Member interface opens, empty: FAIL | 385 |
| `/company-onboarding` | Signed-in member | NOT VERIFIED individually | 389 |
| `/stages/stage/:id/review` | Owner or member of the item | NOT VERIFIED individually | 400 |
| `/crew/:circleId` | Owner or member of the item | "Crew not found": PARTIAL | 404 |
| `/crew/:circleId/chat` | Owner or member of the item | NOT VERIFIED individually | 405 |
| `/profile` | Signed-in member | "Profile not found": FAIL | 408 |
| `/dispute/:creditId` | Owner or member of the item | Asks to sign in: PASS | 419 |
| `/dispute-manage/:disputeId` | Owner or member of the item | NOT VERIFIED individually | 420 |
| `/passport/comp-card` | Signed-in member | Blank or endless loading: FAIL | 427 |
| `/website-builder` | Signed-in member | Blank or endless loading: FAIL | 436 |
| `/messages` | Signed-in member | Member interface opens, empty: FAIL | 438 |
| `/settings` | Signed-in member | Member interface opens, empty: FAIL | 439 |
| `/settings/copilot-memory` | Signed-in member | NOT VERIFIED individually | 440 |
| `/studio` | Signed-in member | Endless placeholders: FAIL | 447 |
| `/studio/new-room` | Signed-in member | NOT VERIFIED individually | 448 |
| `/studio/import` | Signed-in member | NOT VERIFIED individually | 449 |
| `/shortlists` | Signed-in member | Asks to sign in: PASS | 450 |
| `/studio/:id/thrive/generate` | Owner or member of the item | NOT VERIFIED individually | 453 |
| `/thrive/generate` | Signed-in member | NOT VERIFIED individually | 454 |
| `/brand-vault` | Signed-in member | Member interface opens, empty: FAIL | 455 |
| `/manage` | Signed-in member | Member interface opens, empty: FAIL | 459 |
| `/manage/bookings` | Signed-in member | NOT VERIFIED individually | 460 |
| `/clients` | Signed-in member | Member interface opens, empty: FAIL | 461 |
| `/recordings` | Signed-in member | NOT VERIFIED individually | 462 |
| `/clients/:clientId` | Owner or member of the item | NOT VERIFIED individually | 463 |
| `/fund/new` | Signed-in member | Member interface opens, empty: FAIL | 467 |
| `/fund/manage` | Signed-in member | NOT VERIFIED individually | 468 |
| `/subscription` | Signed-in member | Sent to sign-in with return address: PASS | 473 |
| `/krepay` | Signed-in member | Endless placeholders: FAIL | 474 |
| `/private-work` | Signed-in member | NOT APPLICABLE (flag off) | 487 |
| `/sales` | Signed-in member | Blank or endless loading: FAIL | 494 |
| `/leads` | Signed-in member | Blank or endless loading: FAIL | 495 |
| `/rolodex` | Signed-in member | Blank or endless loading: FAIL | 496 |
| `/outreach` | Signed-in member | Blank or endless loading: FAIL | 497 |
| `/talent-manager` | Signed-in member | Sent to `/auth`, return address lost: PARTIAL | 502 |
| `/representation` | Signed-in member | Sent Home (feature off): PASS | 503 |
| `/representation/:token` | Signed-in member | Sent Home (feature off): PASS | 504 |
| `/creative-circle` | Signed-in member | Blank or endless loading: FAIL | 505 |
| `/ambassador` | Signed-in member | Sent to sign-in with return address: PASS | 507 |
| `/admin` | Administrator or review team | Blank or endless loading: FAIL | 540 |
| `/admin/weekly-note` | Administrator or review team | Sent to `/auth`, return address lost: PARTIAL | 541 |
| `/admin/external` | Administrator or review team | "Admins only": PASS | 542 |
| `/admin/founding-circle` | Administrator or review team | Sent Home (feature off): PASS | 543 |
| `/admin/disputes` | Administrator or review team | Sent to `/auth`, return address lost: PARTIAL | 544 |
| `/opportunity-dashboard` | Signed-in member | Sent to `/auth`, return address lost: PARTIAL | 584 |
| `/manage-opportunities` | Signed-in member | Blank or endless loading: FAIL | 585 |
| `/talent-finder` | Signed-in member | Member interface opens, empty: FAIL | 586 |
| `/scout` | Signed-in member | Opens and is linked publicly: product decision | 611 |
| `/claim-listing/:id/:token` | Owner or member of the item | Claim page opens: PASS | 628 |
| `/claim-listing/:id` | Owner or member of the item | Claim page opens: PASS | 629 |
| `/kreto` | Signed-in member | Member interface opens, empty: FAIL | 637 |
| `/perks` | Signed-in member | NOT VERIFIED individually | 638 |
| `/notifications` | Signed-in member | Member interface opens, empty: FAIL | 640 |
| `/inbox` | Signed-in member | Member interface opens, empty: FAIL | 641 |
| `/intel` | Signed-in member | Blank or endless loading: FAIL | 642 |

`/studio/:projectId` applies the same wrapper when the id is a project, and opens the public recap otherwise.

## Public routes that adapt to the visitor

| Route | Visitor | Member |
|---|---|---|
| `/` | Landing page | Today, or onboarding |
| `/discover` | Public Discover | Discover workspace |
| `/match` | Public Match page | Match workspace |
| `/events/manage`, `/stages/backstage` | Sent to sign-in with return address | Host tools |
| `/credits` | Private-page notice | Credits dashboard |

## Access by private link

`/pay/:slug`, `/pay/invoice/:id`, `/deck/:token`, `/guest/:token`, `/review/:token`, `/call/:token`, `/claim/:claimToken`, `/claim-gig/:token`, `/claim-event/:token`, `/studio/join/:token`, `/accept-invite/:projectId`, `/join/:code`.

Invalid tokens did not show private content in the browser test. Server-side token checks were NOT VERIFIED. Most of these pages lack `noindex` (R-18).

## Public pages to confirm

`/agents`, `/founder-kit` and `/founder-kit/metrics` are open. They query activity and count tables, so what a visitor sees depends on the database policies. The migrations limit agent activity, sponsor leads and digests to their owner. Confirm that public access to these pages is intended.
