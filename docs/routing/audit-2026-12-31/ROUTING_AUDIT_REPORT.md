# ROUTING_AUDIT_REPORT

**Audited:** Kretopia/kretopia-connect, `main` at `87489ec` (2026-12-31). Read-only: no repository file was changed, committed, pushed or deployed.

## Update, 1 January 2027

The findings were checked again on `main` at `a5b8f91`, after PRs #556 to #559.

- **R-11 is resolved** by PR #556. Unknown addresses now show a "Page not found" page. Wherever these reports say a dead link "ends on Home", it now ends on that page.
- **R-03 is wider than first reported.** `FinanceHub.tsx:130` also copies a shareable pay link to `/invoice/:id`, so clients who receive it cannot open it.
- **One more `/u/` link (R-06):** `ShareableCreatorCard.tsx:49`, used only when a profile has no id.
- Every other finding is still open. The same 36 dead links are still there.

The summary below is the original result of 31 December.

## Executive summary

| Item | Result |
|---|---|
| Overall status | **PARTIAL** |
| Routes | 225 patterns (196 declared, 29 generated legacy patterns) |
| Links inspected | 1,977 source references (1,657 in reachable code), 198 in edge functions, 4,318 rendered anchors |
| Redirects | 69 declared, no loops |
| Issues | P0: 0. P1: 8. P2: 14. P3: 8 |
| Broken links | 36 in reachable code, 3 in edge functions, 19 in unused files |
| Duplicate routes | None. `/home-original` and `/landing` show the same page as `/` to a visitor |
| Orphaned pages | 3 page files with no route: `Magazine.tsx`, `Podcast.tsx`, `ProjectsList.tsx` |
| Authentication | Visitor gate missing on 54 "protected" routes. No private data was seen, but live database policies were not tested |
| Deployment | Typecheck and build pass. Live hosting rules not verified |
| Files modified | None |
| Tests | 215 of 215 routing tests pass. The full suite did not finish here |
| Production readiness | **Not ready** until the P1 items are fixed or accepted |

The route table itself is sound: old addresses redirect correctly, sign-in cannot be used to send people to another site, and all imports resolve. The problems are around it: links to pages that do not exist, and signed-out visitors reaching member pages that never finish loading.

**Decisions needed from the team**

1. Should a signed-out visitor on a member page be sent to sign-in? The gate was removed on purpose (R-01).
2. What should replace `/calendar`, `/invite`, `/payment-history` and `/orders`? No such pages exist.
3. Should unknown addresses show a "Page not found" page (R-11)?
4. Is `www.kretopia.com` the only official host (R-05, R-16)?

## P1: High

### R-01 Signed-out visitors reach member pages that never load
- **Category:** authentication, dead end. **Status:** open, confirmed in browser.
- **Routes:** `/studio`, `/krepay`, `/creative-circle`, `/admin`, `/sales` (also `/leads`, `/rolodex`, `/outreach`), `/manage-opportunities`, `/intel`, `/website-builder`, `/passport/comp-card`. `/profile` says "Profile not found".
- **Source:** `src/App.tsx` `ProtectedRoute`; `src/components/AuthGate.tsx:7`; `CreatorWorkHome.tsx:63`; `ThrivePay.tsx:246`; `CreativeCircle.tsx:78`; `SalesDashboard.tsx:97`; `Intel.tsx:131`.
- **Current:** no text appears. `/studio` and `/krepay` still showed placeholders after 20 seconds; `/creative-circle`, `/sales` and `/admin` were blank.
- **Expected:** sign-in, then return to the page.
- **Cause:** `AuthGate` now renders the page for everyone. Those pages stop early when there is no user, so loading never ends. Two call `navigate()` while rendering, which React Router ignores on first render.
- **Reach:** the visitor footer links to `/studio`. It was present on 82 of the 235 addresses crawled.
- **Correction:** give `ProtectedRoute` a default redirect to `/auth?tab=signin&next=...`, as `/subscription` already does, and point the visitor footer's Studio link at a public page. Keep an exception list for pages meant to be browsed.
- **Dependencies:** product decision 1. **Regression risk:** medium. **Verify:** open each route signed out.

### R-02 Event group chat leads nowhere
- **Category:** broken link. **Status:** open, confirmed.
- **Source:** `EventGroupChatCard.tsx:115, 172, 190`; `EventInlineChat.tsx:122, 139`; `EventBackstage.tsx:325, 338`.
- **Current:** `/messages/:id` is not a route, so people land on Home. Lines 172 and 325 also store that address in guests' notifications.
- **Expected:** the group conversation opens.
- **Cause:** Messages has no address for opening an existing group.
- **Correction:** add a group parameter to `/messages`, use it in these places, and redirect `/messages/:id` so stored notifications work.
- **Dependencies:** Messages page. **Risk:** low to medium. **Verify:** open a chat from an event and from an old notification.

### R-03 Clients cannot pay an invoice from the project Finance tab
- **Category:** payment journey. **Status:** open, route failure confirmed.
- **Source:** `FinanceHub.tsx:458` and `:130` (copied pay link). **Current:** opens `/invoice/:id`, which ends on Home. **Expected:** the payment page, `/pay/invoice/:id`.
- **Cause:** wrong address. **Dependencies:** the payment page also reads a `t` token, so changing the path alone may not be enough.
- **Risk:** medium (money). **Verify:** pay a test invoice in Stripe sandbox.

### R-04 Connecting Notion or Monday returns to Home
- **Category:** callback. **Status:** open, confirmed by code and route test.
- **Source:** `integration-oauth-callback/index.ts:65`; `StudioImport.tsx:85`.
- **Current:** returns to `/studio-import`; the route is `/studio/import`. The parameters differ too: the function sends `connected=notion` and `connect_error`, the page expects `connected=1&provider=notion` and `error`.
- **Correction:** align path and parameters. If the signed `return_to` value is used, accept only in-app paths.
- **Dependencies:** edge function deployment. **Risk:** low. **Verify:** connect a test account.

### R-05 Password reset uses a different host from other sign-in emails
- **Category:** callback. **Status:** open; live effect **NOT VERIFIED**.
- **Source:** `ForgotPasswordDialog.tsx:34`. **Current:** `https://kretopia.com/auth?reset=true`. Other flows use `https://www.kretopia.com`.
- **Risk to users:** if the allow-list only has `www`, the provider ignores the reset address and the new-password form never appears.
- **Correction:** use `getAuthOrigin()`. **Dependencies:** Supabase redirect allow-list. **Regression risk:** low. **Verify:** complete one real reset.

### R-06 Profile links use `/u/`, which does not exist
- **Category:** broken link. **Status:** open, confirmed.
- **Source:** `EventGuestRoster.tsx:203`; `CuratedStage.tsx:320`; `SpeedRecap.tsx:147`; `CircleMediaTab.tsx:92`; `Intel.tsx:188`; `PostOpportunityDialog.tsx:362`; edge function `speed-session-recap/index.ts:178`.
- **Current:** Home. **Expected:** the person's Passport.
- **Cause:** older address. **Correction:** one profile link builder in `routePath`, plus a `/u/:id` redirect for links already sent.
- **Dependencies:** none. **Risk:** low. **Verify:** open each link; test usernames and ids.

### R-07 Other dead destinations
- **Category:** broken link. **Status:** open, confirmed.
- **Affected:** 22 more references: `/projects`, `/project/:id`, `/projects/new`, `/gigs`, `/gigs/:id`, `/gigs/new`, `/credit/:id`, `/credits/:id`, `/calendar`, `/copilot-memory`, `/invite`, `/payment-history`, `/today`. Also `/orders` in the sale notification.
- **Source:** full list in LINK_INTEGRITY_REPORT.md. **Current:** Home, no message. **Expected:** the named page.
- **Cause:** addresses typed by hand and not covered by tests. **Correction:** use `ROUTES` and `routePath`; decide on the pages that do not exist.
- **Dependencies:** decision 2. **Risk:** low. **Verify:** add the link check to CI (R-22).

### R-08 "Get paid" email points to the old domain
- **Category:** external address. **Status:** open; live effect **NOT VERIFIED**.
- **Source:** `send-get-paid-link/index.ts:122`. **Current:** `https://www.thrivein.io/krepay?...`. **Expected:** `https://www.kretopia.com/krepay?...`.
- **Cause:** hardcoded former domain. **Correction:** use the shared primary origin. A signed-out recipient also meets R-01.
- **Dependencies:** edge function deployment. **Risk:** low. **Verify:** send to a test address.

## P2: Medium

| ID | Category | Source | Current behaviour and cause | Expected and correction | Dependencies | Risk | Verification |
|---|---|---|---|---|---|---|---|
| R-09 | Navigation | `App.tsx` `/passport`, `DiscoverPublic.tsx:285` | Since PR #554, `/match` shows visitors a presentation page that ignores `?tab=browse`. "Explore people" and "Browse the directory" no longer lead to people | Send visitors to people search, or let that query open the directory | Product | Low | Visitor click |
| R-10 | Wrong destination | `MatchPublic.tsx:20`, `FeatureValueFlow.tsx:91` | "Sign in" opens `/auth`, which shows Sign up to a new device | `/auth?tab=signin`. A fix exists in commit `50f6bf7b6`, not in `main` | New PR | Low | Visitor click |
| R-11 (resolved, #556) | Error handling | `App.tsx` `CatchAllRedirect`, `CreatorSiteByUsername.tsx` | Every unknown address goes silently to Home, which hides the bugs above | A "Page not found" page with ways back | Decision 3 | Low | Open `/nope/deep` |
| R-12 | Lost destination | `ClaimGig.tsx:69`, `Claim.tsx` | A visitor claiming a gig is sent through `/claim`, which drops `redirect`. Password sign-in also clears the stored token | Carry it as `next` | None | Low | Claim as a visitor |
| R-13 | Parameters | `VerifyOpportunity.tsx:112` | `/auth?claim=` receives a claim token but treats it as a profile id | Link to `/claim/:token` | None | Low | Follow the link |
| R-14 | Lost destination | `CreativeCircle`, `SalesDashboard`, `Admin*`, `TalentManager`, `OpportunityDashboard`, `CircleChatView`, `PaymentSuccess.tsx:29`, `Subscription` | Sent to `/auth` with no return address. A payer whose session ended also loses the payment check | One helper that always adds `next` | R-01 | Low | Sign in from each |
| R-15 | Payments | `checkout-event-tickets/index.ts:191`, `purchase-event-ticket/index.ts:135` | Return address comes from the raw request origin; the first falls back to `thrivein.io` | Use `trustedReturnOrigin()`, as the other functions do | Deployment | Low | Sandbox checkout |
| R-16 | SEO | `SEO.tsx`, `EventPage.tsx:612`, `MagazineArticlePage.tsx:81` | 12 of 14 fixed sitemap pages have no canonical address. Events and Magazine use the host without `www` | Default canonical from the path, always `www` | Decision 4 | Low | Inspect rendered head |
| R-17 | SEO | `plugins/sitemap-plugin.ts` | The build overwrites `public/sitemap.xml`. `/pricing`, `/stages`, `/events` and `/new-year` are missing | Add them to `STATIC_ENTRIES` | None | Low | Read the built file |
| R-18 | SEO, privacy | Pages under `/pay`, `/guest`, `/deck`, `/call`, `/claim`, `/claim-gig`; `/settings`, `/messages`, `/admin` | No `noindex` on link-only and private pages. Many routes keep the generic title | Add `noindex` and titles. This is not a security control | None | Low | Inspect rendered head |
| R-19 | URL format | `appChrome.ts`, route sets in `App.tsx` | `/pricing/` and `/Discover` open, but without their footer, because the checks need an exact match | Normalise the path before the checks | None | Low | Open both forms |
| R-20 | Slug collision | `username.ts` | 59 names used by routes can still be chosen as usernames, such as `about`, `pricing`, `search`, `pay`. Their short profile address can never open | Reserve them in both copies of the list; check existing accounts | Edge function copy | Low | Unit test |
| R-21 | Dynamic route | `HandleResolver.tsx` | A Passport ID is searched among at most 500 unordered profiles. Beyond that, a real one can be reported as "available" | Look it up on the server | Database function | Medium | Test with a late profile |
| R-22 | Testing | `navLinks.test.ts` | It looks for `src/components/KretopiaBottomNav.tsx`, which moved, and passes silently. Nothing tests that links exist | Fix the path; test every link against the router | None | Low | Test fails on a bad link |

## P3: Low

| ID | Source | Finding | Suggestion |
|---|---|---|---|
| R-23 | `Settings.tsx:990, 998` | "Partners" and "Become a Partner" go Home | Remove or replace them |
| R-24 | `Auth.tsx`, links listed in LINK_INTEGRITY_REPORT.md | Query parameters are sent that nothing reads. `/auth?mode=signin` (`GuestStudio.tsx`) should be `tab=signin` | Align names |
| R-25 | `capacitor.config.ts` | The mobile app loads a Lovable development address and allows unencrypted traffic. **Raise to P1 if a mobile app is being released** | Use the production address |
| R-26 | `src/assets/**/*.asset.json` | 26 images, including the logo, are served only by Lovable's host. They were missing in the local build | Store them in the repository before any host change |
| R-27 | `mcpPlugin()` in `vite.config.ts` | Every build rewrites `supabase/functions/mcp/index.ts`. This explains the recurring uncommitted change on the Mac | Commit the generated version or exclude it |
| R-28 | `src/` | 384 of 1,922 source files are not reachable from the app, plus `Magazine.tsx`. Two circular import groups | Review before deleting |
| R-29 | `routes.ts` header | It names a mirror file and a parity test that do not exist | Correct the comment |
| R-30 | `docs/routing/01` to `06` | They describe the November router | Replace with ROUTE_REGISTRY.md |

For all P3 items: status open, regression risk low, dependencies none unless stated, verification by the matching check above.

## Architecture

`src/lib/routes.ts` is a good single source for renamed features, but only 10 or so features use it; most addresses are typed by hand. Six other lists repeat route names: header and footer rules, page style sets in `App.tsx`, preload map, sitemap list, reserved usernames, and the reserved list inside `CreatorSiteByUsername`.

**Recommendation:** extend `ROUTES` and `routePath`, and add one test that checks every literal link against the router. A new router or a large migration is not justified.

## Suggested order

1. R-02, R-03, R-06, R-07, R-10: link corrections, low risk.
2. R-01 with R-14, after decision 1.
3. R-04, R-05, R-08, R-15: need edge functions or a dashboard check.
4. R-11 and R-22, so that new dead links become visible.
5. R-16 to R-21, then P3.
