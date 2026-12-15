# Onboarding URL import — failure trace (15 Dec 2026)

Status: **diagnosis only, no code changed.** Method: read the client and edge-function code, then fetched four real
public URLs from the build sandbox with the same `User-Agent` the function sends and fed the result through the same
text-stripping code. Not done: no call to the production backend, no real user session, no Firecrawl call (key not
available here). Sandbox egress differs from Supabase's, so a 403 here is evidence of bot-blocking, not proof of what
production receives.

## 1. Path: client action → function → fetch → parser → draft

| Hop | Code | What happens |
|---|---|---|
| Client action | `src/pages/Onboarding.tsx` `handleDiscoverProfile` (l. 301) | Name + @handle first, then in parallel `ai-autofill-profile` (name only) and, if a URL was typed, `import-profile-url`. `Promise.race` against one 25 s timer for both. |
| Edge function | `supabase/functions/import-profile-url/index.ts` | `requireAiCaller`, `parsePublicPageUrl`, then **`isAllowedFetchUrl`** (40-host allowlist). |
| Fetch layer | `safeFetch` (`_shared/ssrf.ts`) | One attempt, UA `Mozilla/5.0 (compatible; Kretopia/1.0)`, no retry, no Firecrawl, no `Accept` headers. |
| Parser | same file | Removes `<script>`/`<style>`/tags, keeps the **first 8 000 characters** of text. |
| Extraction | Gemini Flash, free-text prompt | Asks for name/role/bio/location/skills/5 credits as JSON. No instruction to omit what is not in the page. No per-field source or confidence. |
| Draft records | `Onboarding.tsx` l. 359–385 | Fills empty fields, appends credits as `source: "url_import"` (not pre-selected, which is good). |

The profile-edit "Import from website" dialog uses a **different** function, `analyze-profile-url` (Firecrawl first,
classified failure codes, strict extractive prompt). Onboarding does not use it. Two pipelines, one weak.

## 2. Reproduction (sandbox, same UA, same stripping code)

| Input | What the fetch layer returns | What the model is given | Result for the person |
|---|---|---|---|
| Personal site (`janedoe.com`, `*.studio`, `*.myportfolio.com`, `*.cargo.site`) | never fetched | nothing | **400 "A public http(s) page URL is required"** — the host is not on the allowlist. Verified with the real `isAllowedFetchUrl`: every personal/portfolio host returns `false`. |
| Bare `janedoe.com` (no `https://`) | rejected by `parsePublicPageUrl` | nothing | same 400. The input is not normalised on the client. |
| LinkedIn `/in/…` | 200, 585 KB: a **login wall** | first 8 000 chars of nav + "Sign in to view full profile" | The page's real name/headline are in `og:title`, `og:description` and JSON-LD, but the parser deletes `<script>` and ignores `<meta>`. The model reads navigation text and may invent a profile. |
| Behance `/adobe` | **403**, 453 B | empty string | "Could not fetch that URL" (400), generic. |
| Instagram `/nasa/` | redirect to `/accounts/login` | 17 chars: "Login • Instagram" | The model is called on a login page. |
| Wikipedia (stand-in for a content-rich page) | 200, 1.3 MB | first 8 000 chars = **menu and navigation only** | The article body, `og:*` and JSON-LD are never reached. |

## 3. Why the person sees "We couldn't find your work online yet"

1. A 400 or `{error}` from `import-profile-url` is swallowed: `importData && !importData.error` is just skipped
   (`Onboarding.tsx` l. 358). Nothing distinguishes "site blocked", "not allowed", "timed out" and "nothing found".
2. The single 25 s race throws away the whole discovery, including a successful `ai-autofill-profile`, when either call
   is slow (`catch` → empty review, l. 436).
3. The empty state is one generic sentence for every cause. There is no retry, no "paste a different link", no upload.
4. The failure classifier (`src/lib/importFailure.ts`) exists but is only wired to `analyze-profile-url`.

## 4. Truthfulness risks found (independent of the failure itself)

- **Login-wall text goes to a model with no "do not invent" rule** (`import-profile-url` prompt), then lands in the
  review form as the person's own role/bio/credits. This is the most serious finding: fabricated career data presented
  as an import.
- `ai-autofill-profile` runs on **name only** (plus optional URL). A name is not an identity; the result must not be
  treated as a match with the person (V2.1: "identity resolution is not ownership").
- Imported fields carry no source, no timestamp and no per-field confidence, so the review screen cannot show
  self-declared vs publicly sourced.
- `analyze-profile-url`'s direct-fetch fallback is also allowlist-gated, so without `FIRECRAWL_API_KEY` personal sites
  fail there too. **Unknown:** whether the production function has the key set (needs Noé).

## 5. Fix plan (not started; fits PRD §"Import from the right sources" and the V2.1 companion)

1. One shared server module `_shared/pageImport.ts`: public-URL check (keep `safeFetch` SSRF guard, drop the host
   allowlist for the *fetch*; keep it only for the Firecrawl fallback and for per-platform rules), browser-like headers,
   10 s timeout + one retry on 5xx/timeout, login-wall and 403/999 detection.
2. Strategies in order: OpenGraph/Twitter meta → JSON-LD (`Person`, `ProfilePage`) → microdata → readable main text
   (skip nav) → Firecrawl if configured. Each yields `{field, value, source_url, strategy, confidence}`.
3. The model only **normalises supplied candidates** and may return `null`; it never sees login-wall text (blocked
   before the call). Credits from LinkedIn/Instagram are not extracted without a permitted source.
4. Typed outcomes (`blocked`, `login_wall`, `not_found`, `timeout`, `partial`, `ok`) reuse `importFailure.ts`, shown
   in the review step with "retry / another link / upload PDF / continue manually". Discovery calls get separate
   timers so one slow call does not discard the other.
5. Review screen: every field shows its source; nothing is written to the profile until confirmed; labels keep
   *self-declared*, *publicly sourced*, *verified* apart.
6. Client normalises `janedoe.com` → `https://janedoe.com`.

Tests: unit tests on the parser using saved HTML fixtures (login wall, OG-only, JSON-LD, empty SPA shell), plus a client
test that every failure code renders a message and the manual path.

## 6. Needs a decision or a fact from Noé

- Is `FIRECRAWL_API_KEY` set on the production legacy backend? (decides whether SPA sites can be read at all)
- Edge-function deploys to the legacy backend are manual: the fix reaches production only after his deploy.
- Is dropping the fetch allowlist for personal sites acceptable? `safeFetch` already blocks internal addresses and
  re-checks redirects; the allowlist was a cost/abuse control (the function is also behind `requireAiCaller`).
