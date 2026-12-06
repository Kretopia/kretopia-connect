import { describe, expect, it } from "vitest";
import { MAX_STUDIO_BODY_BYTES, cleanAccountNumber, cleanLine, parseStudioRequest } from "../../../supabase/functions/_shared/bookingStudio";

const CLAIM = "c2000000-0000-0000-0000-000000000001";
const img = { mime: "image/png", data: "A".repeat(64) };
const dest = (over: Record<string, unknown> = {}) => parseStudioRequest({ action: "set_payment_destination", merchant_name: "Nara Ink", bank_name: "Bank Test", account_name: "Nara Ink", account_number: "0000 1111 2222", ...over });

describe("professional's booking requests", () => {
  it("cleans one-line text and account numbers", () => {
    expect(cleanLine("  Nara \n Ink\t", 40)).toBe("Nara Ink");
    expect(cleanLine("", 40)).toBeNull(); expect(cleanLine("x".repeat(41), 40)).toBeNull(); expect(cleanLine(5, 40)).toBeNull();
    expect(cleanAccountNumber(" 0000  1111 ")).toBe("0000 1111");
    for (const bad of ["12", "abcd1234", "1234-5678", "1".repeat(33), null]) expect(cleanAccountNumber(bad)).toBeNull();
  });

  it("accepts bank details, a QRIS image, or both, and nothing less", () => {
    expect(dest()).toMatchObject({ ok: true, request: { merchantName: "Nara Ink", bankName: "Bank Test", accountNumber: "0000 1111 2222", qris: null } });
    expect(dest({ bank_name: undefined, account_name: undefined, account_number: undefined, qris: img })).toMatchObject({ ok: true, request: { bankName: null, qris: { mime: "image/png" } } });
    expect(dest({ qris: img })).toMatchObject({ ok: true });
    expect(dest({ bank_name: undefined, account_name: undefined, account_number: undefined })).toMatchObject({ ok: false });
  });
  it("a half-filled bank account is refused, so clients are never shown a partial one", () => {
    expect(dest({ account_number: undefined })).toMatchObject({ ok: false });
    expect(dest({ account_name: "" })).toMatchObject({ ok: false });
    expect(dest({ account_number: "12ab" })).toMatchObject({ ok: false });
  });
  it("keeping the current QRIS image is an explicit choice and never beats a new upload", () => {
    expect(dest({ keep_qris: true })).toMatchObject({ ok: true, request: { keepQris: true } });
    expect(dest({ keep_qris: true, qris: img })).toMatchObject({ ok: true, request: { keepQris: false } });
    expect(dest({ bank_name: undefined, account_name: undefined, account_number: undefined, keep_qris: true })).toMatchObject({ ok: true });
  });
  it("needs a merchant name and a sane image field", () => {
    expect(dest({ merchant_name: "  " })).toMatchObject({ ok: false });
    expect(dest({ qris: { mime: 5, data: img.data } })).toMatchObject({ ok: false });
    expect(dest({ qris: { mime: "image/png", data: "A".repeat(MAX_STUDIO_BODY_BYTES + 1) } })).toMatchObject({ ok: false });
  });
  it("opens a proof only by a real claim id, and previews the QRIS with no input", () => {
    expect(parseStudioRequest({ action: "proof_link", claim_id: CLAIM })).toMatchObject({ ok: true, request: { action: "proof_link", claimId: CLAIM } });
    expect(parseStudioRequest({ action: "proof_link", claim_id: "../x" })).toMatchObject({ ok: false });
    expect(parseStudioRequest({ action: "proof_link", path: "owner/file.jpg" })).toMatchObject({ ok: false });
    expect(parseStudioRequest({ action: "qris_preview" })).toMatchObject({ ok: true });
  });
  it("never takes an owner id from the body (the caller is read from the session)", () => {
    const p = parseStudioRequest({ action: "set_payment_destination", owner_id: "someone-else", merchant_name: "X", bank_name: "B", account_name: "N", account_number: "12345678" });
    expect(p).toMatchObject({ ok: true });
    expect(JSON.stringify(p)).not.toContain("someone-else");
  });
  it("refuses unknown actions and non-objects", () => {
    for (const bad of [null, [], "x", 5, { action: "delete_everything" }, {}]) expect(parseStudioRequest(bad)).toMatchObject({ ok: false });
  });
});
