// Synthetic accounts for `--demo` and for tests. Fictional names, `.invalid` addresses (which cannot exist), fixed dates: no real person is involved.
import type { DataSource } from "./build";

export const DEMO_NOW = new Date("2026-12-22T12:00:00Z");
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const ago = (days: number) => new Date(DEMO_NOW.getTime() - days * 86_400_000).toISOString();
const fullProfile = { role: "Producer", bio: "A bio that is comfortably longer than twenty characters.", avatar_url: "https://example.invalid/a.png", location: "Nowhere", professional_skills: ["a", "b", "c"], passion_skills: [] };
const thinProfile = { role: null, bio: null, avatar_url: null, location: null, professional_skills: [], passion_skills: [] };

export function demoSource(): DataSource {
  // 1 active, 2 low activity, 3 dormant (did a lot, long gone), 4 unknown (never signed in), 5 no profile, 6 suppressed, 7 unsubscribed by link, 8 formula-looking name
  const users = [
    { id: id(1), email: "active.one@demo.invalid", created_at: ago(200), last_sign_in_at: ago(3) },
    { id: id(2), email: "quiet.two@demo.invalid", created_at: ago(40), last_sign_in_at: ago(10) },
    { id: id(3), email: "gone.three@demo.invalid", created_at: ago(700), last_sign_in_at: ago(400) },
    { id: id(4), email: "never.four@demo.invalid", created_at: ago(20), last_sign_in_at: null },
    { id: id(5), email: "noprofile.five@demo.invalid", created_at: ago(15), last_sign_in_at: ago(2) },
    { id: id(6), email: "suppressed.six@demo.invalid", created_at: ago(300), last_sign_in_at: ago(5) },
    { id: id(7), email: "unsub.seven@demo.invalid", created_at: ago(300), last_sign_in_at: ago(5) },
    { id: id(8), email: "formula.eight@demo.invalid", created_at: ago(60), last_sign_in_at: ago(1) },
  ];
  const profiles = [
    { user_id: id(1), full_name: "Ada Active", ...fullProfile, account_type: "individual", onboarding_completed: true },
    { user_id: id(2), full_name: "Quinn Quiet", ...thinProfile, account_type: "individual", onboarding_completed: false },
    { user_id: id(3), full_name: "Gus Gone", ...fullProfile, account_type: "individual", onboarding_completed: true },
    { user_id: id(4), full_name: "New User", ...thinProfile, account_type: "individual", onboarding_completed: false },
    { user_id: id(6), full_name: "Sam Suppressed", ...fullProfile, account_type: "individual", onboarding_completed: true },
    { user_id: id(7), full_name: "Uma Unsub", ...fullProfile, account_type: "individual", onboarding_completed: true },
    { user_id: id(8), full_name: "=HYPERLINK(\"https://example.invalid\",\"x\")", ...thinProfile, account_type: "individual", onboarding_completed: false },
  ];
  return {
    authUsers: async () => users, profiles: async () => profiles,
    credits: async () => [{ id: "c1", user_id: id(1), source: "portfolio" }, { id: "c2", user_id: id(1), source: "import" }, { id: "c3", user_id: id(3), source: "portfolio" }],
    endorsements: async () => [{ credit_id: "c1", requested_by: id(1), status: "accepted" }, { credit_id: "c3", requested_by: id(3), status: "pending" }],
    projectOwners: async () => [{ created_by: id(1) }, { created_by: id(3) }],
    collaborators: async () => [{ user_id: id(1), accepted_at: ago(30) }, { user_id: id(2), accepted_at: null }],
    matches: async () => [{ user1_id: id(1), user2_id: id(3) }],
    suppressedEmails: async () => ["Suppressed.Six@demo.invalid"], usedUnsubscribeEmails: async () => ["unsub.seven@demo.invalid"],
    newsletterUnsubscribedEmails: async () => [], emailPreferencesOffUserIds: async () => [id(2)],
  };
}
