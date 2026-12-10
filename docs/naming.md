# Naming: user-facing brand vs legacy identifiers

Status: 2026-12-10, workstream 2 (ThrivePay → KrePay, copy only).
Rule: **users see the new name; code, data and infrastructure keep the legacy identifier** until a dedicated, reviewed migration renames them. Renaming a DB table, enum value, RPC, edge function or storage bucket on the legacy backend needs a manual paste by Noé and is never done as a side effect of copy work.

## Mapping table

| User-facing (new) | Legacy identifier (kept) | Where it lives | Why it stays |
|---|---|---|---|
| KrePay | `ThrivePay` page component, `src/pages/ThrivePay.tsx` | `App.tsx`, `routePrefetch.ts`, tests | Pure file name. Rename with `git mv` later when no open branch touches it. |
| KrePay | `src/components/thrivepay/` | ~40 imports | Same; mechanical rename, no behaviour change. |
| KrePay | DOM events `thrivepay:scan-receipt`, `thrivepay:expense-added`, `thrivepay:create-document`, `thrivepay:add-expense`, `thrivepay:activity-changed` | dispatchers and listeners in `src/` | Internal event bus, never shown. Renaming needs all listeners in one commit. |
| KrePay | `payment_method = 'thrivepay'` (stored value), radio id `pay-thrivepay` | invoice rows, `InvoicePaymentForm` | **Stored data.** Existing rows carry this value; changing it would break filters. Display label already says KrePay. |
| Studio | `ThriveDesk` component, `thrivedesk:*` events, `thrivedesk_*` analytics names, localStorage keys | `src/pages/ThriveDesk.tsx`, analytics | Storage keys and analytics names would orphan existing user state and dashboards. |
| Studio | Route `/desk` | Redirect only, see `docs/routing/07_ROUTE_RENAMES_2026-12.md` | Kept as a permanent redirect to `/studio`. |
| Stages | Route `/circle*`, `/soundstages` | Redirect only | Same. `/circle` is never reused except as a redirect to `/stages`. |
| Events | Route `/meetup*` | Redirect only | Same. |
| KrePay | Route `/thrivepay`, `/wallet`, `/purchases` | Redirect only | Same. |
| ThriveFund | Product is still named ThriveFund everywhere | `src/pages/Fund*.tsx`, `components/thrivefund/` | Not part of this rename; no decision to rename it yet. See "Open brand questions". |
| Thrive Collective | Parent company | `index.html` JSON-LD, legal pages | Legal entity name. Never rename. |
| ThriveXchange | does not exist in this repository | n/a | Nothing to change; do not invent. |
| Database | Tables, enums, RPCs, edge function names, storage buckets that contain `thrive*` | `supabase/migrations/`, `supabase/functions/` directory names | Additive-only rule: never rename or drop existing objects on the legacy backend. |

## Copy changed in this workstream

| File | Before | After |
|---|---|---|
| `supabase/functions/stripe-marketplace-webhook/index.ts` | "Invoice payment received via ThrivePay"; "<title> — paid via ThrivePay" (in-app notifications) | "… via KrePay" |
| `supabase/functions/_shared/invoiceEmail.ts` | "Card, Apple Pay, Google Pay · Powered by ThrivePay" (email to payers) | "… · Powered by KrePay" |
| `supabase/functions/send-user-email/index.ts` | "Step 5: Get Paid with ThrivePay" | "… with KrePay" |
| `supabase/functions/join-paid-circle/index.ts` | "…connect their ThrivePay account first." | "…KrePay account…" |
| `supabase/functions/batch-milestone-payout/index.ts` | invoice note "Batch payout via ThrivePay." | "…via KrePay." |
| `src/components/landing/CreatorDashboardSection.tsx` | "ThriveDesk · The Work Layer" | "Studio · The Work Layer" |
| `src/components/home/NewMemberStarterCard.tsx`, `src/lib/afterClaimNudges.ts` | links `/thrivefund`, `/thrivefund/new` (**no such route**, 404) | `/fund`, `/fund/new` |
| comments in `FeaturePageHeader.tsx`, `send-get-paid-link`, `_shared/copilotContext.ts` | ThrivePay / Circle | KrePay / Stages |

These are edge-function text changes: they take effect only when Noé pastes/deploys the functions. Nothing was deployed from here.

## Other brand inconsistencies found (report; not changed)

1. **ThriveFund** is still the visible name in 14 component files, page titles, share text and landing sections. Decide whether it becomes "KreFund" (or stays); then do one pass.
2. `ShareableCreatorCard.tsx:207` prints "KRETOPIA" in capitals with a purple/pink radial gradient (`#a855f7`/`#ec4899`) — not the official wordmark file or gradient. Should use the official K mark/wordmark asset. Left because the card is an exported image and needs visual review at 390px and 1440px.
3. Old palette hexes remain in `EmbeddableCreditsWidget.tsx` and `InvoiceBrandingForm.tsx` (user-selectable invoice colours / embed widget, so partly intentional). Needs a design review, not a blind replace.
4. `index.html` JSON-LD uses "Kretopia by Thrive Collective" — correct (parent company), keep.
5. In-app claim "no platform fee on first $1k raised" (`afterClaimNudges.ts:128`) is a money promise. Stripe LIVE has never been enabled, so this cannot be verified as kept. Listed in `docs/ux/PROPOSALS.md` for Noé/Ethan; not edited (money copy rule).

## Legacy references still in routes (source of truth)

`src/lib/routes.ts` on branch `claude/ws1-routes` holds `LEGACY_REDIRECTS`. This branch is cut from `origin/main`, so `/thrivepay` literals still appear in `src/` here; they disappear when WS1 is merged. Merge order: WS1 first, then WS2 (they touch different lines of the same edge functions; expect at most trivial conflicts).
