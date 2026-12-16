// Where an account that has not finished onboarding belongs. Creators and companies have separate onboarding pages;
// every redirect into onboarding goes through here so a company is never dropped into the creator flow
// (docs/product/ONBOARDING_V2.md §1: company re-entry defect).

export const CREATOR_ONBOARDING_PATH = "/onboarding";
export const COMPANY_ONBOARDING_PATH = "/company-onboarding";

export function onboardingPathFor(accountType: string | null | undefined): string {
  return accountType === "company" ? COMPANY_ONBOARDING_PATH : CREATOR_ONBOARDING_PATH;
}
