# Branch cleanup: 2026-12-03

Repository `Kretopia/kretopia-connect` had **403 remote branches**, 0 open pull requests, 442 pull requests in total.

## What was decided, and how
Every branch was classified from git and GitHub data (not from names or dates):

| Class | Rule | Count | Decision |
|---|---|---:|---|
| A | tip is an ancestor of `main` (its commits are `main`'s history) | 95 | **delete** |
| C | a pull request **into `main`** was merged and the branch tip is exactly that pull request's head | 276 | **delete** (GitHub keeps the commit forever under `refs/pull/<n>/head`; checked for all 276) |
| B | every commit is patch-equivalent to one in `main`, but no merged pull request proves it | 4 | keep, your call |
| D | a pull request was merged, but the branch has later commits | 5 (+2 stacked) | keep |
| F | never merged, no pull request (`lovable-sync*`, `fix/mcp-*`, `recovery/*`, old overhauls) | 19 | keep |
| - | `main`, the assistant's session branch `claude/pensive-tesla-o6ed14` | 2 | keep |

**371 branches are safe to delete** (manifest: `docs/repo/deleted-branches-20261203.tsv`, with each branch's tip SHA and the reason). **31 are kept** (`docs/repo/kept-branches-20261203.tsv`).

Why nothing can be lost: for class A the commits are in `main`; for class C each tip is the head of a merged pull request that GitHub retains; and every deleted tip SHA is in the manifest, so `git push origin <sha>:refs/heads/<name>` restores any branch.

## It was not run from the assistant session
The environment refused remote branch deletion (the GitHub API path returned 403 "not permitted through this proxy", and `git push --delete` was blocked). Nothing was deleted; no branch was touched.

Run it yourself:

```bash
bash scripts/delete-merged-branches.sh            # dry run: re-checks every branch, prints what it would delete (371, 0 skipped when last run)
bash scripts/delete-merged-branches.sh --apply    # deletes
```

The script re-verifies each branch immediately before deleting it: tip unchanged since the manifest, provably in `main` (ancestor, or a merged pull request head), not an open-PR branch, not `main`. Anything that fails a check is skipped, never deleted. Turning on *Settings > General > Automatically delete head branches* stops the pile from growing again.

## Kept branches
Counts by class: {'D_merged_PR_but_extra_commits': 5, 'B_patch_equivalent_in_main': 4, 'excluded:': 1, 'F_no_PR_unmerged': 19, 'merged': 2}.

| Branch | Why kept |
|---|---|
| `chore/lot4-production-lineage` | D_merged_PR_but_extra_commits |
| `claude/kreto-phase4-tools-20261115` | B_patch_equivalent_in_main |
| `claude/pensive-tesla-o6ed14` | excluded: session/default branch |
| `claude/quality-sprint-20261201` | B_patch_equivalent_in_main |
| `claude/quirky-burnell-563112` | F_no_PR_unmerged |
| `claude/today-cards-20261130` | B_patch_equivalent_in_main |
| `docs/leads-duplicates-report` | D_merged_PR_but_extra_commits |
| `feat/discovery-complementary` | merged PR but base != main or head differs |
| `feat/kretopia-overhaul` | D_merged_PR_but_extra_commits |
| `feat/one-call-surface` | F_no_PR_unmerged |
| `feature/landing-overhaul-firstsec` | F_no_PR_unmerged |
| `feature/public-header-footer-hero` | B_patch_equivalent_in_main |
| `fix/lead-scout-duplicates` | merged PR but base != main or head differs |
| `fix/match-honest-score` | D_merged_PR_but_extra_commits |
| `fix/mcp-clean` | F_no_PR_unmerged |
| `fix/mcp-only` | F_no_PR_unmerged |
| `fix/mcp-project-ref` | F_no_PR_unmerged |
| `fix/mcp-project-ref-2` | F_no_PR_unmerged |
| `fix/security-studio-passport` | D_merged_PR_but_extra_commits |
| `jefferson-updates` | F_no_PR_unmerged |
| `lovable-sync` | F_no_PR_unmerged |
| `lovable-sync-1792313440` | F_no_PR_unmerged |
| `lovable-sync-1793034626` | F_no_PR_unmerged |
| `lovable-sync-1793036812` | F_no_PR_unmerged |
| `lovable-sync-1793068790` | F_no_PR_unmerged |
| `lovable-sync-1793247630` | F_no_PR_unmerged |
| `lovable-sync-1793432548` | F_no_PR_unmerged |
| `lovable-sync-1795585153` | F_no_PR_unmerged |
| `recovery/claude-interrupted-20261109T223206Z` | F_no_PR_unmerged |
| `recovery/claude-interrupted-20261109T233650Z` | F_no_PR_unmerged |
| `review/scout-kreto-v4-20261104-093104-63057` | F_no_PR_unmerged |

`lovable-sync*` are Lovable's synchronisation branches: leave them to Lovable. The `fix/mcp-*`, `feature/landing-overhaul-firstsec` and `claude/quirky-burnell-563112` branches (about 9,600 commits ahead of `main` each) are old divergent lines; if you confirm they are abandoned, they can go in a second pass.
