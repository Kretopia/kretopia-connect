# Identity verification requests

Status: **built and tested on a throwaway database. Not applied, not deployed, switched off** (`VERIFICATION_REQUEST_PUBLISHED.enabled` in `src/config/verificationRequest.ts`).

## What it does

A member asks for an identity review from their own Passport (Insights tab). An admin decides in Admin > Verification. Asking grants nothing, and no document is sent.

| State on the Passport | When |
|---|---|
| Request verification | the member never asked here, or an earlier row exists that they did not ask for |
| Requested on (date) | their request is waiting for an admin |
| Not approved, with the reason | an admin declined it; the member can ask again |
| Approved | an admin approved the identity (`profiles.id_verified`) |

- One open request per member, also when two arrive at the same moment (lock and unique index).
- The request holds no copy of the profile: the admin opens the live Passport.
- `verification_requests.source = 'member'` marks these rows. Every other row leaves it empty and is never shown to the member as their own request.
- The admin screen writes the decision on the profile first, then closes the request. If the second step fails the request stays in the list.
- `verify-profile`, which let an AI model mark a profile as pending, flagged or rejected, is closed: it answers 410, calls no model and writes nothing.

## Order to switch it on

1. Apply `supabase/migrations/20270101090000_profile_verification_requests.sql` (test: `supabase/tests/profile_verification_requests.sql`).
2. Deploy the closed `verify-profile`.
3. Approve the wording below.
4. Set `VERIFICATION_REQUEST_PUBLISHED.enabled` to `true` in a pull request.

To try it locally: `VITE_FEATURE_VERIFICATION_REQUEST=true` in `.env.local`, against a database that has the migration.

## OPEN DECISIONS

- What an admin checks before approving an identity. Nothing in the product defines it today.
- Whether a member may ask again at once after a refusal (current behaviour) or must wait: `[RETRY_AFTER_REFUSAL]`.
- Whether the member is told by a notification or an email when an admin decides. Today they read it on their Passport.
- Wording to approve: "Identity verification"; "Ask an admin to review your identity. You do not need to send a document."; "Request verification"; "Requested on (date). An admin will review it."; "Your request was not approved. Reason: (reason)"; "Request again"; "An admin approved your identity."; "Your request was not sent. Try again."; "Your verification status could not be loaded."
- The three labels (verified identity, Co-Signed work, self-declared work) are a separate change.
