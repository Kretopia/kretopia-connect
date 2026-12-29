import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";

export type OnboardingCredit = Database["public"]["Tables"]["credits"]["Insert"];

const key = (c: { project_name: string; role: string }) => JSON.stringify([c.project_name, c.role]);

/**
 * Writes the credits a new member kept during onboarding. True only when all of them are on the account.
 * On a retry, the ones that did arrive the first time (an answer lost on the way) are not written twice. Never throws.
 */
export async function saveOnboardingCredits(userId: string, rows: OnboardingCredit[], retry = false): Promise<boolean> {
  try {
    let missing = rows;
    if (retry) {
      const { data, error } = await supabase.from("credits").select("project_name, role").eq("user_id", userId);
      if (error) return false;
      const present = new Set((data ?? []).map(key));
      missing = rows.filter((row) => !present.has(key(row)));
    }
    if (missing.length === 0) return true;
    const { error } = await supabase.from("credits").insert(missing);
    if (error) console.error("[Onboarding] Credits:", error);
    return !error;
  } catch (e) {
    console.error("[Onboarding] Credits:", e);
    return false;
  }
}
