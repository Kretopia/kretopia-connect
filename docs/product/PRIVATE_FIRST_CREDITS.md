# Private-first credits (dormant)

**Status: built, switched OFF, not wired to any backend.** Nothing here changes what a visitor or a member sees today.

Design source: the "private-first prototype" Design canvas (boards 1 to 4). Every screen, state and wording in the code comes from it.

## Idea

A member adds a work **privately**. Nothing is public and nobody is told until they choose. They can then strengthen it (evidence, Co-Sign, credit someone, details) and share **one version with one named person** for one reason, with an expiry and a way to revoke. The person who receives it can read it after an email code, then confirm, enquire or flag a problem.

## What exists in the repo

| Piece | File |
| --- | --- |
| Switch (published OFF + env override) | `src/config/privateFirstCredits.ts` |
| Rules on plain data: create, evidence, versions, share, revoke, confirm, withdraw, flag, derived state | `src/lib/privateFirstCredits.ts` |
| Owner screens (add, saved, visibility, share, shared, give credit) | `src/components/privateFirst/OwnerFlow.tsx` |
| Recipient screens (code gate, open, confirm, enquiry, flag, sent) | `src/components/privateFirst/RecipientView.tsx` |
| Preview pages | `src/pages/PrivateWorkPreview.tsx` (`/private-work`, signed-in), `src/pages/SharedWorkPreview.tsx` (`/shared-work`, public) |
| Tests | `src/lib/__tests__`, `src/config/__tests__`, `src/components/privateFirst/__tests__` |

The routes are **registered only while the switch is on** (`App.tsx`), and both pages also redirect home if it is off. Both screens say "Preview with sample data". Nothing is saved or sent.

## How to look at it locally

Create `.env.local` with `VITE_FEATURE_PRIVATE_FIRST_CREDITS=true`, run the app, open `/private-work` (signed in) and `/shared-work`. Do not set this variable in production.

## Not built yet (needs a decision, then backend)

Backend (Noé to own; migrations to be written and reviewed, never applied from here):
1. Tables for private works, versions, evidence, named shares, confirmations, disputes, history. **Private by default means RLS must stop anyone but the owner reading a work.** Today credits are readable by anyone, so this is a real change, not a flag.
2. Named share with email one-time code, expiry (24 h, 7 d, 30 d), revoke, pinned to a version. Revocation works at the next request; a downloaded copy cannot be recalled (the screens say so).
3. Confirmation tied to a Kretopia account (name comes from the account, the owner cannot edit it). Withdrawal keeps history.
4. Enquiry to the owner (rate-limited, email required).
5. Studio suggestions ("Suggested from Studio") that only propose, never add.

Reuse rather than duplicate: `/credit-verify` (Co-Sign by token) and `/dispute/:creditId` (`credit_claim_disputes`) already cover parts of 3 and of flagging. Align with them before adding tables.

## Open decisions (marked "Proposed" in the screens)

- Who may confirm: verified accounts only, or any account?
- What "Disputed" does, who reviews it, and how long it stays visible.
- What happens to credits already public if someone flags them.
- Email-code rules (attempts, lockout, resend limits).
- Legal wording of "Who owns it" (a statement, not proof) and of "gives no rights".
- Whether a buyer needs any identity step before enquiring.

## Before it goes live

- [ ] Backend above reviewed and applied by the owners of the database
- [ ] Preview pages replaced by real data (the rules in `lib/` stay as the shared logic or move server-side)
- [ ] Remove the "Preview with sample data" banner
- [ ] Legal review of confirmation, dispute and ownership wording
- [ ] Set `PRIVATE_FIRST_CREDITS_PUBLISHED.enabled` to `true` in a reviewed PR
- [ ] Add the routes to navigation where wanted; they are not linked from anywhere today
- [ ] Accessibility pass (keyboard, focus, 360 px) on real data
