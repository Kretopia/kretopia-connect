// A talent manager's referral code is the path of their link (/join/CODE). The code a manager types is cleaned to A-Z and 0-9; one that cleans down
// to nothing, is too short, or equals a partner organisation code (which /join treats as a non-commission partner link) is refused instead of saved.
export const PARTNER_CODES: readonly string[] = ["CREATIVETT", "ARTISTREGISTRY"];
export const MIN_CODE = 4;
export const MAX_CODE = 20;

export type CodeResult = { ok: true; code: string } | { ok: false; error: string };

export function buildReferralCode(custom: string, random: () => string = () => Math.random().toString(36).substring(2, 8).toUpperCase()): CodeResult {
  if (!custom.trim()) return { ok: true, code: "MGR" + random() };
  const code = custom.toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (code.length < MIN_CODE || code.length > MAX_CODE) return { ok: false, error: `Use ${MIN_CODE} to ${MAX_CODE} letters or numbers.` };
  if (PARTNER_CODES.includes(code)) return { ok: false, error: "That code is reserved. Try another." };
  return { ok: true, code };
}
