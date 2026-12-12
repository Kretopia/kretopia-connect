# Manager Mode v2: notes for the legal read

Written by engineering to make the lawyer's (or Ethan's) read faster. **This is not legal advice.** It lists what the product says, what the system really does, and where the two differ. Nothing here is applied; the feature is behind `FEATURE_MANAGER_V2` (off).

## 1. Statements shown to people (copy to be approved)
Talent accept page (`src/pages/Representation.tsx`, `TermsPreview.tsx`):
1. "It applies only to jobs the agency creates for you after you accept. Nothing is retroactive."
2. "You see the exact split on each job before you accept that job."
3. "You can leave at any time from this page. Jobs already started keep the terms they started with."
4. "The commission is recorded as a line you can read and question. Kretopia does not hold or pay out this money."
5. Preview: "{x}% of what the talent receives goes to the agency. The client's price does not change." (default `bearer = talent`) or "{x}% is added to the client's price" (`bearer = client`).

## 2. Where copy and system differ (fix before the flag goes on)
| # | Finding | Evidence | Action |
|---|---|---|---|
| L1 | **(Update 12 Dec: the flow now exists in the code (PR #479), but its SQL is not applied yet; statement 2 is true only once `MANAGER_V2_JOBS_PASTE.sql` is pasted.) Statement 2 describes a flow that did not exist when this was written.** Managed-job creation, per-job acceptance and project tagging are not built (`MANAGER_MODE_V2_STEP_B.md`). | no function writes `project_management_links` | Do not enable the flag for talents until WS3 job creation ships, or drop statement 2. |
| L2 | **Statement 3 is true for the agreement, not for money already owed.** Ending sets `status='ended'`; ledger lines already recorded stay. | `end_representation` (paste script) | Say so in the copy: "Commission already recorded for started jobs stays on the ledger." |
| L3 | **Either side can end the agreement; there is no notice period.** Agencies may expect one. | `end_representation` allows talent or manager | Business/legal choice (D-list). |
| L4 | **The ledger is append-only; erasure requests conflict.** A talent's GDPR erasure cannot delete ledger rows. | trigger blocks update/delete on `commission_ledger` | Needs a documented retention basis (accounting records) and an anonymisation path, decided by counsel. |
| L5 | **The manager sees the talent's managed income lines** (not private clients, wallet, messages, tax). | RLS `mv2_*` policies, cross-tenant SQL tests | Name this in the privacy policy and on the accept page. Today the accept page does not say what the manager can see. |
| L6 | **No link to Terms or Privacy on the accept page.** | grep: none in `Representation.tsx` | Add links once the manager-specific terms exist. |
| L7 | **Kretopia is not a party to the commission and does not enforce it.** Disputes are recorded (`commission_disputes`) and nothing more. | ledger-only (D9) | Terms of Service must say Kretopia does not guarantee or collect agency commission. |
| L8 | **Example amounts render with a "$" stripped, then "in the job's currency".** Correct but worth a read for clarity. | `TermsPreview.tsx` | Cosmetic. |

## 3. Questions for counsel
1. **Talent-agency licensing.** Several jurisdictions license or restrict who may take a commission for procuring work (for example talent-agency or employment-agency rules in some US states, the UK and France). Does enabling the feature make Kretopia a facilitator, and which countries do we exclude or warn?
2. **Commission cap (D3).** The SQL default is 20% (`mv2_max_commission_bps()`); some jurisdictions cap by statute. Confirm the cap per market.
3. **Who bears the commission (D1).** Default is deducted from the talent (`bearer = talent`). Is advance consent through a click enough, and what must the accept screen show?
4. **Minors.** Is an age check needed before a talent can accept representation?
5. **Self-dealing.** An agency inviting an account it controls (D7 eligibility) is an abuse case; what contractual language do we want?
6. **Retention and erasure** of ledger rows (L4).
7. **Consumer vs business.** Are talents consumers (cooling-off, unfair-terms rules) or professionals in each market?

## 4. Decisions Ethan owns
D1 (who bears), D3 (cap), D7 (eligibility). Defaults are in `docs/ux/MANAGER_MODE_V2.md` section 9 and the SQL header; change them before pasting.
