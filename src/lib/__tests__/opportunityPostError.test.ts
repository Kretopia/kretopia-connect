import { describe, expect, it } from "vitest";
import { GENERIC_POST_FAILURE, postFailureMessage } from "@/lib/opportunityPostError";

describe("postFailureMessage", () => {
  it("passes the two posting-limit messages through, as the database words them", () => {
    const monthly = "Monthly opportunity posting limit reached (3/3). Upgrade to post more this month.";
    const active = "Active opportunity limit reached (5/5). Close an existing opportunity before publishing a new one.";
    expect(postFailureMessage({ message: monthly })).toBe(monthly);
    expect(postFailureMessage(new Error(active))).toBe(active);
  });

  it("keeps everything else generic: no SQL, no column, no policy name reaches the screen", () => {
    for (const e of [{ message: 'new row violates row-level security policy for table "opportunities"' }, new Error("permission denied for table opportunities"), "boom", null, undefined, { message: 42 }]) {
      expect(postFailureMessage(e)).toBe(GENERIC_POST_FAILURE);
    }
  });
});
