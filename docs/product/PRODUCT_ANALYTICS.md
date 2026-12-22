# Product analytics (PostHog EU): slice 5

**Status: built, switched off, nothing ever sent.** It needs approved consent wording, a PostHog EU project and one small pull request. While off there is no request, no storage, and the cookie dialog is exactly as before.

## What leaves, and only this

One HTTPS request per event to `https://eu.i.posthog.com` (fixed in code), containing: the public project key, the event name, the **internal user ID**, the time, an instruction not to look up a location, and for `return_visit` the week the account was created. Never a name, email, page address, referrer, text or amount. No PostHog SDK is installed, so there is no autocapture, session replay or PostHog cookie.

As with any web request, PostHog's servers see the IP address and browser of the connection while receiving it. PostHog says new EU projects discard the IP by default; **check that setting** (step 2 below).

| Event | Means | Sent when |
|---|---|---|
| `signup` | an account was created | the email sign-up form succeeds, or the first open of the app on the UTC day the account was created |
| `passport_started` | onboarding opened for the first time | the profile has no `onboarding_started_at` yet |
| `first_project` | first project this person created | one of the 7 screens that create a project succeeds and the backend counts no other |
| `first_cosign` | first Co-Sign this person **asked for** | one of the 3 request paths succeeds and the backend counts none on another credit |
| `return_visit` | a signed-in person opened Kretopia on a UTC day after the day they signed up | once a day per device. Property `signup_week`, for example `2026-W52` |

The allowlist is `EVENT_ALLOWLIST` in `src/lib/productAnalytics.ts`. TypeScript refuses anything else, and so does a check at run time. To add a property, give it a closed pattern there; a test refuses open ones.

## Consent

- Events go out only after a yes in the cookie dialog on that device, checked again before every request.
- **A yes given before PostHog was named does not count.** The current text says "Kretopia's own usage measurement". When this is switched on, people who said yes are asked once more, with PostHog named. People who said no are not asked again.
- Until they answer again, their first-party analytics pause too.
- Withdrawing the yes stops the next event and removes the local marks.

## Read the numbers

Set the project's time zone to **UTC** and the first day of the week to **Monday** before building anything.

**WAU (weekly active users):** new *Trends* insight; series 1 `return_visit`, series 2 `signup`, each counted by *Unique users*, interval *week*. To count a person once across both, first create an *Action* that matches either event ("Active") and use it as the only series.

**Retention by signup week:** new *Retention* insight; start event `signup` with *first time*, return event `return_visit`, by *week*, unique users. Read across: of the people who signed up in week N, how many came back in week N+1, N+2.

**People who signed up before launch:** they never sent `signup`, so they are not in that table. Use *Trends* on `return_visit`, unique users, breakdown by `signup_week`: it shows how many of each signup week are active now. Divide by the number of accounts created that week (from the backend) for a rate.

## What the numbers cannot say

- **PostHog starts empty. Visits from before it is switched on cannot be reconstructed in PostHog,** and must not be back-filled.
- Only people who said yes, on devices where they said it. Read trends and ratios, not totals. The backend stays the truth for the number of accounts, projects and Co-Signs.
- Ad blockers stop some requests. A person using two devices can send a "first" event twice: use *first time* or *unique users*, never the raw count.
- `signup` misses an account made without the email form (a claimed profile, Google) and not opened the same UTC day. `first_project` misses a project Kreto creates on the server, and that person's next one is not a first.
- An email sign-up counts even when the address is never confirmed.

## A history may already exist in our own database

The brief assumes no past visits are stored. The code says otherwise: since migration `20260504222202`, the app writes one row per signed-in person per day in `public.user_session_pings`, and the public stats endpoint already reads it. **Not checked on production.** These queries only read and return counts, never a person:

```sql
-- 1. Is it filled, and since when?
select min(ping_date) as first_day, max(ping_date) as last_day, count(*) as person_days, count(distinct user_id) as people from public.user_session_pings;

-- 2. WAU, Monday weeks, UTC
select date_trunc('week', ping_date)::date as week, count(distinct user_id) as active_people
from public.user_session_pings group by 1 order by 1;

-- 3. Retention by signup week
with cohort as (select id, date_trunc('week', created_at at time zone 'utc')::date as signup_week from auth.users),
     seen as (select distinct user_id, date_trunc('week', ping_date)::date as week from public.user_session_pings)
select c.signup_week, (s.week - c.signup_week) / 7 as weeks_after, count(*) as people
from cohort c join seen s on s.user_id = c.id where s.week >= c.signup_week group by 1, 2 order by 1, 2;
```

Two things to decide about it: these rows are written **without** the cookie choice (is that covered as operating the service? legal), and they would be a better "last seen" than the last sign-in for the *dormant* segment, because someone who stays signed in and visits daily keeps an old sign-in date.

## Switch it on, in order

1. CEO and legal approve the dialog wording (marked DRAFT in `CookieConsentDialog.tsx`), the PostHog data processing agreement, the retention window, and a line in the Privacy Policy, which names no provider today.
2. In PostHog **EU**: create the project, check that *Discard client IP data* is on, set UTC and Monday, set the events retention window.
3. By pull request, in `src/lib/posthogConfig.ts`: `POSTHOG_PUBLISHED = { enabled: true, key: "phc_…" }` with the project key (public by design; a personal `phx_` key is refused). Merge, publish. **Variables set in Lovable do not work:** a published build receives none. `VITE_FEATURE_POSTHOG` and `VITE_POSTHOG_KEY` are for local runs and tests.
4. On the live site, accept in the dialog with a test account and check that one event arrives with no IP, no location and no property beyond those listed.

Preview hosts, `*.lovable.app` and localhost never send. **Roll back:** `enabled: false` in the same file, merge, publish.

## Deleting a person

Events are tied to a PostHog person so that they can be found and erased. Deleting a Kretopia account does **not** erase them automatically: in PostHog, find the person by internal user ID, then delete the person **and their events**. Automating this is an open decision.

## OPEN DECISIONS

1. Approved consent wording and Privacy Policy text (CEO, legal).
2. Retention window for events in PostHog.
3. Is a first Co-Sign the first one *asked for* (built) or the first one *received*?
4. Is a return visit "once per UTC day after signup" (built) the definition wanted?
5. Automatic erasure in PostHog when an account is deleted. Needs a server function and a personal API key kept as a secret.
6. The two questions on `user_session_pings` above.
