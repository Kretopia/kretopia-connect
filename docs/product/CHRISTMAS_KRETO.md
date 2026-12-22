# Christmas Kreto (slice 6)

**Status: switched on in code (Noé, 22 December 2026); visitors see it once this is merged and published.** While on, the public home's hero shows Kreto with a Christmas hat and a present instead of the usual waving Kreto, in Midnight and Daylight. **He waves exactly as before.**

| | |
|---|---|
| Where | Public home, signed out, screens of 1024 px and wider. The hero has no Kreto on phones today, so nothing changes there |
| Not changed | The Kreto button in the app, every other pose, emails, share images |
| Last day | 1 January 2027 included, on the visitor's own clock. From 2 January the usual Kreto is back at the next page load, even if the switch stays on |
| Same as before | One wave on arrival, one on hover or touch, the turn toward the pointer, still under reduced motion. It is the same component (`KretoWave` in `KretopiaHero.tsx`) with another drawing; his helmet has the same size and place |

## The switch

A published build receives no build variables, so the switch is in code: `enabled` in `src/config/christmasKreto.ts`; a change needs a merge and a publish. Another last day: change `lastDay` in the same place. `VITE_FEATURE_CHRISTMAS_KRETO=true` works for local runs and tests only.

**Roll back:** `enabled: false`, merge, publish. Or do nothing and wait for 2 January.

## The drawing

Supplied by the founders as a transparent picture (1254 x 1254). It was cut into two layers so that the arm can move: `christmas-wave-body.webp` (150 KB) and `christmas-wave-arm.webp` (13 KB) in `src/assets/brand/kreto/`, against 97 KB for the usual pair. They are requested only while the variant shows.

- The arm layer is the forearm and hand, cut along the sleeve's edge at the elbow. Under it, the dark joint was carried on a few pixels, so that a swing uncovers joint and never a hole. At rest the two layers rebuild the supplied picture.
- Its measurements are the `CHRISTMAS` object in `KretopiaHero.tsx`. A new drawing needs new ones: canvas size, arm position, elbow, helmet width.

## After the period

Remove the `CHRISTMAS` object, `christmasKreto.ts`, the two pictures, the flag and the test, or keep them for next year with a new last day.
