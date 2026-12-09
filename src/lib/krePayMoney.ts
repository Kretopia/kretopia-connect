/** An amount in its own currency, or a dash when the record has no supported currency (an amount is never shown without one). */
export const fmtMoney = (n: number, code: string | null) =>
  code ? new Intl.NumberFormat(undefined, { style: "currency", currency: code }).format(n) : "—";
