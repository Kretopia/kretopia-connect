# REDIRECT_MATRIX

**Audited:** Kretopia/kretopia-connect, `main` at `87489ec` (2026-12-31). Read-only: no repository file was changed.

**69 declared redirects:** 34 plain, 3 that keep the query, 5 share links, 26 legacy rules, and `/claim`. Every one is client-side: the first HTTP response is always the app shell, never a 301 or 302. "PASS" means a visitor's browser ended on the address shown.

**Loops found: none.**

## Legacy rules (`src/lib/routes.ts`)

Query and hash are kept. 36 unit tests and 9 mounted tests pass.

| From | To | Note |
|---|---|---|
| `/desk/projects` | `/studio` |  |
| `/desk` | `/studio` |  |
| `/desk/*` | `/studio/*` |  |
| `/thrivepay` | `/krepay` |  |
| `/thrivepay/*` | `/krepay/*` | Target has no child route: ends on Home |
| `/wallet` | `/krepay` |  |
| `/purchases` | `/krepay` |  |
| `/accounting` | `/krepay?tab=earnings` |  |
| `/thrivemoney` | `/krepay?tab=earnings` |  |
| `/circle` | `/stages` |  |
| `/circle/speed` | `/stages/speed` |  |
| `/circle/speed/*` | `/stages/speed/*` |  |
| `/circle/stage` | `/stages` |  |
| `/circle/stage/*` | `/stages/stage/*` |  |
| `/circle/:id/chat` | `/crew/:id/chat` |  |
| `/circle/:id` | `/crew/:id` |  |
| `/soundstages` | `/stages` |  |
| `/sound-stages` | `/stages` |  |
| `/agent` | `/stages` |  |
| `/thrive-ai` | `/stages` |  |
| `/events/backstage` | `/stages/backstage` |  |
| `/events/backstage/*` | `/stages/backstage/*` | Target has no child route: ends on Home |
| `/meetup` | `/events` |  |
| `/meetups` | `/events` |  |
| `/meetup/*` | `/events/*` |  |
| `/events/:id` | `/event/:id` |  |

## Plain redirects (`Navigate`)

These drop any incoming query and hash.

| From | To | Line | Result |
|---|---|---|---|
| `/unboarding` | `/onboarding` | 386 | PASS: `/onboarding` |
| `/circles` | `/crews` | 407 | PASS: `/crews` |
| `/profile/edit` | `/profile?edit=true` | 410 | PASS: `/profile?edit=true` |
| `/dashboard` | `/` | 415 | PASS: `/` |
| `/my-analytics` | `/profile` | 441 | PASS: `/profile` |
| `/guide` | `/` | 444 | PASS: `/` |
| `/challenges` | `/` | 498 | PASS: `/` |
| `/challenges/:id` | `/` | 499 | PASS: `/` |
| `/market` | `/opportunities` | 500 | PASS: `/scout?tab=scouted` |
| `/market/:listingId` | `/opportunities` | 501 | PASS: `/scout?tab=scouted` |
| `/checkin` | `/` | 508 | PASS: `/` |
| `/explore` | `/nearby` | 514 | PASS: `/nearby` |
| `/magazine` | `/scene?tab=magazine` | 518 | PASS: `/scene?tab=magazine` |
| `/podcast` | `/scene?tab=podcast` | 519 | PASS: `/scene?tab=podcast` |
| `/spotlight` | `/` | 521 | PASS: `/` |
| `/analytics` | `/admin` | 545 | PASS: `/admin` |
| `/admin-broadcast` | `/admin` | 546 | PASS: `/admin` |
| `/waitlist-admin` | `/admin` | 547 | PASS: `/admin` |
| `/test-emails` | `/admin` | 548 | PASS: `/admin` |
| `/feedback-admin` | `/admin` | 549 | PASS: `/admin` |
| `/deck` | `/` | 552 | PASS: `/` |
| `/platform` | `/landing` | 558 | PASS: `/landing` |
| `/partner-directory` | `/` | 579 | PASS: `/` |
| `/partner-submit` | `/` | 580 | PASS: `/` |
| `/rewards` | `/` | 589 | PASS: `/` |
| `/rewards-shop` | `/` | 590 | PASS: `/` |
| `/credits/new` | `/profile?add=credit` | 594 | PASS: `/profile` |
| `/credits/mine` | `/credits` | 595 | PASS: `/credits` |
| `/credits/hub` | `/credits` | 596 | PASS: `/credits` |
| `/credits/discover` | `/discover` | 598 | PASS: `/discover` |
| `/directory` | `/discover` | 602 | PASS: `/discover` |
| `/spark` | `/` | 650 | PASS: `/` |
| `/cre8` | `/` | 651 | PASS: `/` |
| `/marketplace` | `/opportunities` | 652 | PASS: `/scout?tab=scouted` |

## Redirects that keep the query, and share links

| From | Target | Line | Result |
|---|---|---|---|
| `/founding-member` | `FOUNDING_STATUS_PATH` | 388 | PASS: `/creative-circle#founding` |
| `/passport` | `/match?tab=browse&view=grid` | 425 | PASS: `/match?tab=browse&view=grid` |
| `/opportunities/scout` | `SCOUT_PATH` | 612 | PASS: `/scout` |
| `/share/gig/:id` | matching public page | 572 | PASS: `/opportunity/:id` |
| `/share/profile/:id` | matching public page | 573 | PASS: `/profile/:id` |
| `/share/event/:id` | matching public page | 574 | PASS: `/event/:id` |
| `/share/magazine/:slug` | matching public page | 575 | PASS: `/magazine/tok0123456789` |
| `/share/fund/:slug` | matching public page | 576 | PASS: `/fund/tok0123456789` |
| `/claim` | `/auth?tab=signup` | page | PASS, but drops `redirect` (R-12) |

## Chains

| Chain | Verdict |
|---|---|
| `/market`, `/market/:id`, `/marketplace` to `/opportunities` to `/scout?tab=scouted` | Two hops; also loses `?purchase=cancelled` |
| `/passport` to `/match?tab=browse&view=grid` | One hop, wrong page for visitors (R-09) |
| `/stages/backstage` to `/auth?redirect=/events/backstage` to `/stages/backstage` | Works; uses the retired address |

## Authentication and return addresses

| Flow | Behaviour | Status |
|---|---|---|
| After sign-in | `?event`, then `?next`, `?redirect`, stored value, Home. Administrators always go to `/admin` after password or username sign-in | PARTIAL: an administrator's return address is ignored |
| Open redirect through `next` or `redirect` | Only in-app paths accepted (`inAppPath.ts`); unit tests pass | PASS |
| Notification `action_url` | React Router 6.30.6; push taps are limited to the same origin | PASS by code review |
| Sign-up confirmation, magic link, Google | Canonical `www` host | PASS by code review; live allow-list NOT VERIFIED |
| Password reset | Apex `https://kretopia.com/auth?reset=true` | See R-05 |
| Sign-out | Home, replaces history | PASS by code review |
| Notion and Monday connection | Nonexistent `/studio-import` | FAIL (R-04) |
| Stripe return addresses | All success routes exist; most functions validate the origin | PARTIAL (R-08, R-15) |
| HTTP to HTTPS, apex to www, trailing slash at the host | No rules in the repository | NOT VERIFIED |
