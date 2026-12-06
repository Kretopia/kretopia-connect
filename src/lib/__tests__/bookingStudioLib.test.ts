import { describe, expect, it, vi } from "vitest";
vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc: vi.fn(), from: vi.fn(), functions: { invoke: vi.fn() } } }));
import { describeStudioError, formatMinute, parseClock, parseIdr, WEEKDAYS } from "@/lib/booking/bookingStudioApi";
import { SERVICE_TEMPLATES, slugify, suggestDeposit } from "@/lib/booking/serviceTemplates";
import { checkProofFile, paidAtToIso } from "@/lib/booking/claimFile";
import { questionsFor } from "@/pages/ServiceBookingPage";

describe("studio errors", () => {
  it("turns database refusals into sentences and hides everything else", () => {
    expect(describeStudioError(new Error("booking: merchant_check_required"))).toMatch(/check your own account/i);
    expect(describeStudioError({ message: "booking: kind_cannot_change" })).toMatch(/new service/i);
    expect(describeStudioError("new row violates check constraint \"booking_deposit_le_price\"")).toMatch(/deposit/i);
    expect(describeStudioError(new Error('relation "booking_clients" does not exist'))).toBe("Something went wrong. Please try again.");
    expect(describeStudioError(undefined)).toBe("Something went wrong. Please try again.");
  });
});

describe("hours and money input", () => {
  it("reads 24-hour clock text", () => {
    expect(parseClock("09:30")).toBe(570);
    expect(parseClock("24:00")).toBe(1440);
    for (const bad of ["9", "25:00", "10:61", "ten", "24:01", ""]) expect(parseClock(bad)).toBeNull();
    expect(formatMinute(570)).toBe("09:30");
    expect(formatMinute(0)).toBe("00:00");
  });
  it("numbers days with Sunday as 0, matching the database", () => { expect(WEEKDAYS[0]).toBe("Sunday"); expect(WEEKDAYS[6]).toBe("Saturday"); });
  it("reads whole rupiah however it was typed", () => {
    expect(parseIdr("1.500.000")).toBe(1_500_000);
    expect(parseIdr("Rp 1,500,000")).toBe(1_500_000);
    for (const bad of ["", "0", "abc", "1".repeat(13)]) expect(parseIdr(bad)).toBeNull();
  });
});

describe("service templates", () => {
  it("are configuration the public page can read: valid keys, bounded size, unique ids", () => {
    expect(new Set(SERVICE_TEMPLATES.map((t) => t.id)).size).toBe(SERVICE_TEMPLATES.length);
    for (const t of SERVICE_TEMPLATES) {
      expect(JSON.stringify(t.questions).length).toBeLessThan(6000);   // the database limits a template to 8 KB
      expect(t.kind === "quote" ? t.questions.length > 0 : t.questions.length === 0).toBe(true);
      const read = questionsFor({ template: { questions: t.questions } } as never);
      if (t.kind === "quote") expect(read.map((q) => q.key)).toEqual(t.questions.map((q) => q.key));
    }
  });
  it("cover tattoo first and keep the other trades as templates only", () => {
    expect(SERVICE_TEMPLATES[0].vertical).toBe("tattoo");
    expect(new Set(SERVICE_TEMPLATES.map((t) => t.vertical))).toEqual(new Set(["tattoo", "hair_makeup", "photography"]));
  });
  it("make safe slugs and sensible deposits", () => {
    expect(slugify("Petit tatouage, été!")).toBe("petit-tatouage-ete");
    expect(slugify("!")).toBe("service");
    expect(suggestDeposit(1_500_000, 0.2)).toBe(300_000);
    expect(suggestDeposit(5_000, 0.2)).toBe(0);
    expect(suggestDeposit(0, 0.2)).toBe(0);
    expect(suggestDeposit(1_000_000, 0)).toBe(0);
  });
});

describe("proof of payment in the browser", () => {
  it("refuses what the server would refuse, with a plain message", () => {
    expect(checkProofFile({ type: "image/png", size: 1000 })).toBeNull();
    expect(checkProofFile({ type: "application/pdf", size: 1000 })).toMatch(/JPEG, PNG or WebP/);
    expect(checkProofFile({ type: "image/png", size: 0 })).toMatch(/empty/);
    expect(checkProofFile({ type: "image/jpeg", size: 4 * 1024 * 1024 + 1 })).toMatch(/4 MB/);
  });
  it("turns a local time into an instant, and refuses the future", () => {
    const now = new Date("2026-12-10T05:00:00Z");
    expect(paidAtToIso("2026-12-10T04:00", now)).toBe(new Date("2026-12-10T04:00").toISOString());
    expect(paidAtToIso("2026-12-12T04:00", now)).toBeNull();
    expect(paidAtToIso("", now)).toBeNull();
    expect(paidAtToIso("yesterday", now)).toBeNull();
  });
});
