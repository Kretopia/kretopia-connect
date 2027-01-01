# LINK_INTEGRITY_REPORT

**Audited:** Kretopia/kretopia-connect, `main` at `87489ec` (2026-12-31). Read-only: no repository file was changed.

## How links were checked

1. Every navigation reference in `src` (JSX link attributes, `navigate()`, `window.location`, `window.open`, and link fields in objects) was extracted from the syntax tree and matched with the app's own React Router matcher.
2. Files not reachable by import from `main.tsx` were separated: their links are never shown. "Mounted" below means reachable by import, which does not prove every user sees the control.
3. A browser rendered the build on 235 addresses as a visitor and collected 4,318 anchors (101 distinct).
4. The dead destinations were opened with a mocked signed-in member, and landed on Home.

## Totals

| Set | References |
|---|---|
| Extracted in `src` | 1977 |
| In code reachable from the app entry | 1657 |
| Resolves to a page | 1022 |
| Resolves through a redirect | 19 |
| **Dead destination, mounted** | **36** |
| Dead destination, unmounted files | 19 |
| Built at runtime, NOT VERIFIED statically | 465 |
| External | 30 |
| Mail or share schemes | 17 |
| In-page anchors | 42 |
| Links in edge functions | 198 (188 resolve) |

Remaining extracted entries are empty form defaults, one asset, dormant-feature links and the legacy map itself.

## Dead destinations in mounted code: FAIL

All of these end on Home with no message.

| Source | Destination | Likely intended |
|---|---|---|
| `components/GlobalErrorBoundary.tsx:54` | `/today` | `/` |
| `components/PostOpportunityDialog.tsx:362` | `/u/:x` | `/@username` or `/profile/:id` |
| `components/circle/hub/CircleMediaTab.tsx:92` | `/u/:x` | `/@username` or `/profile/:id` |
| `components/circle/hub/CircleMediaTab.tsx:120` | `/credit/:x` | `/credits/project/:id` (check id type) |
| `components/circle/hub/CircleOverviewTab.tsx:188` | `/projects/new` | `/studio` |
| `components/circle/hub/CircleOverviewTab.tsx:198` | `/project/:x` | `/studio/:id` |
| `components/desk/DeskCommandPalette.tsx:150` | `/calendar` | no equivalent page: product decision |
| `components/desk/TodayStrip.tsx:162` | `/calendar` | no equivalent page: product decision |
| `components/home/PersonaCardsRow.tsx:108` | `/gigs` | `/opportunities` or `/scout` |
| `components/home/PersonaCardsRow.tsx:145` | `/projects/:x?tab=podcast` | `/studio` |
| `components/home/PersonaCardsRow.tsx:145` | `/projects` | `/studio` |
| `components/kreto/KretoSettings.tsx:130` | `/copilot-memory` | `/settings/copilot-memory` |
| `components/project/finance/FinanceHub.tsx:458` | `/invoice/:x` | `/pay/invoice/:id` with its token |
| `components/sessions/EventGroupChatCard.tsx:115` | `/messages/:x` | a group parameter on `/messages` (none exists yet) |
| `components/sessions/EventGroupChatCard.tsx:172` | `/messages/:x` | a group parameter on `/messages` (none exists yet) |
| `components/sessions/EventGroupChatCard.tsx:190` | `/messages/:x` | a group parameter on `/messages` (none exists yet) |
| `components/sessions/EventGuestRoster.tsx:203` | `/u/:x` | `/@username` or `/profile/:id` |
| `components/sessions/EventInlineChat.tsx:122` | `/messages/:x` | a group parameter on `/messages` (none exists yet) |
| `components/sessions/EventInlineChat.tsx:139` | `/messages/:x` | a group parameter on `/messages` (none exists yet) |
| `components/swipe/SwipeStack.tsx:365` | `/invite` | no equivalent page: product decision |
| `components/thrivepay/TrustControlsCard.tsx:51` | `/payment-history` | `/krepay` tab: product decision |
| `lib/afterClaimNudges.ts:155` | `/projects` | `/studio` |
| `lib/agentActionPresentation.ts:91` | `/gigs/:x` | `/opportunity/:id` |
| `lib/agentActionPresentation.ts:91` | `/gigs` | `/opportunities` or `/scout` |
| `lib/agentActionPresentation.ts:246` | `/credits/:x` | `/credits/project/:id` (check id type) |
| `lib/agentActionPresentation.ts:278` | `/gigs/:x` | `/opportunity/:id` |
| `lib/agentActionPresentation.ts:278` | `/gigs` | `/opportunities` or `/scout` |
| `lib/pushNotifications.ts:163` | `/projects` | `/studio` |
| `pages/CuratedStage.tsx:320` | `/u/:x` | `/@username` or `/profile/:id` |
| `pages/EventBackstage.tsx:325` | `/messages/:x` | a group parameter on `/messages` (none exists yet) |
| `pages/EventBackstage.tsx:338` | `/messages/:x` | a group parameter on `/messages` (none exists yet) |
| `pages/Intel.tsx:179` | `/gigs/:x` | `/opportunity/:id` |
| `pages/Intel.tsx:188` | `/u/:x` | `/@username` or `/profile/:id` |
| `pages/Notifications.tsx:112` | `/gigs/new` | `/post-opportunity` |
| `pages/SpeedRecap.tsx:147` | `/u/:x` | `/@username` or `/profile/:id` |
| `pages/ThrivePay.tsx:400` | `/payment-history` | `/krepay` tab: product decision |

### Found in the 1 January check

These build a full address for sharing, so the first extraction missed them. A second scan of 127 such addresses found no others.

| Source | Destination | Correct address |
|---|---|---|
| `components/project/finance/FinanceHub.tsx:130` | `https://www.kretopia.com/invoice/:id` | `/pay/invoice/:id?t=token` |
| `components/profile/ShareableCreatorCard.tsx:49` | `https://www.kretopia.com/u/name` | `/profile/:id` |

## Dead destinations in edge functions: FAIL

| Source | Destination | Effect |
|---|---|---|
| `integration-oauth-callback/index.ts:65` | `/studio-import?...` | OAuth return lands on Home (R-04) |
| `speed-session-recap/index.ts:178` | `/u/:id` | Profile links in the recap (R-06) |
| `stripe-marketplace-webhook/index.ts:724` | `/orders` | Sale notification (R-07) |

## Links that resolve but not where they promise

| Source | Destination | What happens |
|---|---|---|
| `pages/Settings.tsx:990` | `/partner-directory` | "Partners" redirects Home |
| `pages/Settings.tsx:998` | `/partner-submit` | "Become a Partner" redirects Home |
| `components/profile/ClaimContinueBanner.tsx:60, 134` | `/profile#work-history` | No such id; the element is `work-history-section` |
| `components/credits/CreditsHireMePanel.tsx:38, 54` | `/profile/edit#hire` | The redirect drops `#hire` |
| `components/project/DeliverablesBoard.tsx:1043` | `"#"` fallback | Unreachable: the image only renders with a URL |

## Query parameters sent but never read

| Parameter | Sent from | Consequence |
|---|---|---|
| `/auth?return=` | `PostOpportunityDialog.tsx:219` | Visitor is not returned to the post form |
| `/auth?intent=claim` | `HandleResolver.tsx:106` | Ignored |
| `/auth?claim_role=` | `CreditVerify.tsx:181, 384` | Ignored |
| `/profile/:id?showClaim=true` | `UnifiedSearchDropdown.tsx:1037, 1171`, `eventAuthRedirect.ts:37` | Claim dialog does not open |
| `/studio?new=project` | `CircleAdminPanel.tsx:238` | Create dialog does not open |
| `/studio?circle=` | `CircleStudiosTab.tsx:70, 79` | No filter |
| `/studio?client=` | `ClientDetail.tsx:121, 162` | No filter or prefill |
| `/studio?focus=`, `/intel?focus=` | `TodayStrip.tsx:124`, `Discover.tsx:241` | No focus |
| `/krepay?new=1`, `?prefill=`, `?invoice=`, `?quote=` | `SendInvoiceNudge.tsx:63`, `WrapMyWeekSheet.tsx:133`, `agentActionPresentation.ts:110, 123` | The item is not opened |

`/messages?user=`, `?to=` and `?with=` are read, through `src/lib/messagesDeepLink.ts`. PASS.

## External links

| Check | Result |
|---|---|
| HTTPS | PASS: no `http:` destination in mounted code |
| Hosts found | wa.me, twitter.com, instagram.com, youtube.com, maps.google.com, www.google.com, myaccount.google.com, polygonscan.com, fonts.googleapis.com, seeeventsbaliawards.com |
| Live reachability | NOT VERIFIED: blocked by the audit network |
| New tab with `rel` | PARTIAL: 6 of 161 lack `noopener` (listed below) |
| Exposed secrets in links | None found in extracted links |

Without `rel`: `PublishedExternalListings.tsx:116`, `CompBoard.tsx:76`, `ModelStrip.tsx:36`, `ScoutAllSources.tsx:186`, `ExternalOfferCard.tsx:102`, `ExternalListing.tsx:148`. Current browsers apply `noopener` by default, so this is low severity.

## Dead destinations in unmounted files

Not visible to users. Clean up with the files.

| Source | Destination |
|---|---|
| `components/circle/hub/CircleProjectsTab.tsx:49` | `/projects/new?circleId=:x` |
| `components/circle/hub/CircleProjectsTab.tsx:57` | `/projects/new?circleId=:x` |
| `components/circle/hub/CircleProjectsTab.tsx:64` | `/project/:x` |
| `components/dashboard/LeaderboardWidget.tsx:143` | `/leaderboard` |
| `components/discover/TrendingLane.tsx:121` | `/u/:x` |
| `components/discover/TrendingLane.tsx:160` | `/credit/:x` |
| `components/home/NewMemberStarterCard.tsx:111` | `/projects` |
| `components/home/NewMemberStarterCard.tsx:113` | `/projects` |
| `components/home/OpportunityIntelCard.tsx:116` | `/gigs/:x` |
| `components/home/OpportunityIntelCard.tsx:140` | `/u/:x` |
| `components/landing/PartnerBenefitsSection.tsx:103` | `/membership` |
| `components/landing/PartnerBenefitsSection.tsx:160` | `/membership` |
| `components/onboarding/ConnectionSuccessStep.tsx:37` | `/projects` |
| `components/profile/CollaborationHistory.tsx:235` | `/projects/:x` |
| `components/profile/SettingsTab.tsx:433` | `/notification-settings` |
| `components/project/ProjectSettings.tsx:123` | `/projects` |
| `components/project/ProjectSettings.tsx:173` | `/projects` |
| `components/project/ProjectTemplates.tsx:235` | `/thrive-desk/:x` |
| `components/swipe/GuestSwipePreview.tsx:224` | `/creator/:x` |
