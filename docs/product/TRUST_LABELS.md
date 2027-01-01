# Three trust labels

Status: built, **off** (`TRUST_LABELS_PUBLISHED.enabled = false` in `src/config/trustLabels.ts`). No database change.

## What each label says

| Label | About | Shown when |
|---|---|---|
| Identity verified | the person | an admin approved their identity (`id_verified`) |
| Co-Signed | one credit | at least one collaborator Co-Signed it |
| Self-declared | one credit | everything else: nothing behind it, a review under way, found in public records, an AI score |

A credit confirmed without a Co-Sign keeps the sentence that says where it comes from ("Verified on YouTube", "Verified by Kretopia").

## Where

Cards (Browse, Match, Today), the public Passport (status, name, figures, credits, legend), the owner's credit list, the EPK preview and its
PDF, the share card, the campaign trust panel, and the name shown for a review ("Client review").

## Corrected whatever the switch says

- The campaign trust panel called every creator "Verified". It now does so only for an approved identity.
- Its "Vouches" figure counted the endorsements of the whole site. It now counts the creator's own.
- Its figures covered six credits at most. They now cover the whole record, and show "—" when the credits could not be read.
- The public Passport reads the approved identity (`id_verified`), not the older `verification_status`.

## To switch it on

1. The wording below is approved.
2. A pull request sets `enabled` to `true`.
3. Look at one real Passport and one real PDF.

Wording to approve: "Identity verified"; "Co-Signed"; "Self-declared"; "Client review"; "By a platform or Kretopia"; the meanings in
`TRUST_LABEL_LEGEND`.

## OPEN DECISIONS

- `[RECORDED_CREDIT_LABEL]`: what to call a credit confirmed by a platform or by Kretopia, with no Co-Sign. Today's sentence is kept.
- `[CAREER_TIER_LABEL]`: "Industry Verified" and "Elite Verified" say "Verified" about a career, not an identity. Kept as they are. On a card
  with room for one label they still come before "Identity verified"; the EPK and the PDF show both.

## Not covered yet

- Creator sites list credits without any label, except one template.
- The owner's overview figures (`/credits`) still say "Verified": they are counted in the database.
- Share pages (`plugins/profile-share-pages.ts`, generation off) still say "Verified by the platform".
- Marketing pages and the e-mail footer ("Verified Credits").
