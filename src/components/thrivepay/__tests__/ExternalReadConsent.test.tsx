// P8: a receipt photo never leaves for an outside model provider without an explicit, per-use "Send to be read".
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";

const h = vi.hoisted(() => ({ invoke: vi.fn() }));
vi.mock("@/hooks/useAuth", () => ({ useAuth: () => ({ user: { id: "u1" } }) }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { functions: { invoke: (...a: unknown[]) => h.invoke(...a) }, from: vi.fn() } }));
vi.mock("@/lib/moneyStreak", () => ({ recordMoneyAction: vi.fn() }));
vi.mock("sonner", () => ({ toast: Object.assign(vi.fn(), { error: vi.fn(), success: vi.fn(), loading: vi.fn(), dismiss: vi.fn() }) }));

import { SnapReceiptFAB } from "../SnapReceiptFAB";
import { KrePayAIInsights } from "../KrePayAIInsights";
import { EXTERNAL_READ_CONSENT, externalReadLine } from "@/content/externalReadConsent";
import { EXTERNAL_READ_CONSENT as SERVER_CONSENT } from "../../../../supabase/functions/_shared/externalReadConsent";

beforeEach(() => {
  h.invoke.mockReset();
  // jsdom cannot decode an image: a stand-in that "loads" at once, and a canvas that hands back a tiny JPEG.
  class FakeImage { onload: (() => void) | null = null; width = 10; height = 10; set src(_v: string) { setTimeout(() => this.onload?.(), 0); } }
  vi.stubGlobal("Image", FakeImage);
  HTMLCanvasElement.prototype.getContext = (() => ({ drawImage: () => {} })) as never;
  HTMLCanvasElement.prototype.toDataURL = () => "data:image/jpeg;base64,AAAA";
  URL.createObjectURL = () => "blob:fake";
  URL.revokeObjectURL = () => {};
});

const pickReceipt = () => {
  const { container } = render(<SnapReceiptFAB mobileOnly />);
  const input = container.querySelector('input[type="file"]:not([capture])') as HTMLInputElement;
  fireEvent.change(input, { target: { files: [new File([new Uint8Array([1])], "r.jpg", { type: "image/jpeg" })] } });
};

describe("the receipt scanner asks every time", () => {
  it("says the photo goes to an outside AI model provider, and calls nothing until the person agrees", async () => {
    pickReceipt();
    const notice = await screen.findByTestId("external-read-consent");
    expect(notice.textContent).toContain(externalReadLine("receipt"));
    expect(notice.textContent).toMatch(/outside AI model provider/);
    expect(h.invoke).not.toHaveBeenCalled();
  });
  it("Cancel: nothing is sent and no review sheet opens", async () => {
    pickReceipt();
    fireEvent.click(await screen.findByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByTestId("external-read-consent")).toBeNull());
    expect(h.invoke).not.toHaveBeenCalled();
    expect(screen.queryByRole("dialog", { name: /Review/i })).toBeNull();
  });
  it("Send to be read: only then is the scanner called", async () => {
    h.invoke.mockResolvedValue({ data: { title: "Cafe", vendor: "Cafe", amount: 4.5, currency: "EUR", date: null, category: "food", tax_deductible: false, line_items: [], notes: "" }, error: null });
    pickReceipt();
    fireEvent.click(await screen.findByRole("button", { name: "Send to be read" }));
    await waitFor(() => expect(h.invoke).toHaveBeenCalledWith("scan-receipt", { body: { image_base64: "AAAA", consent: "per_use" } }));
  });
  it("names what Kreto could not read, so a default is never taken for something it read", async () => {
    h.invoke.mockResolvedValue({ data: { title: "Cafe", vendor: "Cafe", amount: null, currency: null, date: null, category: "food", tax_deductible: false, line_items: [], notes: "", uncertain: ["amount", "currency", "date"] }, error: null });
    pickReceipt();
    fireEvent.click(await screen.findByRole("button", { name: "Send to be read" }));
    expect(await screen.findByText(/Check before saving: amount, currency, date\./)).toBeInTheDocument();
  });
});

// A new call site that sends a document to a model must ask first: this fails until it does.
function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const f = path.join(dir, n);
    if (statSync(f).isDirectory()) return n === "__tests__" || n === "integrations" ? [] : sources(f);
    return /\.(ts|tsx)$/.test(n) && !/\.test\./.test(n) ? [f] : [];
  });
}
describe("every place that sends a receipt, a document or invoice text to a model asks first", () => {
  const callers = sources("src").filter((f) => /invoke\(\s*["'](scan-receipt|kreto-invoice-prefill)["']/.test(readFileSync(f, "utf8")));
  it("finds the known call sites", () => {
    expect(callers.map((f) => path.basename(f)).sort()).toEqual(["ExpenseForm.tsx", "KretoInvoicePrefillDialog.tsx", "SnapReceiptFAB.tsx"]);
  });
  for (const f of callers) {
    it(`${path.basename(f)} confirms before the request, and renders the notice`, () => {
      const src = readFileSync(f, "utf8");
      expect(src).toContain("useExternalReadConsent");
      expect(src).toContain("{consentDialog}");
      const calls = [...src.matchAll(/confirmExternalRead\("/g)].map((m) => m.index!);
      const invokes = [...src.matchAll(/invoke\(\s*["'](scan-receipt|kreto-invoice-prefill)["']/g)].map((m) => m.index!);
      expect(calls.length).toBeGreaterThan(0);
      // The server refuses a request that does not say the person confirmed it.
      expect(src).toContain("consent: EXTERNAL_READ_CONSENT");
      // The prefill dialog sends through one helper defined above its callers; the others invoke inline after the confirm.
      if (!/callModel/.test(src)) for (const i of invokes) expect(Math.min(...calls)).toBeLessThan(i);
    });
  }
});

describe("the confirmation marker", () => {
  it("is the same value on the client and on the server", () => {
    expect(EXTERNAL_READ_CONSENT).toBe(SERVER_CONSENT);
  });
});

describe("every place that sends the person's totals to be explained asks first", () => {
  const callers = sources("src").filter((f) => {
    const src = readFileSync(f, "utf8");
    return /invoke\(\s*["']krepay-ai-insights["']/.test(src) || /invoke\(\s*["']ai-finance["']/.test(src) && /action:\s*["']insights["']/.test(src);
  });
  it("finds the known call sites", () => {
    expect(callers.map((f) => path.basename(f)).sort()).toEqual(["AIFinanceInsights.tsx", "KrePayAIInsights.tsx"]);
  });
  for (const f of callers) {
    it(`${path.basename(f)} confirms before the request, sends the marker, and renders the notice`, () => {
      const src = readFileSync(f, "utf8");
      expect(src).toContain("useExternalReadConsent");
      expect(src).toContain("{consentDialog}");
      expect(src).toContain('confirmExternalRead("totals")');
      expect(src).toContain("consent: EXTERNAL_READ_CONSENT");
      expect(src.indexOf('confirmExternalRead("totals")')).toBeLessThan(src.indexOf("functions.invoke("));
    });
  }
  it("on screen: nothing is sent when the card opens or on Cancel; Send sends the totals once, with the marker", async () => {
    h.invoke.mockResolvedValue({ data: { summary: "Fine.", anomaly: null, nextAction: null, overdueInvoices: [], generatedAt: "2026-12-17T10:00:00Z" }, error: null });
    render(<KrePayAIInsights />);
    expect(h.invoke).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: /Explain my numbers/ }));
    expect((await screen.findByTestId("external-read-consent")).textContent).toContain("a summary of your totals, per currency");
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByTestId("external-read-consent")).toBeNull());
    expect(h.invoke).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: /Explain my numbers/ }));
    fireEvent.click(await screen.findByRole("button", { name: "Send to be read" }));
    await waitFor(() => expect(h.invoke).toHaveBeenCalledTimes(1));
    expect(h.invoke).toHaveBeenCalledWith("krepay-ai-insights", { body: { consent: EXTERNAL_READ_CONSENT } });
    expect(await screen.findByText("Fine.")).toBeInTheDocument();
  });
  it("KrePay's explanation no longer runs on its own when the page opens", () => {
    expect(readFileSync(path.resolve(__dirname, "../KrePayAIInsights.tsx"), "utf8")).not.toMatch(/useEffect\(/);
  });
});
