import { useAuth } from "@/hooks/useAuth";
import { useAccountTone, type AccountTone } from "@/hooks/useAccountTone";

export type DefaultOpportunityType = "collab" | "job";

/**
 * What a post starts as, by account mode: a creator usually proposes a project to collaborate on, a company usually hires and pays.
 * It is only the starting point; the form still offers every type, and no mode switch is ever needed to choose another.
 */
export const defaultOpportunityType = (tone: AccountTone): DefaultOpportunityType => (tone === "business" ? "job" : "collab");

/**
 * The starting type for the signed-in member, from the shared account-mode query. Guests get null: they have no mode, so their forms
 * keep asking (the dialog) or keep their original default (the public page).
 */
export function useDefaultOpportunityType(): DefaultOpportunityType | null {
  const { user } = useAuth();
  const { tone } = useAccountTone();
  return user ? defaultOpportunityType(tone) : null;
}
