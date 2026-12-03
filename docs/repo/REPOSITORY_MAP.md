# Repository map: what every folder and file is

Generated 2026-12-03 from `git ls-files` (4,426 tracked files). The per-file list is `docs/repo/file-classification.tsv` (path, category, target, flag). Nothing under `src/`, `supabase/` or `public/` was moved: those paths are imported by the build, by tests and by the Lovable editor.

## Layout
| Path | Role |
|---|---|
| `src/` | The web app (React + Vite + TypeScript): `components/`, `pages/`, `lib/`, `hooks/`, `contexts/`, `integrations/`, `assets/`, `i18n/`, tests in `__tests__/` next to the code |
| `supabase/functions/` | Edge functions; `_shared/` is the library they and the tests import |
| `supabase/migrations/` | Database migrations (never edit an applied one; the legacy production backend takes reviewed pastes) |
| `supabase/tests/` | SQL behaviour tests, to run on a throwaway Postgres only |
| `public/` | Static assets served as is |
| `docs/` | Documentation. `docs/reports/` holds the 281 historical audits and reports that used to sit at the repository root; `docs/repo/` holds this map and the cleanup records. (`docs/` is git-ignored: files are added with `git add -f`) |
| `security/` | Production SQL scripts already in history; new `*.sql` here is ignored. New scripts go in `docs/security/` or `supabase/migrations/` |
| `drizzle/` | Drizzle ORM migrations |
| `remotion/` | Marketing video project (separate toolchain) |
| `scripts/` | Developer scripts and git hooks (`install-git-hooks.sh`, `delete-merged-branches.sh`) |
| `plugins/` | Vite plugins (vendor chunk splitting) |
| `.github/` | CI and manual deployment workflows |
| `.lovable/` | Lovable agent memory and plans (read by the Lovable editor) |
| root files | `README.md`, `AGENTS.md`, build/tool configuration, lockfiles |

## What changed in this cleanup
- 281 `*.md` reports moved from the root to `docs/reports/` (git renames, history kept); 34 source/config files that mention them in comments now point at the new path. `README.md` and `AGENTS.md` stay at the root.
- `.tmp-tsconfig.app.json` removed (a stray temporary TypeScript config, referenced nowhere).
- `thirdweb` removed from the dependencies (unused, see the security audit).
- Not moved on purpose: `PRIVILEGE_VERIFICATION_QUERIES.sql` (root production SQL: belongs under `docs/security/`, but a comment-level reference and the paste workflow are yours to confirm), the three lockfiles, `security/`.

## Flags
61 files are flagged `sensitive` in the TSV: security runbooks, escrow reports, the secret inventory, investor decks, production SQL. They sit in a **public** repository: see `SECURITY_AUDIT_20261203.md`, finding 1.

## Categories
| Files | Category | What it is |
|---:|---|---|
| 1173 | App source: components | Frontend (React + Vite) |
| 807 | Backend: database migration | Never edit applied migrations; legacy backend takes reviewed pastes |
| 601 | App source: tests | Vitest suites next to the code they cover |
| 331 | Backend: edge function | Deployed to Supabase |
| 281 | Reports and audits (historical) | Point-in-time audit/report moved from the repository root; not read by code |
| 267 | App source: lib | Frontend (React + Vite) |
| 173 | Backend: shared edge-function library | Imported by edge functions and by tests |
| 145 | App source: pages | Frontend (React + Vite) |
| 121 | App source: assets | Bundled images and media |
| 104 | Docs: security | Product, platform, security and handoff documentation (git-ignored folder, force-added) |
| 92 | App source: hooks | Frontend (React + Vite) |
| 66 | Docs: roadmap | Product, platform, security and handoff documentation (git-ignored folder, force-added) |
| 42 | Static assets served as is |  |
| 31 | Video tooling (Remotion) | Separate project for marketing video renders |
| 23 | Lovable agent memory and plans | Read by the Lovable editor |
| 22 | Drizzle ORM migrations | Production SQL lives here only through reviewed migrations |
| 15 | Build and tool configuration | Read by Vite, TypeScript, ESLint, Tailwind, Capacitor, Drizzle or Lovable |
| 13 | Production SQL scripts (sensitive) | Public history already contains these; new files here are ignored by .gitignore |
| 12 | Docs: platform | Product, platform, security and handoff documentation (git-ignored folder, force-added) |
| 11 | Developer scripts and git hooks |  |
| 10 | Docs: product | Product, platform, security and handoff documentation (git-ignored folder, force-added) |
| 9 | Docs: security-compliance | Product, platform, security and handoff documentation (git-ignored folder, force-added) |
| 9 | Vite plugins |  |
| 7 | Docs: routing | Product, platform, security and handoff documentation (git-ignored folder, force-added) |
| 6 | App source: integrations | Frontend (React + Vite) |
| 5 | Dependencies and lockfiles | Three lockfiles coexist: decide one package manager |
| 4 | CI and deployment workflows | Manual dispatch + least-privilege permissions |
| 4 | Docs: kreto | Product, platform, security and handoff documentation (git-ignored folder, force-added) |
| 4 | App source: (src root) | Frontend (React + Vite) |
| 4 | App source: content | Frontend (React + Vite) |
| 4 | App source: i18n | Frontend (React + Vite) |
| 3 | Docs: (docs root) | Product, platform, security and handoff documentation (git-ignored folder, force-added) |
| 3 | Docs: handoff | Product, platform, security and handoff documentation (git-ignored folder, force-added) |
| 3 | Docs: observability | Product, platform, security and handoff documentation (git-ignored folder, force-added) |
| 3 | App source: config | Frontend (React + Vite) |
| 3 | App source: contexts | Frontend (React + Vite) |
| 2 | Project docs (core) | Entry documents read by people and agents |
| 2 | Docs: billing | Product, platform, security and handoff documentation (git-ignored folder, force-added) |
| 2 | Docs: release | Product, platform, security and handoff documentation (git-ignored folder, force-added) |
| 2 | App source: test | Frontend (React + Vite) |
| 1 | Claude Code configuration |  |
| 1 | Production SQL (sensitive) | Reviewed paste script; belongs under docs/security per AGENTS.md |
| 1 | Docs: analytics | Product, platform, security and handoff documentation (git-ignored folder, force-added) |
| 1 | App source: data | Frontend (React + Vite) |
| 1 | App source: utils | Frontend (React + Vite) |
| 1 | Backend: Supabase config |  |
| 1 | Backend: SQL behaviour test | Run on a throwaway Postgres only |
