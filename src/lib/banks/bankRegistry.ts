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
  /** What the bank is, for suggestions: a household-name bank, an online-only bank, or a regional one. */
  kind?: "global" | "online" | "local";
  /** The bank's brand colour (a dark one: white text sits on it), used for its tile until its own logo file is added. */
  color?: string;
}

export const BANKS: BankEntry[] = [
  // Netherlands (the IBAN carries a four-letter bank code at characters 5-8)
  { id: "ing", name: "ING", aliases: ["ing", "ing bank", "ing diba", "ing-diba"], country: "NL", bankCode: "INGB", bicPrefixes: ["INGB", "INGD"], kind: "global", color: "#FF6200" },
  { id: "abn-amro", name: "ABN AMRO", aliases: ["abn amro", "abn"], country: "NL", bankCode: "ABNA", bicPrefixes: ["ABNA"], kind: "global" },
  { id: "rabobank", name: "Rabobank", aliases: ["rabobank", "rabo"], country: "NL", bankCode: "RABO", bicPrefixes: ["RABO"], kind: "global" },
  // Germany
  { id: "deutsche-bank", name: "Deutsche Bank", aliases: ["deutsche bank"], country: "DE", bicPrefixes: ["DEUT"], kind: "global", color: "#0018A8" },
  { id: "commerzbank", name: "Commerzbank", aliases: ["commerzbank"], country: "DE", bicPrefixes: ["COBA"], kind: "global" },
  { id: "hypovereinsbank", name: "HypoVereinsbank", aliases: ["hypovereinsbank", "hvb", "unicredit bank"], country: "DE", bicPrefixes: ["HYVE"], kind: "global" },
  { id: "n26", name: "N26", aliases: ["n26"], country: "DE", bicPrefixes: ["NTSB"], kind: "online" },
  // France (bank code at characters 5-9)
  { id: "bnp-paribas", name: "BNP Paribas", aliases: ["bnp paribas", "bnp"], country: "FR", bankCode: "30004", bicPrefixes: ["BNPA"], kind: "global", color: "#00915A" },
  { id: "societe-generale", name: "Société Générale", aliases: ["societe generale", "société générale", "socgen"], country: "FR", bankCode: "30003", bicPrefixes: ["SOGE"], kind: "global", color: "#E9041E" },
  { id: "lcl", name: "LCL", aliases: ["lcl", "credit lyonnais", "crédit lyonnais"], country: "FR", bankCode: "30002", bicPrefixes: ["CRLY"], kind: "global" },
  { id: "credit-agricole", name: "Crédit Agricole", aliases: ["credit agricole", "crédit agricole"], country: "FR", bicPrefixes: ["AGRI"], kind: "global" },
  // Spain (bank code at characters 5-8)
  { id: "santander", name: "Banco Santander", aliases: ["santander", "banco santander"], country: "ES", bankCode: "0049", bicPrefixes: ["BSCH"], kind: "global", color: "#EC0000" },
  { id: "bbva", name: "BBVA", aliases: ["bbva"], country: "ES", bankCode: "0182", bicPrefixes: ["BBVA"], kind: "global", color: "#004481" },
  { id: "caixabank", name: "CaixaBank", aliases: ["caixabank", "la caixa"], country: "ES", bankCode: "2100", bicPrefixes: ["CAIX"], kind: "global" },
  { id: "sabadell", name: "Banco Sabadell", aliases: ["sabadell", "banco sabadell"], country: "ES", bankCode: "0081", bicPrefixes: ["BSAB"], kind: "global" },
  { id: "bankinter", name: "Bankinter", aliases: ["bankinter"], country: "ES", bankCode: "0128", bicPrefixes: ["BKBK"], kind: "global" },
  // Ireland (the IBAN carries a four-letter bank code at characters 5-8)
  { id: "aib", name: "AIB", aliases: ["aib", "allied irish banks"], country: "IE", bankCode: "AIBK", bicPrefixes: ["AIBK"], kind: "global" },
  { id: "bank-of-ireland", name: "Bank of Ireland", aliases: ["bank of ireland"], country: "IE", bankCode: "BOFI", bicPrefixes: ["BOFI"], kind: "global" },
  // Across the euro area
  { id: "revolut", name: "Revolut", aliases: ["revolut"], country: "LT", bicPrefixes: ["REVO"], kind: "online" },
  { id: "wise", name: "Wise", aliases: ["wise", "transferwise"], country: "BE", bicPrefixes: ["TRWI"], kind: "online" },
  // Household-name banks worldwide. Found by a typed name; the BIC prefix is only listed where it is certain.
  { id: "jpmorgan-chase", name: "JPMorgan Chase", aliases: ["jpmorgan chase", "chase", "jpmorgan", "jp morgan"], country: "US", kind: "global", color: "#117ACA" },
  { id: "bank-of-america", name: "Bank of America", aliases: ["bank of america", "bofa", "boa"], country: "US", kind: "global", color: "#E31837" },
  { id: "citi", name: "Citi", aliases: ["citi", "citibank", "citigroup"], country: "US", kind: "global", color: "#056DAE" },
  { id: "wells-fargo", name: "Wells Fargo", aliases: ["wells fargo"], country: "US", kind: "global", color: "#D71E28" },
  { id: "hsbc", name: "HSBC", aliases: ["hsbc"], country: "GB", kind: "global", color: "#DB0011" },
  { id: "barclays", name: "Barclays", aliases: ["barclays"], country: "GB", bicPrefixes: ["BARC"], kind: "global", color: "#00AEEF" },
  { id: "lloyds", name: "Lloyds Bank", aliases: ["lloyds", "lloyds bank"], country: "GB", bicPrefixes: ["LOYD"], kind: "global", color: "#006A4D" },
  { id: "natwest", name: "NatWest", aliases: ["natwest", "national westminster"], country: "GB", bicPrefixes: ["NWBK"], kind: "global", color: "#5A287D" },
  { id: "ubs", name: "UBS", aliases: ["ubs"], country: "CH", bicPrefixes: ["UBSW"], kind: "global", color: "#E60000" },
  { id: "unicredit", name: "UniCredit", aliases: ["unicredit"], country: "IT", bicPrefixes: ["UNCR"], kind: "global", color: "#E2001A" },
  { id: "intesa-sanpaolo", name: "Intesa Sanpaolo", aliases: ["intesa sanpaolo", "intesa"], country: "IT", bicPrefixes: ["BCIT"], kind: "global" },
  { id: "rbc", name: "Royal Bank of Canada", aliases: ["rbc", "royal bank of canada"], country: "CA", kind: "global", color: "#005DAA" },
  { id: "td", name: "TD Bank", aliases: ["td", "td bank", "toronto dominion"], country: "CA", kind: "global", color: "#2E8B3E" },
  { id: "mufg", name: "Mitsubishi UFJ", aliases: ["mufg", "mitsubishi ufj"], country: "JP", kind: "global", color: "#E60012" },
  { id: "icbc", name: "ICBC", aliases: ["icbc", "industrial and commercial bank of china"], country: "CN", kind: "global", color: "#C4161C" },
  // Online-only banks and neobanks (a curated list, not every one: a bank that is missing is typed in as usual).
  { id: "monzo", name: "Monzo", aliases: ["monzo"], country: "GB", bicPrefixes: ["MONZ"], kind: "online", color: "#14233C" },
  { id: "starling", name: "Starling Bank", aliases: ["starling", "starling bank"], country: "GB", bicPrefixes: ["SRLG"], kind: "online", color: "#6935D3" },
  { id: "bunq", name: "bunq", aliases: ["bunq"], country: "NL", bicPrefixes: ["BUNQ"], kind: "online", color: "#0A2540" },
  { id: "qonto", name: "Qonto", aliases: ["qonto"], country: "FR", bicPrefixes: ["QNTO"], kind: "online", color: "#1D1D1B" },
  { id: "trade-republic", name: "Trade Republic", aliases: ["trade republic", "traderepublic"], country: "DE", bicPrefixes: ["TRBK"], kind: "online", color: "#1A1A1A" },
  { id: "vivid", name: "Vivid Money", aliases: ["vivid", "vivid money"], country: "DE", kind: "online", color: "#2C2C54" },
  { id: "kontist", name: "Kontist", aliases: ["kontist"], country: "DE", kind: "online", color: "#2D3A8C" },
  { id: "boursorama", name: "Boursorama Banque", aliases: ["boursorama", "boursorama banque", "boursobank"], country: "FR", kind: "online", color: "#B0004B" },
  { id: "shine", name: "Shine", aliases: ["shine"], country: "FR", kind: "online", color: "#4B3FE0" },
  { id: "sumeria", name: "Sumeria", aliases: ["sumeria", "lydia"], country: "FR", kind: "online", color: "#0A0A0A" },
  { id: "nubank", name: "Nubank", aliases: ["nubank", "nu bank"], country: "BR", kind: "online", color: "#820AD1" },
  { id: "chime", name: "Chime", aliases: ["chime"], country: "US", kind: "online", color: "#0C8A58" },
  { id: "mercury", name: "Mercury", aliases: ["mercury"], country: "US", kind: "online", color: "#2A3B8F" },
  // Indonesia: matched by a typed name only
  { id: "bca", name: "BCA", aliases: ["bca", "bank central asia"], country: "ID", bankCode: "014", kind: "local" },
  { id: "mandiri", name: "Mandiri", aliases: ["mandiri", "bank mandiri"], country: "ID", bankCode: "008", kind: "local" },
  { id: "bni", name: "BNI", aliases: ["bni", "bank negara indonesia"], country: "ID", bankCode: "009", kind: "local" },
  { id: "bri", name: "BRI", aliases: ["bri", "bank rakyat indonesia"], country: "ID", bankCode: "002", kind: "local" },
  { id: "cimb-niaga", name: "CIMB Niaga", aliases: ["cimb niaga", "cimb"], country: "ID", bankCode: "022", kind: "local" },
  { id: "permata", name: "Permata", aliases: ["permata", "permatabank", "bank permata"], country: "ID", bankCode: "013", kind: "local" },
  { id: "danamon", name: "Danamon", aliases: ["danamon", "bank danamon"], country: "ID", bankCode: "011", kind: "local" },
  { id: "jago", name: "Bank Jago", aliases: ["jago", "bank jago"], country: "ID", bankCode: "542", kind: "online" },
  { id: "seabank", name: "SeaBank", aliases: ["seabank", "sea bank"], country: "ID", bankCode: "535", kind: "online" },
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

const pick = (ids: string[]): BankEntry[] => ids.flatMap((id) => BANKS.find((b) => b.id === id) ?? []);

/** The household-name banks shown first when nothing is typed yet. */
export const POPULAR_BANKS: BankEntry[] = pick(["jpmorgan-chase", "bank-of-america", "hsbc", "bnp-paribas", "santander", "deutsche-bank", "ing", "ubs"]);

/** Online-only banks and neobanks, shown beside them. */
export const ONLINE_BANKS: BankEntry[] = pick(["revolut", "wise", "n26", "monzo", "bunq", "qonto", "nubank", "trade-republic"]);

/**
 * Banks whose name or alias starts with, or contains, what the person has typed so far, best match first:
 * a whole name, then a prefix, then a word inside it. Typing never creates a bank: no match is an empty list.
 */
export function searchBanks(query: string, limit = 6): BankEntry[] {
  const q = clean(query);
  if (!q) return [];
  const scored: { bank: BankEntry; score: number }[] = [];
  for (const bank of BANKS) {
    const names = [bank.name, ...bank.aliases].map(clean);
    let score = Infinity;
    for (const n of names) {
      if (n === q) score = Math.min(score, 0);
      else if (n.startsWith(q)) score = Math.min(score, 1);
      else if (n.split(" ").some((w) => w.startsWith(q))) score = Math.min(score, 2);
      else if (q.length >= 3 && n.includes(q)) score = Math.min(score, 3);
    }
    if (score !== Infinity) scored.push({ bank, score });
  }
  return scored.sort((a, b) => a.score - b.score || a.bank.name.localeCompare(b.bank.name)).slice(0, limit).map((r) => r.bank);
}

/** Looks a bank up by its id, for a remembered choice. */
export const bankById = (id: string | null | undefined): BankEntry | null => BANKS.find((b) => b.id === id) ?? null;
