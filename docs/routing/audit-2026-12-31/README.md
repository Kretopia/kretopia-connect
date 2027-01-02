# Routing audit: instructions for Noé

**Audited:** `main` at `87489ec` on 31 December 2026. **Checked again:** `main` at `a5b8f91` on 1 January 2027.

This branch contains documentation only. It changes no code and needs no deployment.

## In short

The route table is sound: no duplicates, no loops, and old addresses still redirect. The problems are links to pages that do not exist, and member pages that never load for signed-out visitors. PR #556 already added the "Page not found" page, so these dead links are now visible to users.

**Start with PR 1 below.** It is the most useful and least risky.

## Your decisions first

| # | Question | Recommendation |
|---|---|---|
| 1 | Should a signed-out visitor on a member page go to sign-in? The gate was removed on purpose in `AuthGate.tsx` | Yes, except `/scout` and `/claim-listing`, which visitors can use |
| 2 | What should `/calendar`, `/invite`, `/payment-history` and `/orders` open? These pages do not exist | Remove the buttons until the pages exist |
| 3 | Is `https://www.kretopia.com` the only official host? | Yes |

## Work, in order

### PR 1: links to pages that do not exist (R-02, R-03, R-06, R-07, R-10)

Full list with line numbers: [LINK_INTEGRITY_REPORT.md](LINK_INTEGRITY_REPORT.md).

| Problem | Where | Change |
|---|---|---|
| Invoice "Pay" button and copied pay link | `FinanceHub.tsx:130, 458` | `/pay/invoice/:id?t=token`. **The token is required**, see the note below |
| Event group chat | `EventGroupChatCard.tsx`, `EventInlineChat.tsx`, `EventBackstage.tsx` | `/messages/:id` is not a route. Let `/messages` open a group from a parameter, then use it |
| Profile links with `/u/` | 6 files, listed in the report | `/profile/:id` with the user id |
| Projects | `/projects`, `/project/:id`, `/projects/:id`, `/projects/new` | `/studio`, `routePath.studioProject(id)`, `/studio/new-room` |
| Gigs | `/gigs`, `/gigs/:id`, `/gigs/new` | `/opportunities`, `/opportunity/:id`, `/post-opportunity` |
| Credits | `/credit/:id`, `/credits/:id` | `/credits/project/:id` |
| Saved Kreto memory | `KretoSettings.tsx:130` | `/settings/copilot-memory` |
| Error screen button | `GlobalErrorBoundary.tsx:54` | `/` |
| Visitor "Sign in" opens Sign up | `MatchPublic.tsx:20`, `FeatureValueFlow.tsx:91` | `/auth?tab=signin` |

**Notes**
- **Invoice token:** `invoice-pay-info` only gives a token to the person who issued the invoice (`mint=1`). That works for the copied link, as in `InvoiceGenerator.tsx:845`. The client's "Pay" button needs a server change so the recipient can also get one. Do not remove the token check.
- **Old notifications** still store addresses such as `/messages/:id` and `/projects`. Add redirects for them. Do not add `/messages` to `LEGACY_REDIRECTS`: that list takes over the whole first segment and would hide the Messages page. Give `/messages/:id` its own route.

**Done when:** a test checks every literal link against the router and passes. Also correct `navLinks.test.ts`, which looks for a file that has moved and passes without checking it (R-22).

### PR 2: signed-out visitors on member pages (R-01, R-14)

After decision 1.

1. In `App.tsx`, make `ProtectedRoute` send visitors to `/auth?tab=signin&next=<current address>` by default. `/subscription` already works this way.
2. Keep the exceptions open.
3. In `EditorialFooter.tsx`, add Studio to `VISITOR_LINKS`, so the visitor footer stops linking to `/studio`.
4. Use the same return address in the pages that now send people to a bare `/auth`.

**Done when:** a signed-out visitor who opens `/studio`, `/krepay`, `/creative-circle` or `/admin` sees sign-in, then returns to that page.

### PR 3: addresses in emails and payments (R-04, R-05, R-08, R-15)

These need an edge function deployment or a dashboard check, so they are yours to release.

| Problem | Where | Change |
|---|---|---|
| Notion and Monday return to a missing page | `integration-oauth-callback/index.ts:65` | `/studio/import`, and send `connected=1&provider=...` or `error=...`, which the page reads |
| Password reset uses the host without `www` | `ForgotPasswordDialog.tsx:34` | `getAuthOrigin()` |
| "Get paid" email uses `thrivein.io` | `send-get-paid-link/index.ts:122` | `https://www.kretopia.com` |
| Ticket payments return to the raw request origin | `checkout-event-tickets/index.ts:191`, `purchase-event-ticket/index.ts:135` | `trustedReturnOrigin()` |
| Recap email and sale notification | `speed-session-recap/index.ts:178`, `stripe-marketplace-webhook/index.ts:724` | `/profile/:id`; decision 2 for `/orders` |

**Please check in the dashboards:**
- Supabase, Auth, redirect addresses: is `https://kretopia.com` allowed, or only `www`? If only `www`, password reset is probably broken now.
- Does `www.thrivein.io` still redirect to Kretopia?

### PR 4: visitor journeys and search engines (R-09, R-12, R-13, R-16 to R-21)

- **R-09:** "Explore people" and `/passport` now open the public Match page instead of people. PR #554 caused this.
- **R-12, R-13:** visitors who claim a gig or a profile lose it during sign-up.
- **R-16 to R-18:** missing canonical addresses, sitemap pages and `noindex` on private links.
- **R-19 to R-21:** trailing slashes, usernames that clash with routes, and the Passport ID lookup.

The low-priority items, R-23 to R-30, can wait. One exception: **R-25 becomes urgent if a mobile app is released**, because `capacitor.config.ts` loads a Lovable development address.

## Not checked

The live server, live database policies, real sign-ins, emails and payments, and the company and administrator accounts. The full test suite did not finish in the audit environment; 215 routing tests passed.

## The reports

| File | Content |
|---|---|
| [ROUTING_AUDIT_REPORT.md](ROUTING_AUDIT_REPORT.md) | All findings, with severity, cause and correction |
| [LINK_INTEGRITY_REPORT.md](LINK_INTEGRITY_REPORT.md) | Every dead link, with file and line |
| [ROUTE_REGISTRY.md](ROUTE_REGISTRY.md) | All 225 routes |
| [REDIRECT_MATRIX.md](REDIRECT_MATRIX.md) | All redirects and sign-in return addresses |
| [ROUTE_ACCESS_MATRIX.md](ROUTE_ACCESS_MATRIX.md) | Who can open what |
| [NAVIGATION_FLOW_MAP.md](NAVIGATION_FLOW_MAP.md) | Journeys and dead ends |
| [NAMING_CONVENTIONS.md](NAMING_CONVENTIONS.md) | Names of routes, products and files |
| [ROUTING_VALIDATION_REPORT.md](ROUTING_VALIDATION_REPORT.md) | Tests run, and what was not verified |
| [ROUTING_CHANGELOG.md](ROUTING_CHANGELOG.md) | What changed, which is documentation only |

Line numbers in the reports refer to `87489ec`. Most are unchanged on `a5b8f91`, but search by file name if one has moved.
