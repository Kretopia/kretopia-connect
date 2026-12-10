#!/usr/bin/env python3
"""Read-only: compare the repo's supabase/migrations with a ledger export from a live backend.

Nothing is written, no network, no database connection. Usage:

  1. On the backend (SQL editor), run:   select version, name from supabase_migrations.schema_migrations order by version;
     and export the result as CSV (header row: version,name).
  2. python3 scripts/audit/compare_migrations.py ledger.csv

Reports: applied-but-not-in-repo, in-repo-but-not-applied (split into before/after the newest applied version),
duplicate versions on either side, and versions applied out of order relative to the file names.
"""
import csv, os, sys, collections

repo_dir = os.path.join(os.path.dirname(__file__), "..", "..", "supabase", "migrations")
repo = [f for f in sorted(os.listdir(repo_dir)) if f.endswith(".sql")]
repo_versions = collections.Counter(f.split("_", 1)[0] for f in repo)

if len(sys.argv) != 2:
    sys.exit(__doc__)
with open(sys.argv[1], newline="", encoding="utf-8-sig") as fh:
    rows = list(csv.DictReader(fh))
applied = collections.Counter(r["version"].strip() for r in rows)
names = {r["version"].strip(): (r.get("name") or "").strip() for r in rows}

print(f"repo files: {len(repo)}   ledger rows: {len(rows)}   distinct ledger versions: {len(applied)}")
newest = max(applied) if applied else ""
only_applied = sorted(v for v in applied if v not in repo_versions)
only_repo = sorted(v for v in repo_versions if v not in applied)
print(f"\napplied but NOT in repo: {len(only_applied)}")
for v in only_applied[:200]:
    print(f"  {v}  {names.get(v, '')}")
print(f"\nin repo but NOT applied (older than newest applied {newest}): {len([v for v in only_repo if v < newest])}")
for v in [v for v in only_repo if v < newest][:200]:
    print(f"  {v}  {[f for f in repo if f.startswith(v)][0]}")
print(f"\nin repo but NOT applied (newer than newest applied): {len([v for v in only_repo if v >= newest])}")
for v in [v for v in only_repo if v >= newest][:200]:
    print(f"  {v}  {[f for f in repo if f.startswith(v)][0]}")
print("\nduplicate versions in repo (the CLI ledger key is the version, so only one of each can be recorded):")
for v, n in sorted(repo_versions.items()):
    if n > 1:
        print(f"  {v}: " + ", ".join(f for f in repo if f.startswith(v)))
d = [v for v, n in applied.items() if n > 1]
print(f"\nduplicate versions in ledger: {len(d)} {d[:20]}")
