# ROUTING_VALIDATION_REPORT

**Audited:** Kretopia/kretopia-connect, `main` at `87489ec` (2026-12-31).

## Environment

| Item | Value |
|---|---|
| Official repository | Fresh fetch of `main`, checked out in a separate cloud workspace |
| `~/Documents/kretopia-connect-main` | **Not a Git repository.** Its `App.tsx` dates from 15 December and still uses `/desk`, `/circle` and `/meetup`. It was not used for the findings |
| `~/Projects/Kretopia/kretopia-connect-official` | The Git clone. It had one uncommitted file, `supabase/functions/mcp/index.ts`, left untouched |
| Node, React Router, browser | 22, 6.30.6, Chrome 158 headless |

Dependencies came from an earlier install. `package.json` and the lockfile show no difference between that commit and the audited one.

## Results

| Check | Result | Evidence |
|---|---|---|
| Typecheck | PASS | `tsc --noEmit -p tsconfig.app.json`, exit 0 |
| Production build | PASS | `vite build`, exit 0, 1 min 12 s |
| Routing and navigation tests | PASS | 21 files, 215 of 215 tests |
| Full test suite | NOT VERIFIED | Stopped after more than 10 minutes without finishing here |
| Lint, 8 routing files | FAIL, pre-existing | 11 errors, 2 warnings; whole-repository lint is allowed to fail in CI |
| Import resolution | PASS | 2,693 files, 0 unresolved, 0 letter-case mismatches |
| Internal links, source | FAIL | 36 dead references in reachable code |
| Visitor crawl | PARTIAL | 235 addresses, no crash of the page itself, blank pages as in R-01. One uncaught network error on `/review/:token` with the backend blocked |
| Duplicate ids and multiple titles | PASS | None in the crawl |
| Member spot check | PARTIAL | 48 addresses with a mocked session and empty data |
| Legacy redirects | PASS | Unit tests and crawl |
| Redirect loops | PASS | None in the crawl |
| Open redirect by `next` | PASS | Unit tests |
| Edge functions called by the app | PASS | 227 of 227 exist in the repository; deployment not checked |
| Database functions called by the app | PARTIAL | 6 of 111 have no SQL in `supabase/` or `drizzle/`, listed below |
| Built sitemap | PARTIAL | 14 fixed pages, all real routes. Pages missing (R-17) |
| Live sitemap | PARTIAL | Read once: 205 addresses, about 191 profiles, no credit pages. No credit page is listed although the build is meant to add verified ones |

**Database functions without SQL in those folders:** `stage_host_stats`, `get_unread_message_count`, `remove_invoice_sepa_beneficiary`, `delete_my_account`, `get_public_passport_credits`, `increment_manager_referrals`. Three have scripts under `docs/security`, applied by hand. They may exist in production.

No correction was applied, so there is no before-and-after comparison. These results are the baseline.

## NOT VERIFIED

- Live HTTP behaviour: status codes, HTTP to HTTPS, `www`, direct refresh. The audit network could not reach the site this way.
- Hosting fallback rules. The repository has none; Lovable manages them.
- Supabase redirect allow-list, live database policies, deployed function versions.
- Real sign-up, sign-in, reset, session expiry, OAuth, email and payment.
- Company, administrator and collaborator accounts with real data.
- 465 link targets built at runtime.
- External destinations.
- Preview, staging and mobile app environments.
- Error responses 400, 401, 403, 410, 429, 500 and 503 from the live service.

## Error handling, from the code

| Case | State |
|---|---|
| Unknown address | FAIL: silent redirect to Home (R-11). The first response also comes from the app shell, so a true 404 depends on the host |
| Missing event, gig, article, campaign, recap | Dedicated message exists. PASS by code review |
| Failed page download | Three attempts, then one reload. PASS by code review |
| Application crash | Recovery screen exists, but its button uses `/today`, which is not a route. It still ends on Home |
| Offline | Network notice exists. NOT VERIFIED |

## Limits of the method

- Links were matched by address. A valid address can still show the wrong record.
- "Reachable" means imported by the app, not that every user sees the control.
- Pages were tested with an empty backend, so data-dependent links may be missing from the crawl.
