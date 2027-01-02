import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/integrations/supabase/client", () => ({ supabase: { auth: { getSession: async () => ({ data: { session: { access_token: "session" } } }) } } }));
import { copyInvoicePayLink, invoicePayLink } from "../invoicePayLink";

const answer = (ok: boolean, body: unknown) => vi.stubGlobal("fetch", vi.fn(async () => ({ ok, json: async () => body })));
const writeText = vi.fn();
const LINK = "https://www.kretopia.com/pay/invoice/inv-1?t=a%2Bb";

beforeEach(() => { writeText.mockReset().mockResolvedValue(undefined); Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true }); });
afterEach(() => vi.unstubAllGlobals());

describe("the address where an invoice is paid", () => {
  it("is the payment page with the token the server signed, asked for as the signed-in person", async () => {
    answer(true, { token: "a+b" });
    expect(await invoicePayLink("inv-1")).toBe(LINK);
    const [url, init] = vi.mocked(fetch).mock.calls[0];
    expect(String(url)).toContain("invoice-pay-info?id=inv-1&mint=1");
    expect((init?.headers as Record<string, string>).Authorization).toBe("Bearer session");
  });

  it("is null, never an address without its token, when the server refuses or is unreachable", async () => {
    answer(false, { error: "Invoice not found" });
    expect(await invoicePayLink("inv-1")).toBeNull();
    answer(true, {});
    expect(await invoicePayLink("inv-1")).toBeNull();
    vi.stubGlobal("fetch", vi.fn(async () => { throw new Error("offline"); }));
    expect(await invoicePayLink("inv-1")).toBeNull();
  });

  it("copies it, and says which step failed", async () => {
    answer(true, { token: "a+b" });
    expect(await copyInvoicePayLink("inv-1")).toBe("copied");
    expect(writeText).toHaveBeenCalledWith(LINK);
    writeText.mockRejectedValueOnce(new Error("denied"));
    expect(await copyInvoicePayLink("inv-1")).toBe("blocked");
    answer(false, {});
    writeText.mockClear();
    expect(await copyInvoicePayLink("inv-1")).toBe("no-link");
    expect(writeText).not.toHaveBeenCalled();
  });

  it("hands the pending address to the clipboard at once where the browser accepts one", async () => {
    answer(true, { token: "a+b" });
    const write = vi.fn(async (items: { data: Record<string, Promise<Blob>> }[]) => { await items[0].data["text/plain"]; });
    vi.stubGlobal("ClipboardItem", class { constructor(public data: Record<string, Promise<Blob>>) {} });
    Object.defineProperty(navigator, "clipboard", { value: { writeText, write }, configurable: true });
    const pending = copyInvoicePayLink("inv-1");
    expect(write).toHaveBeenCalledTimes(1); // before the server answered
    expect(await pending).toBe("copied");
    expect(writeText).not.toHaveBeenCalled();
  });
});
