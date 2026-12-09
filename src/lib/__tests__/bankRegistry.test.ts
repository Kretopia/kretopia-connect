import { describe, expect, it } from "vitest";
import { BANKS, resolveBank } from "@/lib/banks/bankRegistry";
import { ibanCountry, ibanLast4, maskFromParts, maskIban, normalizeIban } from "@/lib/banks/iban";

// Fictional numbers: right shape, zero digits, no real account.
describe("resolveBank", () => {
  it("names a Dutch bank from the code inside the IBAN", () => {
    expect(resolveBank({ iban: "NL00 INGB 0000 0000 00" })?.id).toBe("ing");
    expect(resolveBank({ iban: "nl00rabo0000000000" })?.id).toBe("rabobank");
  });

  it("names a French and a Spanish bank from their national code", () => {
    expect(resolveBank({ iban: "FR0030004000000000000000000" })?.id).toBe("bnp-paribas");
    expect(resolveBank({ iban: "ES000182000000000000000000" })?.id).toBe("bbva");
  });

  it("falls back to the BIC prefix when the IBAN does not name a bank", () => {
    expect(resolveBank({ iban: "DE00000000000000000000", bic: "deutdeff" })?.id).toBe("deutsche-bank");
  });

  it("matches a typed name whole, not as part of another word", () => {
    expect(resolveBank({ bankName: "BCA" })?.id).toBe("bca");
    expect(resolveBank({ bankName: "  Bank  Mandiri " })?.id).toBe("mandiri");
    expect(resolveBank({ bankName: "bcaxyz" })).toBeNull();
  });

  it("never guesses: an unknown bank resolves to null", () => {
    expect(resolveBank({ iban: "DE00000000000000000000" })).toBeNull();
    expect(resolveBank({ iban: "FR0099999000000000000000000" })).toBeNull();
    expect(resolveBank({})).toBeNull();
  });

  it("has unique ids and aliases that cannot collide across banks", () => {
    expect(new Set(BANKS.map((b) => b.id)).size).toBe(BANKS.length);
    const aliases = BANKS.flatMap((b) => b.aliases);
    expect(new Set(aliases).size).toBe(aliases.length);
  });
});

describe("IBAN masking", () => {
  it("shows the country and the last four characters only", () => {
    const iban = "NL00 INGB 0000 0000 12";
    expect(normalizeIban(iban)).toBe("NL00INGB0000000012");
    expect(ibanCountry(iban)).toBe("NL");
    expect(ibanLast4(iban)).toBe("0012");
    expect(maskIban(iban)).toBe("NL •••• 0012");
    expect(maskFromParts("NL", "0012")).toBe("NL •••• 0012");
    expect(maskIban(iban)).not.toContain("INGB");
  });

  it("masks something too short to be an IBAN without leaking it", () => {
    expect(maskIban("AB12")).toBe("•••• ••••");
    expect(maskIban(null)).toBe("•••• ••••");
  });
});
