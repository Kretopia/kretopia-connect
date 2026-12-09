import { ibanCountry, normalizeIban } from "./iban";

/**
 * Banks Kretopia can name from what someone types in "Bank transfer for invoices".
 *
 * Only entries whose IBAN bank code or BIC prefix is well known are listed: an unknown bank resolves to `null`
 * and is shown generically, never as a guess. Indonesian banks resolve from a typed name only (the saved
 * details are SEPA/EUR today) and their codes are the Bank Indonesia codes, to be checked against the official
 * list before anything depends on them.
 *
 * A bank's logo is a local file in src/assets/banks named after its `id` (see the README there). Nothing is
 * ever loaded from another site.
 */
export interface BankEntry {
  id: string;
  name: string;
  /** Lower-case names people type: matched whole, never as a substring of something else. */
  aliases: string[];
  /** ISO 3166-1 alpha-2 home country. */
  country: string;
  /** The bank's national code, when it has one that fits the country's IBAN layout. */
  bankCode?: string;
  /** First four letters of the bank's BIC/SWIFT code. */
  bicPrefixes?: string[];
}

export const BANKS: BankEntry[] = [
  // Netherlands (the IBAN carries a four-letter bank code at characters 5-8)
  { id: "ing", name: "ING", aliases: ["ing", "ing bank", "ing diba", "ing-diba"], country: "NL", bankCode: "INGB", bicPrefixes: ["INGB", "INGD"] },
  { id: "abn-amro", name: "ABN AMRO", aliases: ["abn amro", "abn"], country: "NL", bankCode: "ABNA", bicPrefixes: ["ABNA"] },
  { id: "rabobank", name: "Rabobank", aliases: ["rabobank", "rabo"], country: "NL", bankCode: "RABO", bicPrefixes: ["RABO"] },
  // Germany
  { id: "deutsche-bank", name: "Deutsche Bank", aliases: ["deutsche bank"], country: "DE", bicPrefixes: ["DEUT"] },
  { id: "commerzbank", name: "Commerzbank", aliases: ["commerzbank"], country: "DE", bicPrefixes: ["COBA"] },
  { id: "hypovereinsbank", name: "HypoVereinsbank", aliases: ["hypovereinsbank", "hvb", "unicredit bank"], country: "DE", bicPrefixes: ["HYVE"] },
  { id: "n26", name: "N26", aliases: ["n26"], country: "DE", bicPrefixes: ["NTSB"] },
  // France (bank code at characters 5-9)
  { id: "bnp-paribas", name: "BNP Paribas", aliases: ["bnp paribas", "bnp"], country: "FR", bankCode: "30004", bicPrefixes: ["BNPA"] },
  { id: "societe-generale", name: "Société Générale", aliases: ["societe generale", "société générale", "socgen"], country: "FR", bankCode: "30003", bicPrefixes: ["SOGE"] },
  { id: "lcl", name: "LCL", aliases: ["lcl", "credit lyonnais", "crédit lyonnais"], country: "FR", bankCode: "30002", bicPrefixes: ["CRLY"] },
  { id: "credit-agricole", name: "Crédit Agricole", aliases: ["credit agricole", "crédit agricole"], country: "FR", bicPrefixes: ["AGRI"] },
  // Spain (bank code at characters 5-8)
  { id: "santander", name: "Banco Santander", aliases: ["santander", "banco santander"], country: "ES", bankCode: "0049", bicPrefixes: ["BSCH"] },
  { id: "bbva", name: "BBVA", aliases: ["bbva"], country: "ES", bankCode: "0182", bicPrefixes: ["BBVA"] },
  { id: "caixabank", name: "CaixaBank", aliases: ["caixabank", "la caixa"], country: "ES", bankCode: "2100", bicPrefixes: ["CAIX"] },
  { id: "sabadell", name: "Banco Sabadell", aliases: ["sabadell", "banco sabadell"], country: "ES", bankCode: "0081", bicPrefixes: ["BSAB"] },
  { id: "bankinter", name: "Bankinter", aliases: ["bankinter"], country: "ES", bankCode: "0128", bicPrefixes: ["BKBK"] },
  // Ireland (the IBAN carries a four-letter bank code at characters 5-8)
  { id: "aib", name: "AIB", aliases: ["aib", "allied irish banks"], country: "IE", bankCode: "AIBK", bicPrefixes: ["AIBK"] },
  { id: "bank-of-ireland", name: "Bank of Ireland", aliases: ["bank of ireland"], country: "IE", bankCode: "BOFI", bicPrefixes: ["BOFI"] },
  // Across the euro area
  { id: "revolut", name: "Revolut", aliases: ["revolut"], country: "LT", bicPrefixes: ["REVO"] },
  { id: "wise", name: "Wise", aliases: ["wise", "transferwise"], country: "BE", bicPrefixes: ["TRWI"] },
  // Indonesia: matched by a typed name only
  { id: "bca", name: "BCA", aliases: ["bca", "bank central asia"], country: "ID", bankCode: "014" },
  { id: "mandiri", name: "Mandiri", aliases: ["mandiri", "bank mandiri"], country: "ID", bankCode: "008" },
  { id: "bni", name: "BNI", aliases: ["bni", "bank negara indonesia"], country: "ID", bankCode: "009" },
  { id: "bri", name: "BRI", aliases: ["bri", "bank rakyat indonesia"], country: "ID", bankCode: "002" },
  { id: "cimb-niaga", name: "CIMB Niaga", aliases: ["cimb niaga", "cimb"], country: "ID", bankCode: "022" },
  { id: "permata", name: "Permata", aliases: ["permata", "permatabank", "bank permata"], country: "ID", bankCode: "013" },
  { id: "danamon", name: "Danamon", aliases: ["danamon", "bank danamon"], country: "ID", bankCode: "011" },
  { id: "jago", name: "Bank Jago", aliases: ["jago", "bank jago"], country: "ID", bankCode: "542" },
  { id: "seabank", name: "SeaBank", aliases: ["seabank", "sea bank"], country: "ID", bankCode: "535" },
];

/** Where in an IBAN each country keeps its national bank code (0-based, end exclusive). */
const IBAN_BANK_CODE_SLICE: Record<string, [number, number]> = {
  NL: [4, 8],
  IE: [4, 8],
  ES: [4, 8],
  FR: [4, 9],
};

const clean = (value: string | null | undefined) =>
  (value ?? "").normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

export interface BankDetails {
  iban?: string | null;
  bic?: string | null;
  /** A bank name typed by the person, when there is one. */
  bankName?: string | null;
}

/** The bank these details belong to, or null when they do not point at one we know for certain. */
export function resolveBank({ iban, bic, bankName }: BankDetails): BankEntry | null {
  const normalized = normalizeIban(iban);
  const country = ibanCountry(normalized);
  const slice = country ? IBAN_BANK_CODE_SLICE[country] : undefined;
  if (country && slice && normalized.length >= slice[1]) {
    const code = normalized.slice(slice[0], slice[1]);
    const byIban = BANKS.find((b) => b.country === country && b.bankCode === code);
    if (byIban) return byIban;
  }

  const prefix = (bic ?? "").replace(/\s/g, "").toUpperCase().slice(0, 4);
  if (prefix.length === 4) {
    const byBic = BANKS.find((b) => b.bicPrefixes?.includes(prefix));
    if (byBic) return byBic;
  }

  const typed = clean(bankName);
  if (typed) return BANKS.find((b) => b.aliases.some((a) => clean(a) === typed)) ?? null;
  return null;
}
