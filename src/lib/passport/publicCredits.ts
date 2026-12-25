import { supabase } from "@/integrations/supabase/client";

/**
 * One member's credits, as anyone may see them on a public page (Passport, creator site, campaign, Match card).
 *
 * Public pages never read the `credits` table themselves: this asks for one member at a time, and only for what a public page draws.
 */
export interface PublicCredit {
  id: string;
  project_name: string;
  role: string;
  year: number | null;
  platform: string | null;
  project_type: string | null;
  credit_category: string | null;
  description: string | null;
  source: string | null;
  verification_status: string | null;
  endorsement_count: number | null;
  ai_confidence: number | null;
  is_featured: boolean | null;
  media_type: string | null;
  primary_media_url: string | null;
  thumbnail_url: string | null;
  created_at: string;
}

const COLUMNS =
  "id, project_name, role, year, platform, project_type, credit_category, description, source, verification_status, endorsement_count, ai_confidence, is_featured, media_type, primary_media_url, thumbnail_url, created_at";

/** PostgREST's answer when a function does not exist in the database yet. */
const FUNCTION_MISSING = "PGRST202";

/** Newest year first. Null when the read failed, so a caller never mistakes a failure for "no credits". */
export async function fetchPublicCredits(userId: string): Promise<PublicCredit[] | null> {
  const viaFunction = await supabase.rpc("get_public_passport_credits" as never, { p_user_id: userId } as never);
  if (!viaFunction.error) return (viaFunction.data ?? []) as PublicCredit[];
  if (viaFunction.error.code !== FUNCTION_MISSING) return null;
  // A database that does not have the function yet answers from the table.
  const viaTable = await supabase.from("credits").select(COLUMNS).eq("user_id", userId).order("year", { ascending: false }).order("created_at", { ascending: false });
  return viaTable.error ? null : ((viaTable.data ?? []) as PublicCredit[]);
}

/** A portfolio piece is stored as a credit, but it is not counted or listed as one. */
export const isPortfolioPiece = (credit: Pick<PublicCredit, "source">) => credit.source === "portfolio";

const newest = (a: PublicCredit, b: PublicCredit) => b.created_at.localeCompare(a.created_at);

/** The most recently added portfolio pieces. */
export const latestPortfolio = (credits: PublicCredit[], limit: number) => credits.filter(isPortfolioPiece).sort(newest).slice(0, limit);

/** Featured first, then the most recently added. */
export const topCredits = (credits: PublicCredit[], limit: number) =>
  [...credits].sort((a, b) => Number(b.is_featured ?? false) - Number(a.is_featured ?? false) || newest(a, b)).slice(0, limit);

/** How many credits the member really has, and since when. */
export function creditTotals(credits: PublicCredit[] | null): { total: number | null; earliestYear: number | null } {
  if (!credits) return { total: null, earliestYear: null };
  const own = credits.filter((c) => !isPortfolioPiece(c));
  const years = own.map((c) => c.year).filter((y): y is number => y !== null);
  return { total: own.length, earliestYear: years.length ? Math.min(...years) : null };
}
