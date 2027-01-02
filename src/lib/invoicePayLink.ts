import { supabase } from "@/integrations/supabase/client";
import { APP_URL } from "@/lib/constants";

const PAY_INFO = "https://kwmcocsitwssrtzkdojh.supabase.co/functions/v1/invoice-pay-info";

/**
 * The private page where an invoice is paid. It opens only with the token the server signs (?t=), so the address is asked for, never written by hand.
 * Null when the server does not give one: today it answers the person who issued the invoice.
 */
export async function invoicePayLink(invoiceId: string): Promise<string | null> {
  try {
    const { data } = await supabase.auth.getSession();
    const res = await fetch(`${PAY_INFO}?id=${encodeURIComponent(invoiceId)}&mint=1`, {
      headers: { Authorization: `Bearer ${data.session?.access_token ?? ""}` },
    });
    const json = await res.json();
    return res.ok && typeof json.token === "string" ? `${APP_URL}/pay/invoice/${invoiceId}?t=${encodeURIComponent(json.token)}` : null;
  } catch {
    return null;
  }
}

/**
 * Copies that address. Safari only lets a page copy during the click itself, and the address comes from the server after it, so the pending
 * address is handed to the clipboard at once where the browser accepts one.
 */
export async function copyInvoicePayLink(invoiceId: string): Promise<"copied" | "no-link" | "blocked"> {
  const link = invoicePayLink(invoiceId);
  const text = link.then((url) => {
    if (!url) throw new Error("no pay link");
    return new Blob([url], { type: "text/plain" });
  });
  text.catch(() => {}); // read again below
  try {
    if (typeof ClipboardItem === "undefined" || !navigator.clipboard.write) throw new Error("plain copy only");
    await navigator.clipboard.write([new ClipboardItem({ "text/plain": text })]);
    return "copied";
  } catch {
    const url = await link;
    if (!url) return "no-link";
    try {
      await navigator.clipboard.writeText(url);
      return "copied";
    } catch {
      return "blocked";
    }
  }
}
