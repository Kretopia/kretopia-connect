# Roadmap — total product overhaul (brief of 2026-12-21)

Traceability matrix for every card read: `docs/roadmap/trello-traceability-2026-12-21.md`.

Done and checked this pass (tests; company phone navigation and company badge also in a browser):

- [x] Second board read from the owner's export (49 cards, 40 open) and mapped to the first
- [x] Audit: 150 cards of the Features Improvement Sprint board read and compared with the repository (87 open, 63 on archived lists)
- [x] Sign-in: password-recovery form stays on screen, expired links say so, post-sign-in destination stays inside the app
- [x] Applicant review: board on every plan, Accepted and Closed views, confirmation before a rejection, no opaque match labels
- [x] Workspace switch: cached data of the previous mode dropped, page kept, acting company named in the top bar
- [x] Company phone navigation: Home / Jobs / Studio / Inbox / More
- [x] Call recap: load error vs no access, reset between recaps, honest "added" message
- [x] Studio approvals no longer behind a plan gate; invented company "response time" removed; dead upgrade dialog removed
- [x] Rules written and tested, not wired: company plans (Free / Pro / evaluation / downgrade), referral commission
- [x] Self-referral blocked on the client
- [x] Server code hardened, not deployed: project-call access after removal, transcript-recording binding, exact-name action items, invitation duplicates, preview-email auth

Open:

- [ ] Second board (Product Intelligence Sprint): read and mapped; its own product cards KT-08, KT-10, KT-11, KT-13 and KT-17 still need a code audit, and KT-07 a check on the published site
- [ ] Deploy today's edge-function changes through kretopia-app (waits on whoever can deploy to production)
- [ ] Production SQL: nine lots written and rehearsed on a throwaway database in `docs/security/overhaul-2026-12-21/` (S1 to S9; run `scripts/test-overhaul-sql.sh`). Waits on someone running them in the kretopia-app SQL Editor, one lot at a time, and pasting each preflight and verify result back. Not in the pack: SEC-13 (app must change first), private Circles (founder decision), SEC-09/SEC-11 (deployment only), and the server code that calls S6 to S9
- [ ] Founder decisions: company semantics D1 to D5, referral terms, Kreto cost ceiling, 7-day card trial on the individual checkout, ambassador tier rewards
- [ ] Next code slices that need no database: local "leave" must not end the call log (needs a server-side end first), host-only record button and invite link, job post guided in three steps with required fields, lapsed Stripe subscriber kept on a paid tier, Kreto project creation without approval, company overview counts, unsaved-changes warning on workspace switch
- [ ] Scout scan + weekly refresh on production (from the previous brief): still waits on deployment and the schedule script
- [ ] Studio Overview simplification (from the previous brief): waits on a decision
