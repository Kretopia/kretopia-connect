import { describe, expect, it } from "vitest";
import { formatCountdown, formatDaysLeft, memberNumber, validateAnswers } from "./candidate";

describe("countdown", () => {
  it("formats server seconds, never negative", () => {
    expect(formatCountdown(72 * 3600)).toBe("72h 00m 00s");
    expect(formatCountdown(3 * 3600 + 5 * 60 + 9)).toBe("3h 05m 09s");
    expect(formatCountdown(125)).toBe("2m 05s");
    expect(formatCountdown(-5)).toBe("0m 00s");
  });
  it("rounds days up so a running clock never says 0 days", () => {
    expect(formatDaysLeft(30 * 86400)).toBe("30 days left");
    expect(formatDaysLeft(86400 + 1)).toBe("2 days left");
    expect(formatDaysLeft(60)).toBe("1 day left");
    expect(formatDaysLeft(0)).toBe("Due now");
  });
  it("pads member numbers", () => { expect(memberNumber(7)).toBe("#007"); expect(memberNumber(500)).toBe("#500"); });
});

describe("validateAnswers mirrors the server's form check", () => {
  const ok = { discipline: "Photographer", based_in: "Canggu", availability: "part_time" };
  it("accepts a minimal good form", () => { expect(validateAnswers(ok, true)).toEqual({}); });
  it("needs consent", () => { expect(validateAnswers(ok, false).consent).toBeTruthy(); });
  it("bounds each field", () => {
    expect(validateAnswers({ ...ok, discipline: "x" }, true).discipline).toBeTruthy();
    expect(validateAnswers({ ...ok, based_in: " " }, true).based_in).toBeTruthy();
    expect(validateAnswers({ ...ok, availability: "always" }, true).availability).toBeTruthy();
    expect(validateAnswers({ ...ok, why: "x".repeat(501) }, true).why).toBeTruthy();
  });
  it("accepts only an https link", () => {
    expect(validateAnswers({ ...ok, work_link: "http://a.test" }, true).work_link).toBeTruthy();
    expect(validateAnswers({ ...ok, work_link: "javascript:alert(1)" }, true).work_link).toBeTruthy();
    expect(validateAnswers({ ...ok, work_link: "https://a.test/x" }, true)).toEqual({});
  });
});
