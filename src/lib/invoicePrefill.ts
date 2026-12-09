import { prefillFromRecords, type InvoicePrefill, type MilestoneFacts, type PrefillCheck, type ProjectFacts } from "../../supabase/functions/_shared/invoicePrefill";

export type { InvoicePrefill, PrefillCheck } from "../../supabase/functions/_shared/invoicePrefill";
export { UNCERTAIN_BELOW } from "../../supabase/functions/_shared/invoicePrefill";

/** The few calls this needs, so tests can pass a fake and the real client fits as is. */
interface Db {
  from: (table: string) => {
    select: (columns: string) => {
      eq: (column: string, value: string) => {
        eq?: (column: string, value: string) => unknown;
        maybeSingle: () => PromiseLike<{ data: unknown; error?: unknown }>;
        limit?: (n: number) => PromiseLike<{ data: unknown; error?: unknown }>;
      };
    };
  };
}

export type RecordPrefill = { ok: true; prefill: InvoicePrefill; warnings: string[] } | { ok: false; errors: string[] };

/**
 * Project and milestone prefills: read in the person's own session, so row-level security is the ownership check (a project or
 * milestone that is not theirs reads as not found), then built by the same rules as a model reading. No model, no cost, and
 * nothing is saved. A milestone must belong to the project named with it.
 */
export async function prefillFromOwnRecords(db: Db, ids: { projectId: string; milestoneId?: string | null }): Promise<RecordPrefill> {
  const { data: project } = await db.from("projects").select("id,title,client_name,currency,client_price").eq("id", ids.projectId).maybeSingle();
  if (!project) return { ok: false, errors: ["not_found"] };

  let milestone: (MilestoneFacts & { id: string; project_id: string }) | null = null;
  const warnings: string[] = [];
  if (ids.milestoneId) {
    const { data } = await db.from("milestones").select("id,project_id,title,description,amount,due_date,status").eq("id", ids.milestoneId).maybeSingle();
    milestone = (data as typeof milestone) ?? null;
    if (!milestone || milestone.project_id !== ids.projectId) return { ok: false, errors: ["not_found"] };
    const { data: existing } = await (db.from("invoices").select("id").eq("milestone_id", ids.milestoneId) as unknown as { limit: (n: number) => PromiseLike<{ data: unknown }> }).limit(1);
    if (Array.isArray(existing) && existing.length > 0) warnings.push("already_invoiced");
  }

  const checked: PrefillCheck = prefillFromRecords(
    milestone ? "milestone" : "project",
    project as ProjectFacts,
    milestone,
    { project_id: ids.projectId, milestone_id: milestone?.id ?? null },
  );
  return checked.ok === true ? { ok: true, prefill: checked.prefill, warnings } : { ok: false, errors: checked.errors };
}

/** Downscale a photo before it leaves the phone: a camera photo is far larger than a document read needs. */
export function imageToBase64(file: File, maxSide = 1600, quality = 0.8): Promise<string> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(img.width * scale);
      canvas.height = Math.round(img.height * scale);
      const ctx = canvas.getContext("2d");
      URL.revokeObjectURL(url);
      if (!ctx) return reject(new Error("This device can't prepare the photo."));
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      resolve(canvas.toDataURL("image/jpeg", quality).split(",")[1] ?? "");
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("That image couldn't be opened."));
    };
    img.src = url;
  });
}

/** What InvoiceGenerator needs, as plain form values. */
export interface InvoiceFormValues {
  recipientName: string;
  recipientEmail: string;
  dueDate: string;
  notes: string;
  currency: string | null;
  taxRate: string;
  lineItems: { description: string; quantity: number; rate: number; amount: number }[];
  /** Field keys to highlight: client_name, client_email, currency, due_date, notes, tax_rate, line_items, line_items.N */
  uncertain: string[];
}

export function prefillToFormValues(prefill: InvoicePrefill): InvoiceFormValues {
  return {
    recipientName: prefill.client_name ?? "",
    recipientEmail: prefill.client_email ?? "",
    dueDate: prefill.due_date ?? "",
    notes: prefill.notes ?? "",
    currency: prefill.currency,
    taxRate: String(prefill.tax_rate ?? 0),
    lineItems: prefill.line_items.map(({ description, quantity, rate, amount }) => ({ description, quantity, rate, amount })),
    uncertain: prefill.uncertain,
  };
}

/**
 * Opens a flow that lives in another tab: the event is sent until something handles it (the listener sets `handled`), so it works
 * while the tab is still mounting, and stops after a short while rather than waiting forever.
 */
export function dispatchWhenHandled(name: string, detail: Record<string, unknown>, { tries = 20, delayMs = 100 } = {}): void {
  const payload = { ...detail, handled: false };
  const attempt = (left: number) => {
    window.dispatchEvent(new CustomEvent(name, { detail: payload }));
    if (!payload.handled && left > 1) window.setTimeout(() => attempt(left - 1), delayMs);
  };
  attempt(tries);
}
