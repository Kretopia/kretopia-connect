import { describe, expect, it } from "vitest";
import { SERVED_TOOLS, draftClientReply, firstName, isUuid, summariseAttention } from "../../../supabase/functions/_shared/kretoBookingTools";
import { toolPolicy } from "../../../supabase/functions/_shared/kretoToolPolicy";

const P = "c3000000-0000-0000-0000-000000000001";
const detail = (over: Record<string, unknown> = {}) => ({
  project: { id: P, title: "Small piece", status: "QUOTED" },
  client: { name: "Dewi Sari", email: "dewi@example.test", phone: "+62 812 000 000", notes: "private note" },
  sessions: [{ status: "CONFIRMED", start_at: "2026-12-14T02:00:00Z", time_zone: "Asia/Makassar" }],
  quotes: [{ status: "superseded", amount_idr: 400000 }, { status: "sent", amount_idr: 500000, valid_until: "2026-12-20T00:00:00Z" }],
  requests: [{ kind: "deposit", status: "DUE", amount_idr: 150000, due_at: "2026-12-12T00:00:00Z" }],
  ...over,
});

describe("Kreto's booking tools", () => {
  it("serves only the two allowed tools; the money tools are never served and are locked by policy", () => {
    expect([...SERVED_TOOLS].sort()).toEqual(["booking_attention_summary", "booking_draft_client_reply"]);
    expect(SERVED_TOOLS.has("booking_confirm_payment")).toBe(false);
    expect(SERVED_TOOLS.has("booking_change_payment_details")).toBe(false);
    for (const name of ["booking_confirm_payment", "booking_change_payment_details"]) expect(toolPolicy(name).floor).toBe("locked");
    for (const name of SERVED_TOOLS) expect(toolPolicy(name).floor).toBe("safe_auto");
  });
  it("names a client by first name only", () => {
    expect(firstName("Dewi Sari")).toBe("Dewi");
    expect(firstName("  ")).toBe("there");
    expect(firstName(undefined)).toBe("there");
    expect(firstName("Ni Luh <script>")).toBe("Ni");
  });
  it("summarises the inbox with counts and first names, never contact details", () => {
    const s = summariseAttention({
      claims: [{ project_id: P, title: "Small piece", client_name: "Dewi Sari", reference: "RRN-1", email: "x@example.test" }],
      enquiries: [{ project_id: P, title: "Sleeve", client_name: "Komang" }, { project_id: P, title: "Leg", client_name: "Putu A" }],
      upcoming: [], awaiting_client: [], exceptions: [], to_close: [],
    });
    expect(s.counts).toMatchObject({ payment_to_check: 1, enquiry: 2, upcoming: 0 });
    expect(s.text).toBe("You have 1 payment to check, 2 enquiries to answer.");
    expect(s.items[0]).toEqual({ kind: "payment_to_check", project_id: P, title: "Small piece", client: "Dewi" });
    expect(JSON.stringify(s)).not.toMatch(/example\.test|RRN-1|Sari/);
  });
  it("says so when nothing needs attention, and tolerates bad input", () => {
    expect(summariseAttention({}).text).toBe("Nothing needs your attention right now.");
    expect(summariseAttention(null).text).toBe("Nothing needs your attention right now.");
    expect(summariseAttention({ claims: "nope", enquiries: [null, 5] }).counts.payment_to_check).toBe(0);
  });
  it("caps the listed items at five", () => {
    const many = Array.from({ length: 9 }, (_, i) => ({ project_id: P, title: `T${i}`, client_name: "A" }));
    expect(summariseAttention({ enquiries: many }).items).toHaveLength(5);
  });
  it("drafts each reply from the booking, addressed by first name, with no contact details", () => {
    for (const intent of ["quote_followup", "payment_reminder", "reschedule"] as const) {
      const r = draftClientReply(detail(), intent);
      expect(r).toMatchObject({ ok: true, intent, to: "Dewi" });
      if (r.ok) {
        expect(r.body.startsWith("Hi Dewi,")).toBe(true);
        expect(r.note).toBe("This is a draft. Nothing was sent.");
        expect(JSON.stringify(r)).not.toMatch(/example\.test|\+62|private note/);
        expect(JSON.stringify(r)).not.toMatch(/\bAI\b|assistant|model/i);
      }
    }
    const q = draftClientReply(detail(), "quote_followup");
    if (q.ok) expect(q.body).toContain("Rp 500.000");
    const rs = draftClientReply(detail(), "reschedule");
    if (rs.ok) expect(rs.body).toContain("14 December");
  });
  it("refuses a draft the booking cannot support", () => {
    expect(draftClientReply(detail({ quotes: [{ status: "accepted" }] }), "quote_followup")).toEqual({ ok: false, reason: "no_open_quote" });
    expect(draftClientReply(detail({ requests: [{ status: "MERCHANT_CONFIRMED" }] }), "payment_reminder")).toEqual({ ok: false, reason: "no_open_payment" });
    expect(draftClientReply(detail({ sessions: [{ status: "ATTENDED" }] }), "reschedule")).toEqual({ ok: false, reason: "no_session" });
    expect(draftClientReply(detail(), "send_money")).toEqual({ ok: false, reason: "bad_intent" });
    expect(draftClientReply(null, "reschedule")).toEqual({ ok: false, reason: "not_found" });
  });
  it("checks ids", () => { expect(isUuid(P)).toBe(true); expect(isUuid("x")).toBe(false); expect(isUuid(5)).toBe(false); });
});
