import { describe, expect, it } from "vitest";
import { summarizeCreditsTrust } from "../creditsTrust";

const c = (evidence: "verified" | "co_signed" | "pending" | "self_claimed" | "publicly_sourced") => ({ evidence });

describe("summarizeCreditsTrust", () => {
  it("counts each status separately and never turns a claim into proof", () => {
    const t = summarizeCreditsTrust([c("verified"), c("co_signed"), c("pending"), c("self_claimed"), c("publicly_sourced")], {});
    expect(t).toMatchObject({ total: 5, verified: 1, cosigned: 1, pending: 1, unconfirmed: 2, cosignedIsLowerBound: false, verifiedShare: 20 });
  });
  it("prefers the database totals over the loaded subset, and says co-signed is then a lower bound", () => {
    const t = summarizeCreditsTrust([c("co_signed"), c("verified")], { total: 30, confirmed: 9 });
    expect(t).toMatchObject({ total: 30, verified: 9, cosigned: 1, cosignedIsLowerBound: true, verifiedShare: 30 });
  });
  it("never reports more verified than credits", () => {
    expect(summarizeCreditsTrust([c("verified")], { total: 1, confirmed: 5 }).verified).toBe(1);
  });
  it("has no share for an empty record", () => {
    expect(summarizeCreditsTrust([], {})).toMatchObject({ total: 0, verified: 0, verifiedShare: null });
  });
});
