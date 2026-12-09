import { currencyOf } from "@/lib/krePayCashFlow";

/**
 * A proof of payment is built only from what the invoice row records. A provider reference (Stripe's payment intent, written by
 * the signed webhook) makes it provider-confirmed; without one the invoice was marked paid by its issuer, and the proof says so
 * in those words instead of borrowing a provider's authority.
 */
export interface ProofRow {
  id: string;
  invoice_number: string | null;
  recipient_name: string | null;
  recipient_email?: string | null;
  total_amount: number | null;
  amount: number | null;
  currency: string | null;
  status: string | null;
  paid_at: string | null;
  created_at: string;
  due_date: string | null;
  payment_method?: string | null;
  stripe_payment_intent_id?: string | null;
}

export interface PaymentProof {
  id: string;
  invoiceNumber: string | null;
  client: string | null;
  clientEmail: string | null;
  amount: number;
  currency: string | null;
  paidAt: string;
  createdAt: string;
  dueDate: string | null;
  method: string | null;
  providerRef: string | null;
  providerConfirmed: boolean;
  /** Kretopia's own short reference, derived from the invoice id so it can be quoted and looked up. */
  reference: string;
}

export const proofReference = (id: string) => `KP-${id.replace(/[^a-zA-Z0-9]/g, "").slice(0, 8).toUpperCase()}`;

/** Enough of a provider reference to recognise it, never all of it. */
export const maskProviderRef = (ref: string | null | undefined) => {
  const value = ref?.trim();
  if (!value) return null;
  return value.length <= 10 ? `${value.slice(0, 3)}…` : `${value.slice(0, 3)}…${value.slice(-6)}`;
};

export const METHOD_LABEL: Record<string, string> = {
  stripe: "Card or wallet via Stripe",
  card: "Card via Stripe",
  bank_transfer: "Bank transfer (SEPA)",
  sepa: "Bank transfer (SEPA)",
  manual: "Recorded by the issuer",
  paypal: "PayPal",
  cash: "Cash",
};

export function toProof(row: ProofRow): PaymentProof | null {
  if (row.status?.trim().toLowerCase() !== "paid" || !row.paid_at || Number.isNaN(new Date(row.paid_at).getTime())) return null;
  const ref = row.stripe_payment_intent_id?.trim() || null;
  return {
    id: row.id,
    invoiceNumber: row.invoice_number,
    client: row.recipient_name,
    clientEmail: row.recipient_email ?? null,
    amount: Number(row.total_amount ?? row.amount ?? 0),
    currency: currencyOf(row.currency),
    paidAt: row.paid_at,
    createdAt: row.created_at,
    dueDate: row.due_date,
    method: row.payment_method ?? null,
    providerRef: ref,
    providerConfirmed: !!ref,
    reference: proofReference(row.id),
  };
}

export const toProofs = (rows: ProofRow[]): PaymentProof[] =>
  rows.flatMap((r) => toProof(r) ?? []).sort((a, b) => new Date(b.paidAt).getTime() - new Date(a.paidAt).getTime());

/** Proofs that were not in the previous list: the payments that just arrived. Nothing is "new" on the first read. */
export const newProofs = (previousIds: Set<string> | null, proofs: PaymentProof[]): PaymentProof[] =>
  previousIds === null ? [] : proofs.filter((p) => !previousIds.has(p.id));

/** The plain text of a proof, for a copy to the clipboard. */
export function proofText(p: PaymentProof, money: string): string {
  return [
    `Proof of payment ${p.reference}`,
    `Invoice: ${p.invoiceNumber ?? "n/a"}`,
    `From: ${p.client ?? "Client"}`,
    `Amount: ${money}`,
    `Paid: ${new Date(p.paidAt).toISOString()}`,
    p.providerConfirmed ? `Confirmed by Stripe (${maskProviderRef(p.providerRef)})` : "Recorded by the issuer; no payment provider confirmed it",
  ].join("\n");
}
