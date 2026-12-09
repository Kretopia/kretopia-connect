/** IBAN helpers. Account numbers are sensitive: anything shown on screen goes through `maskIban`. */

export const normalizeIban = (value: string | null | undefined): string =>
  (value ?? "").replace(/\s/g, "").toUpperCase();

export const ibanCountry = (value: string | null | undefined): string | null => {
  const iban = normalizeIban(value);
  return /^[A-Z]{2}/.test(iban) ? iban.slice(0, 2) : null;
};

export const ibanLast4 = (value: string | null | undefined): string => normalizeIban(value).slice(-4);

/** "NL •••• 0012": the country and the last four characters only, never the full number. */
export const maskIban = (value: string | null | undefined): string => {
  const iban = normalizeIban(value);
  if (iban.length < 8) return "•••• ••••";
  return `${iban.slice(0, 2)} •••• ${iban.slice(-4)}`;
};

/** The same mask, from the parts a card keeps once the full number has been dropped. */
export const maskFromParts = (country: string | null, last4: string): string =>
  `${country ?? "••"} •••• ${last4}`;
