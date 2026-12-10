# Route renames (2026-12): /desk, /thrivepay, /circle, /meetup

**Decision (CEO + CTO, 10 Dec 2026):** each path carries its own feature's name.

| Feature | Was | Is | Notes |
|---|---|---|---|
| Studio | `/desk`, `/desk/:projectId`, `/desk/new-room`, `/desk/:projectId/crew`, `/desk/join/:token`, `/desk/:id/thrive/generate` | `/studio/...` | `/studio/:projectId` resolves a **UUID** to the project and **anything else** to the public recap that already lived at `/studio/:token` |
| KrePay | `/thrivepay`, `/wallet`, `/purchases`, `/accounting`, `/thrivemoney` | `/krepay` (`/krepay?tab=earnings` for the last two) | |
| Stages | `/circle`, `/circle/speed...`, `/circle/stage/:id`, `/soundstages`, `/events/backstage`, `/agent`, `/thrive-ai` | `/stages`, `/stages/speed...`, `/stages/stage/:id`, `/stages/backstage` | `/circle/:id` and `/circle/:id/chat` were always **crew** links: they go to `/crew/:id` |
| Events | `/meetup`, `/meetup/manage`, `/meetups` | `/events`, `/events/manage` | `/event/:id` (singular, shared page, QR codes) is unchanged. `/events/:id` (linked by old code, never a route) redirects to `/event/:id` |

Unchanged: `/profile`, `/match`, `/scout`, `/kreto`, `/messages`, `/clients`, `/talent-manager`, `/recordings`, `/spotlight`, `/credits`, `/creative-circle`. `/passport` stays what it is (see `docs/ux/PROPOSALS.md`).

## How it works
- `src/lib/routes.ts` is the single source: `ROUTES`, `routePath`, `LEGACY_REDIRECTS`, `resolveLegacyPath`, `canonicalPath`, `linkForms`.
- `App.tsx` mounts `LegacyRedirect` on every retired root (`LEGACY_ROUTE_PATTERNS`, derived from the map). It keeps the rest of the path, the **query string** (Stripe `session_id`, `?ticket=`, `?join=`, `?invite=`) and the **hash**; the destination's own parameter wins on a clash.
- **Nothing stored is rewritten.** Old shared links, printed QR codes, emails and `notifications.link` / `action_url` rows keep working through the redirect, indefinitely. Code that *compares* a stored link uses `canonicalPath`; the one query that filters stored rows by link (`inviteBriefs`) matches both forms (`linkForms`).
- Reserved handles: the new names and every retired root are reserved in `src/lib/username.ts` **and** the mirrored list in `supabase/functions/username-auth/index.ts` (`/:username` is the catch-all route).
- Guards: `routes.guard.test.ts` fails if an old literal (also `%2F`-encoded, or after `=`) appears outside the map, tests and comments; `navLinks.test.ts` checks the navigation components; `routes.test.ts` has the redirect table, the snapshot and `canonicalPath`.

## Limitations (honest)
- **Client-side redirects only.** The site is a static SPA with no server redirect layer in this repo (no `_redirects`, `vercel.json`, `netlify.toml`), so the first response for an old URL is HTTP 200 and the redirect happens in the browser. Crawlers that do not run JavaScript will not see a 301. Mitigation: canonical tags on the new URLs (`/krepay`, `/stages`, `/events`), the sitemap points at `/stages`. If hosting can add 301 rules later, `LEGACY_REDIRECTS` is the list to translate.
- **Analytics split.** `analytics.pageView` and `trackPlatformPageview` log `location.pathname`, which is now the *new* path (the redirect runs first). Path-based reports split on the deploy date: `/desk*` becomes `/studio*`, `/thrivepay` `/krepay`, `/circle*` `/stages*`, `/meetup*` `/events*`. Join the two series in any report that spans the date.
- **Order of deployment matters.** Deploy the frontend **first**. Edge functions already updated in this change emit the *new* paths (Stripe return URLs, notifications, emails); if they were pasted into production before the frontend, those links would hit routes that do not exist yet. The reverse order is safe: old URLs always redirect.
- Capacitor: `capacitor.config.ts` only sets `server.url`; there is no `ios/`, `android/`, `apple-app-site-association` or `assetlinks.json` in the repo, so nothing to update here. Push payload URLs pass through `push-handlers.js` as same-origin paths, so old payloads keep working via the redirect.
- Canonical host: `Meetup.tsx` used `https://kretopia.com/...` (no `www`); it now uses `getShareUrl`, which uses `APP_URL` (`https://www.kretopia.com`).

## Edge functions changed (paste by you; legacy production backend)
Only path strings changed; no logic. **Tier 1, paste first (money return URLs):** `create-connect-account`, `wallet-topup`, `checkout-stage-ticket`, `create-milestone-payment`, `send-get-paid-link`. **Tier 2 (notification and email links):** `stripe-marketplace-webhook`, `capture-milestone-payment`, `_shared/resolveMilestonePayee.ts`, `wallet-transfer`, `wallet-add-bank`, `join-paid-circle`, `surface-agent-watch`, `send-notification-email`, `send-activity-digest`, `send-circle-invite`, `send-user-email`, `desk-daily-nudge`, `desk-agent`, `copilot-collaborator-tools`, `copilot-executor`, `accept-project-invitation`, `redeem-project-guest-link`, `ep-daily-briefing`, `transcribe-call`. **Tier 3 (stage / speed-session links):** `apply-to-stage`, `review-stage-application`, `promote-raised-hand`, `raise-hand-stage`, `invite-to-stage`, `end-curated-stage`, `end-stage-turn`, `record-stage-outcome`, `stage-reminders`, `rsvp-speed-session`, `notify-speed-pool-ping`, `notify-speed-session-update`, `speed-session-autocancel`, `speed-session-recap`, `speed-session-reminders`, `_shared/stageRegistrationEmail.ts`, `_shared/transactional-email-templates/*` (six files). **Reserved handles:** `username-auth`. Until a function is pasted, production keeps emitting the old URL, which still works (redirect).

## Read-only check for you (stored links)
```sql
-- how many stored notification links still carry an old path (they keep working; this only sizes it)
select split_part(coalesce(action_url, link), '/', 2) as root, count(*)
from notifications
where coalesce(action_url, link) ~ '^/(desk|thrivepay|circle|meetup)(/|\?|$)'
group by 1 order by 2 desc;
```
