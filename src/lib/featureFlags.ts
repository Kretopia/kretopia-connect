// Creative Passport migration — feature flag registry.
// Every flag defaults to false. Nothing reads these yet; adding one here
// changes no existing behavior until a call site opts in explicitly.

export type FeatureFlag =
  | "FEATURE_SEARCH_V2"
  | "FEATURE_CREATIVE_RECORD"
  | "FEATURE_DISCOVERIES_V2"
  | "FEATURE_PASSPORT_REVEAL"
  | "FEATURE_AI_DRAFTS"
  | "FEATURE_ACTIVATION_CENTER_V2"
  | "FEATURE_RECOMMENDATIONS"
  | "FEATURE_OPPORTUNITIES_V2"
  // Pilot, off until product approval: the owner's one deterministic next move (Passport Live -> First Proof -> Co-Signed).
  | "FEATURE_PILOT_NEXT_MOVE"
  // Off until kretopia-app seats paid Stage buyers (its verify-stage-ticket, 2026-11-25): while off, no paid Stage ticket is
  // sold, so nobody is charged for a seat they would not get. Turn on with VITE_FEATURE_PAID_STAGE_TICKETS=true.
  | "FEATURE_PAID_STAGE_TICKETS"
  // Off until the CEO publishes it: the public SEE Events Bali Awards hub (/see-awards). While off the route sends visitors home.
  | "FEATURE_SEE_AWARDS"
  // The waving Kreto of the public hero wears a Christmas hat and holds a present, gone by itself after its last day. The published site is switched in
  // src/config/christmasKreto.ts (a published build receives no variables); VITE_FEATURE_CHRISTMAS_KRETO=true turns it on for local work and tests only.
  | "FEATURE_CHRISTMAS_KRETO"
  // Off until the Founding Circle review team is ready: the admin review console (/admin/founding-circle). While off the route sends visitors home.
  | "FEATURE_FOUNDING_CIRCLE_ADMIN"
  // Off until the Founding Circle go/no-go (decision log, Bible p.30): the public programme page (/founding-circle), the candidate status
  // (/founding-circle/status) and the invitation page. While off every one of these routes sends visitors home and nothing is claimed.
  | "FEATURE_FOUNDING_CIRCLE"
  // Off until the application destination is live AND the rules are approved: the application form. The page's "Apply now" button also needs the
  // server to say applications are open; otherwise the only call to action is "Explore the programme".
  | "FEATURE_FOUNDING_CIRCLE_APPLY"
  // Off until the first awards and the CEO's go: the "Founding Circle #NNN" badge on the Passport name line. While off the Passport asks the server nothing about it.
  | "FEATURE_FOUNDING_CIRCLE_BADGE"
  // Off until the Google OAuth client is configured on the production backend (docs/product/GOOGLE_SIGNIN_CHECKLIST.md): the "Continue with Google"
  // buttons on /auth and in the claim flow. While off, nothing offers Google. Turn on with VITE_FEATURE_GOOGLE_SIGNIN=true.
  | "FEATURE_GOOGLE_SIGNIN"
  // Off, and stays off until an Apple client exists: nothing in the app offers Apple sign-in while this is off.
  | "FEATURE_APPLE_SIGNIN"
  // Off until docs/security/MANAGER_V2_PASTE.sql is applied on the production backend AND Ethan answers the open decisions (docs/ux/MANAGER_MODE_V2.md, D1/D3/D7):
  // Manager Mode v2 (representation with versioned terms, invitations, clients, commission ledger). While off, Talent Manager is exactly v1 and nothing asks the server
  // about v2. The ledger RECORDS commission; nothing here charges, holds or pays out money. Turn on with VITE_FEATURE_MANAGER_V2=true.
  | "FEATURE_MANAGER_V2"
  // Off until Noé and Jeff approve the onboarding review (docs/product/ONBOARDING_V2.md, slice 2): every value read from a link or suggested
  // is marked with where it came from, can be removed in one tap, and imported credits ask the person to confirm their own part.
  // While off the review step is exactly as before. Turn on with VITE_FEATURE_ONBOARDING_V2_REVIEW=true.
  | "FEATURE_ONBOARDING_V2_REVIEW"
  // Off until Noé and Jeff approve it (docs/product/ONBOARDING_V2.md, slice 3): "What brings you here?" becomes an optional, skippable step
  // that says what the answer is used for, and a skip is remembered when the draft is resumed. While off the picker is exactly as before.
  // Turn on with VITE_FEATURE_ONBOARDING_V2_INTENT=true.
  | "FEATURE_ONBOARDING_V2_INTENT"
  // Off until Noé and Jeff approve it (docs/product/ONBOARDING_V2.md, slice 4): after onboarding saves a Passport, the welcome card gives one
  // contextual first action (finish basics, the person's own goal, first credit, ask for a confirmation) instead of a generic congratulation, and
  // Settings gets an optional "What brings you here" card. While off, both are exactly as before. Turn on with VITE_FEATURE_ONBOARDING_V2_HANDOFF=true.
  | "FEATURE_ONBOARDING_V2_HANDOFF"
  // Off until docs/security/ONBOARDING_DRAFTS_PASTE.sql is applied on the production backend AND Noé confirms the retention (docs/product/ONBOARDING_V2.md,
  // slice 6): the onboarding draft is also kept on the server, so a closed tab or another device resumes where the person was. While off, or while the
  // table is missing, the browser draft is the only one and nothing asks the server. Turn on with VITE_FEATURE_ONBOARDING_V2_SERVER_DRAFT=true.
  | "FEATURE_ONBOARDING_V2_SERVER_DRAFT"
  // Off until Jeff and Noé approve it (docs/product/KRETO_EXECUTIVE_PRODUCER.md, slice C2): the Kreto page opens with one proposed next move,
  // chosen from the person's own state (a Co-Sign waiting for their answer, an enquiry, a session soon, a Passport gap, their goal), with a
  // destination to review it. Kreto never acts on it. While off, the Kreto page is exactly as before. Turn on with VITE_FEATURE_KRETO_PRODUCER=true.
  | "FEATURE_KRETO_PRODUCER"
  // Off until the audition review migration is pasted and the CEO approves it (docs/product/SOUNDSTAGES_AUDITIONS.md): the host of a Scout stage gets a
  // private review screen for the auditions (queue, player, rubric, decision, notes). While off, no review entry shows and the route says it is not available.
  // Turn on with VITE_FEATURE_STAGE_AUDITION_REVIEW=true.
  | "FEATURE_STAGE_AUDITION_REVIEW"
  // Off until the CEO and legal approve the consent wording and the PostHog EU project exists (docs/product/PRODUCT_ANALYTICS.md): five usage events, by
  // internal user ID, only after a yes in the cookie dialog. Also needs a project key; without a valid key the flag changes nothing. While off: no request,
  // no storage, and the cookie dialog is exactly as before. The published site is switched in src/lib/posthogConfig.ts.
  | "FEATURE_POSTHOG";

function readFlag(flag: FeatureFlag): boolean {
  return import.meta.env[`VITE_${flag}`] === "true";
}

export function isFeatureEnabled(flag: FeatureFlag): boolean {
  return readFlag(flag);
}

export function useFeatureFlag(flag: FeatureFlag): boolean {
  return readFlag(flag);
}
