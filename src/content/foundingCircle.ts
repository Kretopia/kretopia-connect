// Founding Circle: every public word lives in THIS file, so legal, product and the founders edit one place.
// Source: Founding Circle Bible v1.1 (05 Dec 2026), a WORKING DRAFT. Every number below is a PROPOSAL from rules version v1.1-proposed and
// mirrors the rules row in supabase/migrations/20261209100000_founding_circle_core.sql (a test fails if they drift). Nothing here is published
// until the flags in src/lib/featureFlags.ts are turned on after the go/no-go.
//
// The copy-lint test (src/content/foundingCircle.lint.test.ts) fails the build on the Bible's AVOID list, scarcity language, partner names and
// perk promises. Keep it honest: "Every public line must be something the founders can deliver to member #500."

export const RULES_VERSION = "v1.1-proposed";
export const RULES_STATUS = "PROPOSED" as const;

/** Proposed numbers. The first block mirrors fc_rules_versions.config; the second block is cadence copy with no rule behind it. */
export const NUMBERS = {
  lifetimeNumbers: 500,
  acceptWindowHours: 72,
  challengeDays: 30,
  reviewWorkingDays: 10,
  reminderDays: [7, 14, 21, 27],
  coreMissions: 4,
  impactMissionsRequired: 2,
} as const;
export const CADENCE_NOTICE_WEEKS = 2;

export const CTA = { explore: "Explore the programme", apply: "Apply now" } as const;

/** Shown with any photo that is not of members. The pilot page uses no photography, so nothing renders it yet. */
export const ILLUSTRATIVE_LABEL = "Illustrative imagery";

export const HERO = {
  eyebrow: "Founding Circle",
  title: "Make your mark.",
  accent: "Shape what comes next.",
  subtitle: "A free, optional programme for creatives who want to help build a better future for creative work. Meet peers, contribute your experience, talk with the founding team and help shape the platform from its beginning.",
  tagline: `${NUMBERS.challengeDays} days to earn your number.`,
} as const;

/** Every asset carries the same four facts. */
export const FOUR_FACTS = [
  { title: "Free", body: "No fee, ever." },
  { title: "Optional", body: "Your normal Kretopia account works exactly the same without it." },
  { title: "Earned by contribution", body: "Real work and real community, never a purchase." },
  { title: "Reviewed", body: "A named person checks the evidence before any number is issued." },
] as const;

/** Mandatory lines: the page must always show these exact sentences. */
export const MANDATORY_LINES = [
  "Free, optional programme.",
  "Joining Kretopia does not require joining the Circle.",
  `${NUMBERS.lifetimeNumbers} lifetime membership numbers.`,
] as const;

export const JOURNEY = {
  title: "Apply. Contribute. Review. Belong.",
  steps: [
    { n: "01", title: "Apply", body: "Short form. Normal signup is always available." },
    { n: "02", title: "Invitation", body: "Accepted candidates get a reserved place." },
    { n: "03", title: "Accept", body: `Within ${NUMBERS.acceptWindowHours} hours. The ${NUMBERS.challengeDays}-day clock starts now.` },
    { n: "04", title: "Challenge", body: `${NUMBERS.coreMissions} core missions and ${NUMBERS.impactMissionsRequired} impact missions.` },
    { n: "05", title: "Review", body: "Your place is held while a completed submission is reviewed." },
    { n: "06", title: "Member", body: "Number issued. Welcome to the Circle." },
  ],
  clocks: [
    { figure: `${NUMBERS.acceptWindowHours} hours`, label: "to accept the invitation" },
    { figure: `${NUMBERS.challengeDays} days`, label: "to complete the missions" },
    { figure: `Up to ${NUMBERS.reviewWorkingDays} working days`, label: "for review (proposed). Your place stays reserved" },
  ],
  keepAccount: "Candidates who expire or are declined keep their normal Kretopia account and all legitimate work.",
  noRecruiting: "No candidate is ever required to recruit referrals, use Studio or secure paid work.",
} as const;

export const MISSIONS = {
  title: "Six meaningful missions",
  core: [
    { title: "Identity", body: "Claim your @username and publish a hiring-ready Passport: photo, role, location, skills or services, availability and 3 work records. Personal, student or collaborative work counts if labelled truthfully." },
    { title: "Credibility", body: "Earn 1 new Co-Sign from an authenticated external confirmer who genuinely worked with you or hired you." },
    { title: "Connection", body: "Choose one: 3 relevant mutual professional connections, or 1 substantive peer portfolio critique, or 1 genuine Co-Sign given to someone else." },
    { title: "Commitment", body: "One meaningful professional action in each of the four 7-day blocks. Days 29 to 30 are a grace window. Exceptions are documented for illness, travel or accessibility." },
  ],
  impactIntro: "Then choose two impact missions. Each is optional on its own; two distinct approved outcomes are needed.",
  impact: [
    { title: "Collaborator", body: "Create or join a real Studio project with scope, tasks and one documented milestone." },
    { title: "Pioneer", body: "Complete a structured usability session and submit one reproducible, actionable insight." },
    { title: "Community Builder", body: "Host or support an approved community activation, with participation evidence." },
    { title: "Opportunity Maker", body: "Introduce an independent business with a real, scoped, funded creative brief." },
    { title: "Professional", body: "Complete a genuine paid engagement facilitated by Kretopia, and document completion and payment. Open, not expected." },
  ],
  integrity: "We count meaningful actions: a confirmed credit, a useful application, a project milestone, a substantive connection. Never sign-ins or clicks.",
} as const;

/** Three honest tiers. Only the first is guaranteed; the others are announced as they are confirmed. */
export const BENEFITS = {
  title: "What membership means",
  intro: "Three honest tiers. Only the first is confirmed at award; the others are announced as they are confirmed.",
  tiers: [
    { label: "Confirmed at award", heading: "Recognition", body: "A lifetime member number and Passport distinction, subject to the integrity rules. Access to the member channel that is actually live. An opt-in member directory." },
    { label: "Planned programme", heading: "Community", body: `A monthly Circle Table with the founding team and a monthly member salon, with dates published at least ${CADENCE_NOTICE_WEEKS === 2 ? "two" : CADENCE_NOTICE_WEEKS} weeks ahead. Opt-in introductions where mutually relevant.` },
    { label: "When available", heading: "Experiences", body: "Product previews, editorial features, partner offers and event invitations, each announced with its own terms and capacity." },
  ],
  notIncluded: "Not included: a free paid plan, guaranteed work, investor introductions or unlimited founder time.",
  fairness: "Circle membership never creates a special hiring ranking, and never excludes anyone from core opportunities.",
  distinction: "The distinction marks founding contribution. It does not establish professional competence or guarantee work.",
  commit: "Permanent recognition unless fraud or serious misconduct is established, and a clear review and appeal process before any suspension.",
} as const;

/** DRAFT. Not approved by legal; the page says so. Retention and the controller details must be completed before applications open. */
export const PRIVACY_NOTICE = {
  version: "privacy-draft-1",
  title: "Privacy notice",
  draftLabel: "DRAFT: not yet approved. It will be replaced before applications open.",
  points: [
    { heading: "What we keep", body: "Your answers on the short form, your account and Passport records that the missions need, and the evidence and decisions recorded during review." },
    { heading: "Why", body: "To run the Founding Circle: to review applications, hold your place, check evidence fairly and issue member numbers." },
    { heading: "Who sees it", body: "The small review team. Your Passport is shown as you already set it. Nothing is published about you without your permission." },
    { heading: "How long", body: "To be confirmed before applications open." },
    { heading: "Your choices", body: "You can withdraw at any time. A declined or expired application never affects your normal Kretopia account." },
  ],
} as const;

export const FORM = {
  title: "Apply to the Founding Circle",
  intro: "A short form. It takes a couple of minutes, and your normal Kretopia account is not affected either way.",
  discipline: { label: "What do you do?", hint: "For example: photographer, DJ, designer.", max: 80 },
  basedIn: { label: "Where are you based?", hint: "City or area.", max: 80 },
  availability: {
    label: "How much time can you give the 30-day challenge?",
    options: [
      { value: "full_time", label: "Full time" },
      { value: "part_time", label: "Part time" },
      { value: "evenings_weekends", label: "Evenings and weekends" },
    ],
  },
  workLink: { label: "A link to your work (optional)", hint: "Must start with https://", max: 250 },
  why: { label: "Why would you like to join? (optional)", max: 500 },
  consent: "I have read the privacy notice and agree that the Founding Circle team uses my answers to review my application.",
  submit: "Send my application",
  closed: "Applications are not open yet. The programme page explains how it will work.",
  signIn: "Sign in or create a free account to apply. Joining Kretopia does not require joining the Circle.",
  sent: "Your application is with the team.",
} as const;

export const INVITATION = {
  title: "Your reserved place",
  clockLabel: "Time left to accept",
  accept: "Accept my place",
  acceptHelp: `Accepting starts your ${NUMBERS.challengeDays}-day clock. You can still decline by simply not accepting, and your Kretopia account stays as it is.`,
  expired: "The acceptance window has closed, so this place has been released. Your Kretopia account and all your work are unchanged.",
  notInvited: "There is no open invitation on your account right now.",
} as const;

/**
 * The personal invitation, drafted for ONE person by a reviewer who sends it themselves. Kretopia sends nothing and never mass-sends it.
 * Placeholders in braces are filled by renderInvitationDraft; the reviewer is expected to make it sound like them.
 */
export const INVITATION_DRAFT = {
  button: "Draft the message",
  title: "Draft the invitation message",
  help: "Kretopia sends nothing. This is a message for you to send yourself, from your own address, to this one person. Change it until it sounds like you.",
  subjectLabel: "Subject",
  bodyLabel: "Message",
  copySubject: "Copy subject",
  copyBody: "Copy message",
  copied: "Copied",
  copyFailed: "Copying was blocked. Select the text and copy it by hand.",
  close: "Close",
  subject: "Your reserved place in the Kretopia Founding Circle",
  greeting: "Hi {name},",
  paragraphs: [
    "Thank you for applying to the Founding Circle. I would like to offer you a reserved place.",
    "It is free and optional, and your normal Kretopia account works exactly the same without it. Membership is earned by contribution, and a named person reviews the evidence.",
    "To take the place, open the link below and accept within {hours} hours{when}. Accepting starts a {days}-day challenge of missions on your Passport. If you would rather not, you do not need to do anything: your account and your work stay exactly as they are.",
    "{link}",
  ],
  sign: "Warmly,\n[Your name]",
  noName: "there",
} as const;

export type StateKey = "applied" | "waitlisted" | "invited" | "accepted" | "in_challenge" | "in_review" | "awarded" | "declined" | "expired" | "withdrawn" | "revoked";

/** What the candidate reads for each state. Plain sentences; nothing here promises an outcome. */
export const STATUS_COPY: Record<StateKey, { heading: string; body: string }> = {
  applied: { heading: "Application received", body: "Your application is with the team. Nothing is needed from you right now." },
  waitlisted: { heading: "On the waiting list", body: "There is no place to offer yet. Nothing is needed from you, and Kretopia works as normal." },
  invited: { heading: "You have a reserved place", body: `Accept within ${NUMBERS.acceptWindowHours} hours to start your ${NUMBERS.challengeDays}-day challenge.` },
  accepted: { heading: "Your challenge has started", body: "Work through the missions below. Each one shows what the review team has decided." },
  in_challenge: { heading: "Your challenge is running", body: "Work through the missions below. Each one shows what the review team has decided." },
  in_review: { heading: "Your submission is in review", body: `Your place is held while the review is completed, up to ${NUMBERS.reviewWorkingDays} working days (proposed).` },
  awarded: { heading: "Welcome to the Circle", body: "Your membership has been confirmed." },
  declined: { heading: "Not this time", body: "Your application was not taken forward. Your Kretopia account and all your work are unchanged." },
  expired: { heading: "This place has been released", body: "The time to accept or finish has passed. Your Kretopia account and all your work are unchanged." },
  withdrawn: { heading: "You withdrew", body: "Your Kretopia account and all your work are unchanged." },
  revoked: { heading: "Membership ended", body: "Your Kretopia account and all your work are unchanged. The review team can tell you more." },
};

export const MISSION_LABEL: Record<string, string> = {
  identity: "Identity", credibility: "Credibility", connection: "Connection", commitment: "Commitment",
  collaborator: "Collaborator", pioneer: "Pioneer", community_builder: "Community Builder", opportunity_maker: "Opportunity Maker", professional: "Professional",
};

/** The Passport badge. It sits beside the name, never on or inside a work record or a Co-Sign, and never uses a check mark. */
export const BADGE = {
  name: "Founding Circle",
  label: (n: number) => `Founding Circle #${String(n).padStart(3, "0")}`,
  explainerTitle: "Founding Circle member",
  explainer: `Awarded after a ${NUMBERS.challengeDays}-day contribution challenge and a fair evidence review. It marks founding contribution. It does not establish professional competence or guarantee work.`,
  separate: "It is separate from the work records and Co-Signs on this Passport, which keep their own evidence status.",
  explainerCta: "What this means",
  ownerOnlyNote: "Only you can see this badge right now.",
  showLabel: "Show my Founding Circle badge on my public Passport",
  showHelp: "Your choice. Hide it at any time and it leaves your public Passport straight away.",
  notActive: "Your Founding Circle membership is not active, so no badge is shown.",
  saveFailed: "That was not saved. Your choice is unchanged.",
} as const;
