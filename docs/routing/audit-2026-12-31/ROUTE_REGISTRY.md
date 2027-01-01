# ROUTE_REGISTRY

**Audited:** Kretopia/kretopia-connect, `main` at `87489ec` (2026-12-31). Read-only: no repository file was changed.

196 `<Route>` declarations plus 29 generated legacy patterns = **225 route patterns**. No duplicated static path. Declared in `src/App.tsx`; all routes are flat (no nested parent route) and share one layout, `AppContent`, whose header and footer are chosen by `src/lib/appChrome.ts`.

- **Canonical** is the path itself for pages and the target for redirects.
- **Links in** counts references in mounted source code, not traffic.
- **Visitor result** is what a signed-out browser showed on the production build with **all external hosts blocked**. For pages that load data, "no text rendered" or "short" can be a loading state, not a defect. Confirmed visitor failures are in ROUTING_AUDIT_REPORT.md (R-01).
- "ProtectedRoute" does **not** block visitors today: see R-01.

## Admin (10)

| Path | Type | Component or target | Source file | App.tsx line | Parameters | Links in | Visitor result |
|---|---|---|---|---|---|---|---|
| `/admin` | Page, ProtectedRoute | Admin | `Admin.tsx` | 540 | - | 2 | no text rendered |
| `/admin/weekly-note` | Page, ProtectedRoute | AdminWeeklyNote | `AdminWeeklyNote.tsx` | 541 | - | 1 | to `/auth` |
| `/admin/external` | Page, ProtectedRoute | AdminExternal | `AdminExternal.tsx` | 542 | - | 0 | renders |
| `/admin/founding-circle` | Page, ProtectedRoute | AdminFoundingCircle | `AdminFoundingCircle.tsx` | 543 | - | 0 | to `/` |
| `/admin/disputes` | Page, ProtectedRoute | AdminDisputes | `AdminDisputes.tsx` | 544 | - | 0 | to `/auth` |
| `/analytics` | Redirect | `/admin` | - | 545 | - | 0 | to `/admin` |
| `/admin-broadcast` | Redirect | `/admin` | - | 546 | - | 0 | to `/admin` |
| `/waitlist-admin` | Redirect | `/admin` | - | 547 | - | 0 | to `/admin` |
| `/test-emails` | Redirect | `/admin` | - | 548 | - | 0 | to `/admin` |
| `/feedback-admin` | Redirect | `/admin` | - | 549 | - | 0 | to `/admin` |

## Auth and invitations (6)

| Path | Type | Component or target | Source file | App.tsx line | Parameters | Links in | Visitor result |
|---|---|---|---|---|---|---|---|
| `/auth` | Page | Auth | `Auth.tsx` | 377 | - | 136 | renders |
| `/.lovable/oauth/consent` | Page | OAuthConsent | `OAuthConsent.tsx` | 378 | - | 0 | short: Can't load this request Missing authorization |
| `/claim` | Page | Claim | `Claim.tsx` | 379 | - | 1 | to `/auth?tab=signup` |
| `/start` | Page | StartMyPassport | - | 426 | - | 1 | to `/auth?tab=signup&mode=classic&next=%2Fprofile&src=start` |
| `/join/:code` | Page | JoinWithCode | `JoinWithCode.tsx` | 533 | :code | 1 | renders |
| `/accept-invite/:projectId` | Page | AcceptInvite | `AcceptInvite.tsx` | 536 | :projectId | 1 | to `/auth?redirect=%2Faccept-invite%2F:id` |

## Discovery and hiring (27)

| Path | Type | Component or target | Source file | App.tsx line | Parameters | Links in | Visitor result |
|---|---|---|---|---|---|---|---|
| `/market` | Redirect | `/opportunities` | - | 500 | - | 0 | to `/scout?tab=scouted` |
| `/market/:listingId` | Redirect | `/opportunities` | - | 501 | :listingId | 0 | to `/scout?tab=scouted` |
| `/talent-manager` | Page, ProtectedRoute | TalentManager | `TalentManager.tsx` | 502 | - | 2 | to `/auth` |
| `/nearby` | Page | NearbyCreators | `NearbyCreators.tsx` | 511 | - | 2 | short: Discover Nearby Browse Locate |
| `/explore` | Redirect | `/nearby` | - | 514 | - | 0 | to `/nearby` |
| `/opportunity/:id` | Page | OpportunityDetail | `OpportunityDetail.tsx` | 583 | :id | 27 | short: Loading gig details... |
| `/opportunity-dashboard` | Page, ProtectedRoute | OpportunityDashboard | `OpportunityDashboard.tsx` | 584 | - | 5 | to `/auth` |
| `/talent-finder` | Page, ProtectedRoute | TalentFinder | `TalentFinder.tsx` | 586 | - | 15 | renders |
| `/search` | Page | SearchPage | `SearchPage.tsx` | 601 | - | 4 | renders |
| `/directory` | Redirect | `/discover` | - | 602 | - | 0 | to `/discover` |
| `/discover` | Page | DiscoverRoute | - | 604 | - | 13 | renders |
| `/discover-preview` | Page | DiscoverPublic | `DiscoverPublic.tsx` | 605 | - | 0 | renders |
| `/match` | Page | MatchRoute | - | 606 | - | 24 | renders |
| `/opportunities` | Page | Opportunities | `Opportunities.tsx` | 609 | - | 11 | to `/scout?tab=scouted` |
| `/scout` | Page, ProtectedRoute | Scout | `Scout.tsx` | 611 | - | 23 | renders |
| `/opportunities/scout` | Redirect (keeps query) | `SCOUT_PATH` | - | 612 | - | 0 | to `/scout` |
| `/claim/:claimToken` | Page | ClaimProfile | `ClaimProfile.tsx` | 626 | :claimToken | 0 | no text rendered |
| `/listing/:id` | Page | ExternalListing | `ExternalListing.tsx` | 627 | :id | 4 | short: Loading listing |
| `/claim-listing/:id/:token` | Page, ProtectedRoute | ClaimListing | `ClaimListing.tsx` | 628 | :id, :token | 0 | renders |
| `/claim-listing/:id` | Page, ProtectedRoute | ClaimListing | `ClaimListing.tsx` | 629 | :id | 1 | renders |
| `/post-opportunity` | Page | PostOpportunity | `PostOpportunity.tsx` | 630 | - | 20 | renders |
| `/claim-gig/:token` | Page | ClaimGig | `ClaimGig.tsx` | 631 | :token | 0 | short: 🔍 Gig Not Found This claim link may be inval |
| `/claim-event/:token` | Page | ClaimEvent | `ClaimEvent.tsx` | 632 | :token | 0 | renders |
| `/verify-opportunity` | Page | VerifyOpportunity | `VerifyOpportunity.tsx` | 633 | - | 0 | short: Verification failed No verification token fou |
| `/production` | Page | ProductionPage | `ProductionPage.tsx` | 639 | - | 2 | short: Sign in to see who worked on this project Sig |
| `/intel` | Page, ProtectedRoute | Intel | `Intel.tsx` | 642 | - | 4 | no text rendered |
| `/marketplace` | Redirect | `/opportunities` | - | 652 | - | 0 | to `/scout?tab=scouted` |

## Events (8)

| Path | Type | Component or target | Source file | App.tsx line | Parameters | Links in | Visitor result |
|---|---|---|---|---|---|---|---|
| `/events/backstage` | Legacy redirect | LegacyRedirect | - | 608 | - | 0 | to `/auth?redirect=/events/backstage` |
| `/events/backstage/*` | Legacy redirect | LegacyRedirect | - | 608 | - | 0 | to `/` |
| `/events/:id` | Legacy redirect | LegacyRedirect | - | 608 | :id | 1 | to `/event/:id` |
| `/event/:eventId` | Page | EventPage | `EventPage.tsx` | 615 | :eventId | 40 | no text rendered |
| `/event/:eventId/confirmed` | Page | EventConfirmed | `EventConfirmed.tsx` | 616 | :eventId | 0 | no text rendered |
| `/event/:eventId/pass` | Page | GuestPass | `GuestPass.tsx` | 617 | :eventId | 1 | no text rendered |
| `/events` | Page | Meetup | `Meetup.tsx` | 620 | - | 17 | renders |
| `/events/manage` | Page | MeetupManage | `MeetupManage.tsx` | 621 | - | 2 | to `/auth?redirect=/events/manage` |

## Fallback (1)

| Path | Type | Component or target | Source file | App.tsx line | Parameters | Links in | Visitor result |
|---|---|---|---|---|---|---|---|
| `*` | Fallback | CatchAllRedirect | - | 658 | - | 25 | NOT VERIFIED |

## Legal and email (5)

| Path | Type | Component or target | Source file | App.tsx line | Parameters | Links in | Visitor result |
|---|---|---|---|---|---|---|---|
| `/terms` | Page | Terms | `Terms.tsx` | 555 | - | 8 | renders |
| `/privacy` | Page | Privacy | `Privacy.tsx` | 556 | - | 9 | renders |
| `/community-guidelines` | Page | CommunityGuidelines | `CommunityGuidelines.tsx` | 557 | - | 4 | renders |
| `/unsubscribe` | Page | Unsubscribe | `Unsubscribe.tsx` | 568 | - | 0 | renders |
| `/email-unsubscribe` | Page | EmailUnsubscribe | `EmailUnsubscribe.tsx` | 569 | - | 1 | short: Invalid link This unsubscribe link is invalid |

## Onboarding (3)

| Path | Type | Component or target | Source file | App.tsx line | Parameters | Links in | Visitor result |
|---|---|---|---|---|---|---|---|
| `/onboarding` | Page, ProtectedRoute | Onboarding | `Onboarding.tsx` | 385 | - | 5 | renders |
| `/unboarding` | Redirect | `/onboarding` | - | 386 | - | 0 | to `/onboarding` |
| `/company-onboarding` | Page, ProtectedRoute | CompanyOnboarding | `CompanyOnboarding.tsx` | 389 | - | 1 | renders |

## Passport and profiles (28)

| Path | Type | Component or target | Source file | App.tsx line | Parameters | Links in | Visitor result |
|---|---|---|---|---|---|---|---|
| `/profile` | Page, ProtectedRoute | Profile | `Profile.tsx` | 408 | - | 54 | short: Profile not found |
| `/profile/edit` | Redirect | `/profile?edit=true` | - | 410 | - | 6 | to `/profile?edit=true` |
| `/profile/:userId` | Page | CreatorEPK | `CreatorEPK.tsx` | 418 | :userId | 82 | short: Opening your Creative Passport… |
| `/dispute/:creditId` | Page, ProtectedRoute | DisputeCredit | `DisputeCredit.tsx` | 419 | :creditId | 0 | no text rendered |
| `/dispute-manage/:disputeId` | Page, ProtectedRoute | DisputeManage | `DisputeManage.tsx` | 420 | :disputeId | 0 | no text rendered |
| `/epk/:userId` | Page | CreatorEPK | `CreatorEPK.tsx` | 421 | :userId | 2 | short: Opening your Creative Passport… |
| `/comp/:userId` | Page | CompCard | `CompCard.tsx` | 422 | :userId | 2 | no text rendered |
| `/passport` | Redirect (keeps query) | `/match?tab=browse&view=grid` | - | 425 | - | 5 | to `/match?tab=browse&view=grid` |
| `/passport/comp-card` | Page, ProtectedRoute | CompCardBuilder | `CompCardBuilder.tsx` | 427 | - | 1 | no text rendered |
| `/passport/:passportId` | Page | HandleResolver | `HandleResolver.tsx` | 428 | :passportId | 0 | no text rendered |
| `/:handle/room` | Page | PersonalRoom | `PersonalRoom.tsx` | 431 | :handle | 1 | renders |
| `/:handle/book` | Page | BookingPage | `BookingPage.tsx` | 432 | :handle | 3 | no text rendered |
| `/:handle/services/:slug` | Page | ServiceBookingPage | `ServiceBookingPage.tsx` | 433 | :handle, :slug | 1 | renders |
| `/:handle/bookings` | Page | BookingPortalPage | `BookingPortalPage.tsx` | 434 | :handle | 1 | renders |
| `/site/:userId` | Page | CreatorSite | `CreatorSite.tsx` | 435 | :userId | 0 | no text rendered |
| `/website-builder` | Page, ProtectedRoute | WebsiteBuilder | `WebsiteBuilder.tsx` | 436 | - | 1 | no text rendered |
| `/my-analytics` | Redirect | `/profile` | - | 441 | - | 0 | to `/profile` |
| `/credits` | Page | CreditsDashboard | `CreditsDashboard.tsx` | 593 | - | 20 | renders |
| `/credits/new` | Redirect | `/profile?add=credit` | - | 594 | - | 1 | to `/profile` |
| `/credits/mine` | Redirect | `/credits` | - | 595 | - | 0 | to `/credits` |
| `/credits/hub` | Redirect | `/credits` | - | 596 | - | 0 | to `/credits` |
| `/credits/project/:projectId` | Page | ICDBProjectPage | `ICDBProjectPage.tsx` | 597 | :projectId | 4 | no text rendered |
| `/credits/discover` | Redirect | `/discover` | - | 598 | - | 0 | to `/discover` |
| `/verify-credit` | Page | BrandVerify | `BrandVerify.tsx` | 599 | - | 0 | short: Brand Verification No verification token prov |
| `/endorse` | Page | EndorseSkill | `EndorseSkill.tsx` | 624 | - | 0 | renders |
| `/submit-review` | Page | SubmitReview | `SubmitReview.tsx` | 625 | - | 0 | renders |
| `/credit-verify` | Page | CreditVerify | `CreditVerify.tsx` | 634 | - | 0 | renders |
| `/:username` | Page | CreatorSiteByUsername | `CreatorSiteByUsername.tsx` | 655 | :username | 20 | no text rendered |

## Payments and fund (14)

| Path | Type | Component or target | Source file | App.tsx line | Parameters | Links in | Visitor result |
|---|---|---|---|---|---|---|---|
| `/fund` | Page | Fund | `Fund.tsx` | 466 | - | 6 | renders |
| `/fund/new` | Page, ProtectedRoute | FundNew | `FundNew.tsx` | 467 | - | 5 | renders |
| `/fund/manage` | Page, ProtectedRoute | FundManage | `FundManage.tsx` | 468 | - | 2 | renders |
| `/fund/:slug` | Page | FundCampaign | `FundCampaign.tsx` | 469 | :slug | 5 | no text rendered |
| `/pricing` | Page | PublicPricing | `Pricing.tsx` | 472 | - | 6 | renders |
| `/subscription` | Page, real gate | Subscription | `Subscription.tsx` | 473 | - | 24 | to `/auth?tab=signin&next=%2Fsubscription` |
| `/krepay` | Page, ProtectedRoute | ThrivePay | `ThrivePay.tsx` | 474 | - | 36 | no text rendered |
| `/guest-pay` | Page | GuestPay | `GuestPay.tsx` | 475 | - | 0 | renders |
| `/purchase-success` | Page | PaymentSuccess | `PaymentSuccess.tsx` | 476 | - | 0 | short: Verifying your payment... This will only take |
| `/payment-success` | Page | PaymentSuccess | `PaymentSuccess.tsx` | 477 | - | 1 | short: Verifying your payment... This will only take |
| `/billing/checkout` | Page | BillingCheckout | `BillingCheckout.tsx` | 479 | - | 0 | renders |
| `/payment-canceled` | Page | PaymentCanceled | `PaymentCanceled.tsx` | 489 | - | 0 | renders |
| `/pay/invoice/:id` | Page | PayInvoice | `PayInvoice.tsx` | 490 | :id | 0 | short: Failed to fetch |
| `/pay/:slug` | Page | PayLink | `PayLink.tsx` | 491 | :slug | 1 | short: Failed to fetch |

## Public and other (78)

| Path | Type | Component or target | Source file | App.tsx line | Parameters | Links in | Visitor result |
|---|---|---|---|---|---|---|---|
| `/` | Page | DefaultRoute | - | 373 | - | 76 | renders |
| `/home-original` | Page | DefaultRoute | - | 374 | - | 0 | renders |
| `/landing` | Page | Welcome | `Welcome.tsx` | 375 | - | 1 | renders |
| `/agents` | Page | AgentsActivity | `AgentsActivity.tsx` | 380 | - | 1 | renders |
| `/demo/agent` | Page | DemoAgent | `DemoAgent.tsx` | 381 | - | 0 | renders |
| `/founder-kit` | Page | FounderKitOnePager | `FounderKitOnePager.tsx` | 382 | - | 0 | renders |
| `/founder-kit/onepager` | Page | FounderKitOnePager | `FounderKitOnePager.tsx` | 383 | - | 0 | renders |
| `/founder-kit/metrics` | Page | FounderKitMetrics | `FounderKitMetrics.tsx` | 384 | - | 1 | renders |
| `/founding-member` | Redirect (keeps query) | `FOUNDING_STATUS_PATH` | - | 388 | - | 0 | to `/creative-circle#founding` |
| `/dashboard` | Redirect | `/` | - | 415 | - | 0 | to `/` |
| `/messages` | Page, ProtectedRoute | Messages | `Messages.tsx` | 438 | - | 33 | renders |
| `/settings` | Page, ProtectedRoute | Settings | `Settings.tsx` | 439 | - | 3 | renders |
| `/settings/copilot-memory` | Page, ProtectedRoute | CopilotMemory | `CopilotMemory.tsx` | 440 | - | 1 | renders |
| `/guide` | Redirect | `/` | - | 444 | - | 0 | to `/` |
| `/founding-circle` | Page | FoundingCircle | `FoundingCircle.tsx` | 481 | - | 3 | to `/` |
| `/founding-circle/apply` | Page | FoundingCircleApply | `FoundingCircleApply.tsx` | 482 | - | 1 | to `/` |
| `/founding-circle/status` | Page | FoundingCircleStatus | `FoundingCircleStatus.tsx` | 483 | - | 5 | to `/` |
| `/founding-circle/invitation` | Page | FoundingCircleInvitation | `FoundingCircleInvitation.tsx` | 484 | - | 1 | to `/` |
| `/see-awards` | Page | SeeAwards | `SeeAwards.tsx` | 485 | - | 0 | renders |
| `/see-awards/claim` | Page | SeeAwardsClaim | `SeeAwardsClaim.tsx` | 486 | - | 1 | renders |
| `/private-work` | Page, ProtectedRoute | PrivateWorkPreview | `PrivateWorkPreview.tsx` | 487 | - | 0 | Dormant (flag off) |
| `/sales` | Page, ProtectedRoute | SalesDashboard | `SalesDashboard.tsx` | 494 | - | 4 | no text rendered |
| `/leads` | Page, ProtectedRoute | SalesDashboard | `SalesDashboard.tsx` | 495 | - | 0 | no text rendered |
| `/rolodex` | Page, ProtectedRoute | SalesDashboard | `SalesDashboard.tsx` | 496 | - | 0 | no text rendered |
| `/outreach` | Page, ProtectedRoute | SalesDashboard | `SalesDashboard.tsx` | 497 | - | 0 | no text rendered |
| `/challenges` | Redirect | `/` | - | 498 | - | 0 | to `/` |
| `/challenges/:id` | Redirect | `/` | - | 499 | :id | 0 | to `/` |
| `/representation` | Page, ProtectedRoute | Representation | `Representation.tsx` | 503 | - | 1 | to `/` |
| `/representation/:token` | Page, ProtectedRoute | Representation | `Representation.tsx` | 504 | :token | 1 | to `/` |
| `/creative-circle` | Page, ProtectedRoute | CreativeCircle | `CreativeCircle.tsx` | 505 | - | 2 | no text rendered |
| `/ambassadors` | Page | Ambassadors | `Ambassadors.tsx` | 506 | - | 2 | renders |
| `/ambassador` | Page, ProtectedRoute | Ambassador | `Ambassador.tsx` | 507 | - | 1 | to `/auth?redirect=/ambassador` |
| `/checkin` | Redirect | `/` | - | 508 | - | 0 | to `/` |
| `/scene` | Page | Scene | `Scene.tsx` | 513 | - | 2 | renders |
| `/magazine/:slug` | Page | MagazineArticlePage | `MagazineArticlePage.tsx` | 517 | :slug | 4 | no text rendered |
| `/magazine` | Redirect | `/scene?tab=magazine` | - | 518 | - | 3 | to `/scene?tab=magazine` |
| `/podcast` | Redirect | `/scene?tab=podcast` | - | 519 | - | 0 | to `/scene?tab=podcast` |
| `/spotlight` | Redirect | `/` | - | 521 | - | 0 | to `/` |
| `/install` | Page | Install | `Install.tsx` | 524 | - | 1 | renders |
| `/platform` | Redirect | `/landing` | - | 558 | - | 0 | to `/landing` |
| `/about` | Page | About | `About.tsx` | 559 | - | 2 | renders |
| `/for-creatives` | Page | ForCreatives | `ForCreatives.tsx` | 560 | - | 2 | renders |
| `/for-companies` | Page | ForCompanies | `ForCompanies.tsx` | 561 | - | 2 | renders |
| `/meet-kreto` | Page | MeetKreto | `MeetKreto.tsx` | 562 | - | 6 | renders |
| `/new-year` | Page | NewYear | `NewYear.tsx` | 563 | - | 1 | renders |
| `/meet-krepay` | Page | KrePay | `KrePay.tsx` | 565 | - | 3 | renders |
| `/creative-passport` | Page | CreativePassport | `CreativePassport.tsx` | 566 | - | 2 | renders |
| `/contact` | Page | Contact | `Contact.tsx` | 567 | - | 6 | renders |
| `/partner-directory` | Redirect | `/` | - | 579 | - | 1 | to `/` |
| `/partner-submit` | Redirect | `/` | - | 580 | - | 1 | to `/` |
| `/rewards` | Redirect | `/` | - | 589 | - | 0 | to `/` |
| `/rewards-shop` | Redirect | `/` | - | 590 | - | 0 | to `/` |
| `/desk` | Legacy redirect | LegacyRedirect | - | 608 | - | 0 | to `/studio` |
| `/desk/*` | Legacy redirect | LegacyRedirect | - | 608 | - | 0 | to `/studio/x1` |
| `/wallet` | Legacy redirect | LegacyRedirect | - | 608 | - | 1 | to `/krepay` |
| `/wallet/*` | Legacy redirect | LegacyRedirect | - | 608 | - | 0 | to `/` |
| `/purchases` | Legacy redirect | LegacyRedirect | - | 608 | - | 0 | to `/krepay` |
| `/purchases/*` | Legacy redirect | LegacyRedirect | - | 608 | - | 0 | to `/` |
| `/accounting` | Legacy redirect | LegacyRedirect | - | 608 | - | 0 | to `/krepay?tab=earnings` |
| `/accounting/*` | Legacy redirect | LegacyRedirect | - | 608 | - | 0 | to `/` |
| `/circle` | Legacy redirect | LegacyRedirect | - | 608 | - | 0 | to `/stages` |
| `/circle/*` | Legacy redirect | LegacyRedirect | - | 608 | - | 0 | to `/crew/x1` |
| `/soundstages` | Legacy redirect | LegacyRedirect | - | 608 | - | 0 | to `/stages` |
| `/soundstages/*` | Legacy redirect | LegacyRedirect | - | 608 | - | 0 | to `/` |
| `/sound-stages` | Legacy redirect | LegacyRedirect | - | 608 | - | 0 | to `/stages` |
| `/sound-stages/*` | Legacy redirect | LegacyRedirect | - | 608 | - | 0 | to `/` |
| `/agent` | Legacy redirect | LegacyRedirect | - | 608 | - | 0 | to `/stages` |
| `/agent/*` | Legacy redirect | LegacyRedirect | - | 608 | - | 0 | to `/` |
| `/meetup` | Legacy redirect | LegacyRedirect | - | 608 | - | 0 | to `/events` |
| `/meetup/*` | Legacy redirect | LegacyRedirect | - | 608 | - | 0 | to `/event/x1` |
| `/meetups` | Legacy redirect | LegacyRedirect | - | 608 | - | 0 | to `/events` |
| `/meetups/*` | Legacy redirect | LegacyRedirect | - | 608 | - | 0 | to `/` |
| `/kreto` | Page, ProtectedRoute | KretoTab | `KretoTab.tsx` | 637 | - | 5 | renders |
| `/perks` | Page, ProtectedRoute | PerksTab | `PerksTab.tsx` | 638 | - | 1 | renders |
| `/notifications` | Page, ProtectedRoute | NotificationsPage | `Notifications.tsx` | 640 | - | 1 | renders |
| `/inbox` | Page, ProtectedRoute | InboxPage | `Inbox.tsx` | 641 | - | 6 | renders |
| `/spark` | Redirect | `/` | - | 650 | - | 0 | to `/` |
| `/cre8` | Redirect | `/` | - | 651 | - | 0 | to `/` |

## Share links (6)

| Path | Type | Component or target | Source file | App.tsx line | Parameters | Links in | Visitor result |
|---|---|---|---|---|---|---|---|
| `/shared-work` | Page | SharedWorkPreview | `SharedWorkPreview.tsx` | 488 | - | 0 | Dormant (flag off) |
| `/share/gig/:id` | Share redirect | ShareGigRedirect | `ShareRedirects.tsx` | 572 | :id | 2 | to `/opportunity/:id` |
| `/share/profile/:id` | Share redirect | ShareProfileRedirect | `ShareRedirects.tsx` | 573 | :id | 1 | to `/profile/:id` |
| `/share/event/:id` | Share redirect | ShareEventRedirect | `ShareRedirects.tsx` | 574 | :id | 1 | to `/event/:id` |
| `/share/magazine/:slug` | Share redirect | ShareMagazineRedirect | `ShareRedirects.tsx` | 575 | :slug | 0 | to `/magazine/tok0123456789` |
| `/share/fund/:slug` | Share redirect | ShareCampaignRedirect | `ShareRedirects.tsx` | 576 | :slug | 1 | to `/fund/tok0123456789` |

## Stages, crews, calls (13)

| Path | Type | Component or target | Source file | App.tsx line | Parameters | Links in | Visitor result |
|---|---|---|---|---|---|---|---|
| `/stages` | Page | Stages | `Stages.tsx` | 392 | - | 46 | renders |
| `/stages/speed` | Page | Stages | `Stages.tsx` | 394 | - | 3 | renders |
| `/stages/speed/:id` | Page | Stages | `Stages.tsx` | 396 | :id | 6 | renders |
| `/stages/speed/:id/recap` | Page | Stages | `Stages.tsx` | 397 | :id | 0 | renders |
| `/stages/stage/:id` | Page | Stages | `Stages.tsx` | 398 | :id | 3 | renders |
| `/stages/stage/:id/review` | Page, ProtectedRoute | Stages | `Stages.tsx` | 400 | :id | 1 | renders |
| `/stages/backstage` | Page | Stages | `Stages.tsx` | 401 | - | 5 | to `/auth?redirect=/events/backstage` |
| `/crews` | Page | Circles | `Circles.tsx` | 403 | - | 3 | renders |
| `/crew/:circleId` | Page, ProtectedRoute | CircleDetailPage | `CircleDetail.tsx` | 404 | :circleId | 6 | no text rendered |
| `/crew/:circleId/chat` | Page, ProtectedRoute | CircleChatView | `CircleChatView.tsx` | 405 | :circleId | 2 | no text rendered |
| `/circles` | Redirect | `/crews` | - | 407 | - | 0 | to `/crews` |
| `/call/:token` | Page | GuestCall | `GuestCall.tsx` | 527 | :token | 1 | renders |
| `/meet/:meetingId` | Page | CallPage | `CallPage.tsx` | 528 | :meetingId | 0 | renders |

## Studio and work (26)

| Path | Type | Component or target | Source file | App.tsx line | Parameters | Links in | Visitor result |
|---|---|---|---|---|---|---|---|
| `/studio` | Page, ProtectedRoute | WorkHome | `WorkHome.tsx` | 447 | - | 32 | no text rendered |
| `/studio/new-room` | Page, ProtectedRoute | NewRoomPage | `NewRoomPage.tsx` | 448 | - | 3 | renders |
| `/studio/import` | Page, ProtectedRoute | StudioImport | `StudioImport.tsx` | 449 | - | 1 | renders |
| `/shortlists` | Page, ProtectedRoute | Shortlists | `Shortlists.tsx` | 450 | - | 0 | short: Please sign in to manage your shortlists. |
| `/studio/:projectId` | Page | StudioProjectOrRecap | - | 452 | :projectId | 52 | no text rendered |
| `/studio/:id/thrive/generate` | Page, ProtectedRoute | ThriveGenerate | `ThriveGenerate.tsx` | 453 | :id | 2 | renders |
| `/thrive/generate` | Page, ProtectedRoute | ThriveGenerate | `ThriveGenerate.tsx` | 454 | - | 0 | renders |
| `/brand-vault` | Page, ProtectedRoute | BrandVault | `BrandVault.tsx` | 455 | - | 6 | renders |
| `/deck/:token` | Page | SharedDeck | `SharedDeck.tsx` | 456 | :token | 0 | short: Not found TypeError: Failed to fetch |
| `/manage` | Page, ProtectedRoute | ManageHub | `ManageHub.tsx` | 459 | - | 0 | renders |
| `/manage/bookings` | Page, ProtectedRoute | ManageBookings | `ManageBookings.tsx` | 460 | - | 3 | short: Loading |
| `/clients` | Page, ProtectedRoute | Clients | `Clients.tsx` | 461 | - | 2 | renders |
| `/recordings` | Page, ProtectedRoute | Recordings | `Recordings.tsx` | 462 | - | 4 | renders |
| `/clients/:clientId` | Page, ProtectedRoute | ClientDetail | `ClientDetail.tsx` | 463 | :clientId | 2 | short: Loading client |
| `/studio/:projectId/crew` | Page | EventCrewMode | `EventCrewMode.tsx` | 512 | :projectId | 2 | short: Sign in to view crew mode. |
| `/guest/:token` | Page | GuestStudio | `GuestStudio.tsx` | 529 | :token | 1 | renders |
| `/review/:token` | Page | ProjectReview | `ProjectReview.tsx` | 530 | :token | 0 | short: Loading review… |
| `/studio/join/:token` | Page | JoinGuestStudio | `JoinGuestStudio.tsx` | 537 | :token | 0 | to `/auth?redirect=%2Fstudio%2Fjoin%2Ftok0123456789` |
| `/deck` | Redirect | `/` | - | 552 | - | 0 | to `/` |
| `/manage-opportunities` | Page, ProtectedRoute | ManageOpportunities | `ManageOpportunities.tsx` | 585 | - | 3 | no text rendered |
| `/thrivepay` | Legacy redirect | LegacyRedirect | - | 608 | - | 0 | to `/krepay` |
| `/thrivepay/*` | Legacy redirect | LegacyRedirect | - | 608 | - | 0 | to `/` |
| `/thrivemoney` | Legacy redirect | LegacyRedirect | - | 608 | - | 0 | to `/krepay?tab=earnings` |
| `/thrivemoney/*` | Legacy redirect | LegacyRedirect | - | 608 | - | 0 | to `/` |
| `/thrive-ai` | Legacy redirect | LegacyRedirect | - | 608 | - | 0 | to `/stages` |
| `/thrive-ai/*` | Legacy redirect | LegacyRedirect | - | 608 | - | 0 | to `/` |

