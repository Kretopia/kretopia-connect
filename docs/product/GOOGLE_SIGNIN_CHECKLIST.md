# Google sign-in: dashboard checklist (Founding Circle pilot, Step 7)

Status: code is in the repo behind `VITE_FEATURE_GOOGLE_SIGNIN` (off by default). Nothing below has been done by Claude: every step is in a dashboard
only you can open. No secret goes in the repository, in `.env`, in a pull request or in chat.

Apple stays off. `VITE_FEATURE_APPLE_SIGNIN` is not set and nothing in the app offers Apple until an Apple client exists.

## 1. Google Cloud Console (once)
- [ ] APIs & Services > OAuth consent screen: app name Kretopia, support email, authorised domain `kretopia.com`, privacy policy and terms links. Scopes: `openid`, `email`, `profile` only. Publish the app (a "Testing" app only admits listed test users).
- [ ] APIs & Services > Credentials > Create credentials > OAuth client ID, type **Web application**.
  - Authorised JavaScript origins: `https://kretopia.com` (and `https://www.kretopia.com` if it serves the app).
  - Authorised redirect URI: `https://kwmcocsitwssrtzkdojh.supabase.co/auth/v1/callback` (the production legacy backend; this is the only redirect Google sees).
- [ ] Keep the Client ID and Client secret in your password manager. Do not paste the secret anywhere but step 2.

## 2. Production backend dashboard (project `kwmcocsitwssrtzkdojh`)
- [ ] Authentication > Providers > Google: enable, paste Client ID and Client secret, save. (The error "Unsupported provider: missing OAuth secret" is exactly this step missing.)
- [ ] Authentication > URL Configuration: Site URL `https://kretopia.com`; Redirect URLs include `https://kretopia.com/auth` and `https://kretopia.com/**` (add preview hosts only if you want to test there).
- [ ] Authentication > Providers > Email: "Confirm email" stays ON. Automatic linking of identities with the same verified email is the backend's default; do not turn on manual linking.
- [ ] Do not enable "Allow unverified email sign-ins" (if your plan shows that switch).

## 3. Switch it on (only after 1 and 2)
- [ ] In Lovable project settings set `VITE_FEATURE_GOOGLE_SIGNIN=true` and publish. Rollback is unsetting it: the buttons disappear on the next publish, existing sessions are untouched.

## 4. Test matrix (do each on production, with test accounts, after switching on)
| # | Case | Expected |
|---|------|----------|
| 1 | New person, Google account with verified email, sign-up tab | Account created, signed in, goes to onboarding |
| 2 | Existing email+password account (confirmed), same email on Google, Google button without typing an email | Signed in to the SAME account (same user id, same Passport); both methods work afterwards |
| 3 | Same as 2 but the person typed their email first | The form says this email is registered with Email + Password and does not start Google (existing guard); not a bug |
| 4 | Existing email account that never confirmed its email, then Google with the same email | Note what the backend does and record it here. If the old password still works after linking, treat it as a risk and tell Claude |
| 5 | Google account whose address Google reports unverified (rare: some Workspace or aliased accounts) | Signed out at once, "Google sign-in refused" message on /auth, no profile read |
| 6 | Close the Google consent window / press Cancel | Back on /auth, "Sign-in cancelled. Nothing was changed.", address cleaned, can retry or use email |
| 7 | Sign in with Google, sign out, sign in with password | Both work; the "Last used" hint follows |
| 8 | Flag unset | No Google or Apple button anywhere; a Google-only account sees the normal Sign in button |

## 5. Known gaps
- The claim flow (`EmailSaveStep`) returns to the page the person was on, not to /auth. A cancelled Google there lands them on that page with `?error=access_denied` in the address and no message. They can still use the email link beside it.
- Whether a Google sign-in can take over an unconfirmed email account is decided by the backend's linking rules (case 4), not by this app.
