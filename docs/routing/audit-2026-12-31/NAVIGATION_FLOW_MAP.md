# NAVIGATION_FLOW_MAP

**Audited:** Kretopia/kretopia-connect, `main` at `87489ec` (2026-12-31). Read-only.

## Main menus

| Menu | Destinations |
|---|---|
| Visitor header | `/landing` (Platform), `/for-creatives`, `/for-companies`, `/discover`, Sign in, Join |
| Creative, phone bar | `/`, `/match`, `/profile`, `/scout`, `/studio` |
| Creative, desktop | Today, Match, Studio, Scout, Passport |
| Company, phone bar | `/`, `/opportunities`, `/studio`, `/inbox`, then More: `/talent-finder`, `/match`, `/krepay` |
| Company, desktop | Studio, Gigs, Hire talent, Match, KrePay |
| Side menu | Kreto, KrePay or Post a Gig, Clients, Talent Manager, Today, Stages, Events, Recordings, Credits, Creative Circle |
| Footer | Product, audience, explore and company links. Visitors get public versions of five links, **but not of Studio** (R-01) |

Every address in these menus is a real route. PASS.

## Visitor journeys

| Journey | Path | Status |
|---|---|---|
| Creative joins | `/for-creatives` to `/auth?tab=signup` to `/onboarding` to `/profile` | PASS up to sign-up. Account creation NOT VERIFIED |
| Company joins | `/for-companies` or `/post-opportunity` to sign-up to `/company-onboarding` | PARTIAL: the post dialog loses its return address (R-24) |
| Find people | `/discover`, "Explore people", `/match` | FAIL: ends on a presentation page (R-09) |
| Look at Studio | Footer, `/studio` | FAIL: never loads (R-01) |
| Claim a gig | `/claim-gig/:token` to `/claim` to sign-up | FAIL: the gig is lost (R-12) |
| Claim after posting | `/verify-opportunity` to `/auth?claim=token` | FAIL: wrong value type (R-13) |
| Join an event | `/event/:id` to `/auth?event=` and back | PASS by unit tests |
| Accept a project invitation | `/accept-invite/:projectId` to sign-in and back | PASS up to sign-in |
| Reset a password | Dialog, email, `/auth?reset=true` | NOT VERIFIED (R-05) |

## Member journeys

| Journey | Status |
|---|---|
| Today to Match, Scout, Studio, Passport | PASS with mocked data |
| Event to group chat | FAIL (R-02) |
| Project to Finance to pay an invoice | FAIL (R-03) |
| Import from Notion or Monday | FAIL (R-04) |
| Event guests, stage host or speed recap to a profile | FAIL (R-06) |
| Crew to its projects | FAIL (R-07) |
| KrePay to full history | FAIL (R-07) |
| Kreto settings to saved memory | FAIL (R-07) |
| Speed recap to message someone | PASS by code review |
| Buy an event ticket or support a campaign | Return routes exist. Live payment NOT VERIFIED |

## Dead ends and lost context

- **Dead ends:** the blank member pages in R-01.
- **Silent exits to Home:** unknown addresses, retired features such as `/rewards` and `/challenges`, and the partner links.
- **Lost return address:** sign-in from Creative Circle, Sales, Talent Manager, the opportunity dashboard, administrator pages and the payment confirmation (R-14).
- **Orphaned page files:** `Magazine.tsx`, `Podcast.tsx`, `ProjectsList.tsx`. Their addresses redirect to newer pages.
- **Reachable but not linked from menus:** `/home-original`, `/discover-preview`, `/agents`, `/demo/agent`, `/founder-kit`, `/intel`, `/brand-vault`.

## Browser history and active states

| Check | Status |
|---|---|
| Redirects replace the history entry | PASS by code review: all 34 plain redirects use `replace` |
| Active item in the phone bar | PASS: 11 tests |
| Back and forward by hand | NOT VERIFIED |
| Breadcrumbs | NOT APPLICABLE: no general breadcrumb system |
| Phone menus in a browser | NOT VERIFIED: component tests only |
