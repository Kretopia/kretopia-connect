import { describe, expect, it } from "vitest";
import { pickFeaturedEvent } from "../featuredEvent";

const at = (d: string) => `${d}T18:00:00Z`;
const ev = (id: string, start: string, extra: object = {}) => ({ id, start_time: at(start), ...extra });
const live = () => false;

describe("pickFeaturedEvent", () => {
  it("is null when there is nothing to feature", () => {
    expect(pickFeaturedEvent([], live)).toBeNull();
    expect(pickFeaturedEvent([ev("a", "2026-12-05", { status: "cancelled" })], live)).toBeNull();
    expect(pickFeaturedEvent([ev("a", "2026-12-05")], () => true)).toBeNull();
  });
  it("takes the soonest open event", () => {
    expect(pickFeaturedEvent([ev("late", "2026-12-20"), ev("soon", "2026-12-05")], live)?.id).toBe("soon");
  });
  it("skips a full event", () => {
    expect(pickFeaturedEvent([ev("full", "2026-12-05", { max_participants: 10, participant_count: 10 }), ev("open", "2026-12-06")], live)?.id).toBe("open");
  });
  it("prefers a cover only within a week of the next event", () => {
    const events = [ev("plain", "2026-12-05"), ev("covered", "2026-12-08", { cover_image_url: "https://x/y.jpg" }), ev("far", "2027-02-01", { cover_image_url: "https://x/z.jpg" })];
    expect(pickFeaturedEvent(events, live)?.id).toBe("covered");
    expect(pickFeaturedEvent([ev("plain", "2026-12-05"), ev("far", "2027-02-01", { cover_image_url: "https://x/z.jpg" })], live)?.id).toBe("plain");
  });
});
