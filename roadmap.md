# Roadmap — product overhaul (Dec 2026 brief)

Done and checked (tests + browser, desktop and phone, Midnight and Daylight):

- [x] Scout intelligence: Passport-grounded match engine, used by the scan, the For You list, Today, the Radar and Kreto's start screen
- [x] Scout sources: boards chosen by the person's own field, deduplication, freshness (7/14/30 days), "last seen open" date
- [x] Scout visuals: white numbers, flat For You cards, flip fix, card image by job title
- [x] Shortlist toggle and every solid button readable in both themes
- [x] Today: full-width event card
- [x] Match: no gradient on the Creative Universe bar, plain lens and craft chips
- [x] Studio: collapsible left sidebar (drawer on phones), solid selected state, project from a name alone
- [x] Crash right after creating a project (celebration effect), white-on-white titles in Daylight

Open:

- [ ] Scout scan + weekly refresh on production: `scout-gigs` and `scout-weekly-refresh` are written but not deployed, and the weekly schedule is a draft (`docs/security/SCOUT_WEEKLY_REFRESH_PASTE.sql`). Waits on whoever can deploy to and run SQL on the production backend.
- [ ] Studio: simplify what is inside Build and Together (the Overview page itself is unchanged). Waits on a decision about which Overview blocks stay.
- [ ] The assistant-facing "list scouted gigs" tool still returns the stored order, not the Passport-matched one.
