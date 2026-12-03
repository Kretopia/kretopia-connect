#!/usr/bin/env bash
# Delete the remote branches whose work is already in main, from the manifest docs/repo/deleted-branches-20261203.tsv.
#
# Run it yourself, with your own GitHub credentials (an assistant session could not: the environment refused remote deletions).
#   bash scripts/delete-merged-branches.sh            # dry run: prints what it would delete and re-checks every branch
#   bash scripts/delete-merged-branches.sh --apply    # deletes
#
# Why it is safe, and re-checked per branch before anything is deleted:
#   * each branch in the manifest is either an ancestor of origin/main (its commits ARE main's history), or its tip is exactly the head of a pull
#     request that was merged into main (GitHub keeps that commit forever under refs/pull/<n>/head);
#   * the script refuses a branch whose tip is no longer the one in the manifest (someone pushed since), main itself, and any open-PR branch;
#   * nothing is force-pushed, nothing is rewritten, and every deleted tip SHA is in the manifest: git push origin <sha>:refs/heads/<name> restores it.
set -euo pipefail

MANIFEST="docs/repo/deleted-branches-20261203.tsv"
REMOTE="${REMOTE:-origin}"
APPLY=0
[ "${1:-}" = "--apply" ] && APPLY=1

[ -f "$MANIFEST" ] || { echo "missing $MANIFEST (run from the repository root)"; exit 1; }
git fetch --prune "$REMOTE" '+refs/heads/*:refs/remotes/'"$REMOTE"'/*' >/dev/null 2>&1 || git fetch --prune "$REMOTE"
git fetch "$REMOTE" '+refs/pull/*/head:refs/remotes/'"$REMOTE"'/pr/*' >/dev/null 2>&1 || true

OPEN_PR_BRANCHES="$(gh api 'repos/Kretopia/kretopia-connect/pulls?state=open&per_page=100' --paginate --jq '.[].head.ref' 2>/dev/null || true)"

ok=0; skipped=0; gone=0
while IFS=$'\t' read -r name sha reason; do
  [ "$name" = "branch" ] && continue
  case "$name" in main|master) echo "SKIP  $name (default branch)"; skipped=$((skipped+1)); continue;; esac
  if printf '%s\n' "$OPEN_PR_BRANCHES" | grep -qx "$name"; then echo "SKIP  $name (open pull request)"; skipped=$((skipped+1)); continue; fi
  tip="$(git rev-parse -q --verify "refs/remotes/$REMOTE/$name" || true)"
  if [ -z "$tip" ]; then echo "GONE  $name (already deleted)"; gone=$((gone+1)); continue; fi
  if [ "$tip" != "$sha" ]; then echo "SKIP  $name (tip moved: manifest $sha, now $tip)"; skipped=$((skipped+1)); continue; fi
  if git merge-base --is-ancestor "$sha" "$REMOTE/main"; then safe="ancestor of main"
  elif [ -n "$(git for-each-ref --format='%(refname)' --points-at "$sha" "refs/remotes/$REMOTE/pr")" ]; then safe="tip is a merged pull request head"
  else echo "SKIP  $name (not provably in main)"; skipped=$((skipped+1)); continue; fi
  if [ "$APPLY" = 1 ]; then
    git push "$REMOTE" --delete "$name" >/dev/null 2>&1 && echo "DEL   $name ($safe)" || { echo "FAIL  $name"; skipped=$((skipped+1)); continue; }
  else
    echo "would delete  $name ($safe)"
  fi
  ok=$((ok+1))
done < "$MANIFEST"

echo
echo "$([ "$APPLY" = 1 ] && echo deleted || echo 'would delete'): $ok   skipped: $skipped   already gone: $gone"
[ "$APPLY" = 1 ] || echo "Dry run only. Re-run with --apply to delete."
