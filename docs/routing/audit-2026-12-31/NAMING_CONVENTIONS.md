# NAMING_CONVENTIONS

**Audited:** Kretopia/kretopia-connect, `main` at `87489ec` (2026-12-31). These conventions describe what the code already does. No rename was made.

## URL convention

| Rule | Convention | Status today |
|---|---|---|
| Case | Lowercase | PASS for declared routes. Uppercase also opens, without the right footer (R-19) |
| Words | Kebab-case: `/for-creatives` | PARTIAL: `/checkin`, `/cre8` (both only redirect) |
| Features | The feature's own name: `/studio`, `/krepay`, `/stages`, `/events` | PASS |
| Lists and items | Plural list, singular item: `/events` and `/event/:id`, `/crews` and `/crew/:id`, `/opportunities` and `/opportunity/:id` | PARTIAL: `/clients/:clientId`, `/stages/stage/:id` and `/credits/project/:id` differ. Keep them |
| Public page of a member tool | `/meet-krepay` beside `/krepay`, `/meet-kreto` beside `/kreto` | PASS |
| Trailing slash | None | PARTIAL (R-19) |
| Host | `https://www.kretopia.com` | PARTIAL: 10 places use the address without `www` |
| Retired addresses | Only in `LEGACY_REDIRECTS`, kept forever | PASS, tested |

Do not rename working addresses for style. Shared links, QR codes and emails depend on them.

## Parameters

| Use | Convention | Differences found |
|---|---|---|
| Item ids | `:id`, or `:projectId` when named | Mixed; harmless |
| Private links | `:token` | `:claimToken`, `:code` |
| Return after sign-in | `?next=` | About 40 links use `?redirect=`, which also works. One uses `?return=`, which does not |
| Sign-in form | `?tab=signin` or `?tab=signup` | `?mode=signin` is not read |
| Message recipient | `?user=` | `?to=` and `?with=` also work |

## Product names

| Product name | URL | Internal name | Verdict |
|---|---|---|---|
| Creative Passport | `/profile` (own), `/epk/:id` (public), `/creative-passport` (presentation) | `Profile`, `CreatorEPK` | Consistent for users. Three addresses, three roles |
| Studio | `/studio` | `WorkHome`, `ThriveDesk` | PARTIAL: the company menu and several buttons say "Studios" |
| KrePay | `/krepay` | `ThrivePay` | PASS for users |
| Stages | `/stages` | `Stages`, `circle` folders | **Undecided:** the menu says "Stages", while the footer, Discover and Ecosystem say "SoundStages" |
| Match, Scout, Kreto, Events | Same as name | `Meetup` for Events, `KretoTab` for Kreto | PASS |
| Opportunities | `/opportunities`, `/scout` | `Opportunities`, `Scout` | PARTIAL: also "Gigs" and "Jobs" in company menus |
| ThriveFund | `/fund` | `Fund*` | **Undecided:** the former brand is still visible to users |
| Crews | `/crews` | `Circles`, `CircleDetail` | PASS for users |
| Hire talent | `/talent-finder` | `TalentFinder` | PARTIAL: the footer says "Talent Search" and opens `/search` |

`docs/naming.md` already records why older internal names stay. Keep that rule: users see the new name, and stored data keeps the old one.

## Files and code

| Item | Convention | Status |
|---|---|---|
| Pages | PascalCase in `src/pages` | PASS |
| Component folders | kebab-case by feature | PARTIAL: `privateFirst` |
| Hooks | `useName` | PASS |
| Imports | `@/` alias, or relative within a folder | PASS: 0 unresolved, 0 letter-case mismatches |
| Edge functions | kebab-case | PASS: all 227 called from the app exist in the repository |
| Page titles | "Name \| Kretopia" | PARTIAL: some use a dash or a dot |
| Route constants | `ROUTES` and `routePath` | PARTIAL: most links are typed by hand |

## Decisions to make

1. "Stages" or "SoundStages" for users.
2. "Studio" or "Studios".
3. Whether ThriveFund keeps its name.
4. One page-title format.
