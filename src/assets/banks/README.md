# Bank logos

One file per bank in `src/lib/banks/bankRegistry.ts`, named after its `id`: `ing.svg`, `abn-amro.svg`, `bca.svg`.

- Official marks only, from the bank's own brand or press kit, with its permission to show the mark. Nothing is loaded from another site.
- Prefer SVG. For PNG or WebP, export at twice the display size (at least 96 x 96 px; the logo tile is 48 px).
- Optional dark-mode variant: `ing-dark.svg`. Without one, the mark sits on a white tile in both themes.
- A bank with no file here shows a clean monogram instead. Never substitute another bank's file.
