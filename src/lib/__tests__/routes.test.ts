import { describe, expect, it } from "vitest";
import { LEGACY_REDIRECTS, LEGACY_ROUTE_PATTERNS, ROUTES, resolveLegacyPath, routePath } from "../routes";

const to = (p: string, s = "", h = "") => {
  const r = resolveLegacyPath(p, s, h);
  return r && `${r.pathname}${r.search}${r.hash}`;
};

describe("legacy redirects", () => {
  it.each([
    ["/desk", "/studio"],
    ["/desk/", "/studio"],
    ["/desk/projects", "/studio"],
    ["/desk/3f2b8c1e-aaaa-bbbb-cccc-1234567890ab", "/studio/3f2b8c1e-aaaa-bbbb-cccc-1234567890ab"],
    ["/desk/new-room", "/studio/new-room"],
    ["/desk/abc/crew", "/studio/abc/crew"],
    ["/desk/join/tok", "/studio/join/tok"],
    ["/desk/abc/thrive/generate", "/studio/abc/thrive/generate"],
    ["/thrivepay", "/krepay"],
    ["/thrivepay/anything", "/krepay/anything"],
    ["/wallet", "/krepay"],
    ["/purchases", "/krepay"],
    ["/accounting", "/krepay?tab=earnings"],
    ["/thrivemoney", "/krepay?tab=earnings"],
    ["/circle", "/stages"],
    ["/circle/speed", "/stages/speed"],
    ["/circle/speed/s1", "/stages/speed/s1"],
    ["/circle/speed/s1/recap", "/stages/speed/s1/recap"],
    ["/circle/stage/st1", "/stages/stage/st1"],
    ["/circle/9b2e7c1a-1111-2222-3333-444455556666", "/crew/9b2e7c1a-1111-2222-3333-444455556666"],
    ["/circle/9b2e7c1a-1111-2222-3333-444455556666/chat", "/crew/9b2e7c1a-1111-2222-3333-444455556666/chat"],
    ["/soundstages", "/stages"],
    ["/sound-stages", "/stages"],
    ["/agent", "/stages"],
    ["/thrive-ai", "/stages"],
    ["/events/backstage", "/stages/backstage"],
    ["/meetup", "/events"],
    ["/meetups", "/events"],
    ["/meetup/manage", "/events/manage"],
    ["/events/ev-123", "/event/ev-123"],
    ["/projects", "/studio"],
    ["/projects/new", "/studio/new-room"],
    ["/projects/p1", "/studio/p1"],
    ["/project/p1", "/studio/p1"],
    ["/gigs", "/opportunities"],
    ["/gigs/new", "/post-opportunity"],
    ["/gigs/g1", "/opportunity/g1"],
    ["/u/ada", "/ada"],
  ])("%s -> %s", (from, expected) => {
    expect(to(from)).toBe(expected);
  });

  it("keeps the query string and the hash, and lets the destination's own parameter win", () => {
    expect(to("/thrivepay", "?success=true", "")).toBe("/krepay?success=true");
    expect(to("/thrivepay", "?topup=success&topup_id=t1")).toBe("/krepay?topup=success&topup_id=t1");
    expect(to("/circle/stage/s1", "?ticket=success&session_id=cs_test_1")).toBe("/stages/stage/s1?ticket=success&session_id=cs_test_1");
    expect(to("/circle/stage/s1", "?invite=abc", "#chat")).toBe("/stages/stage/s1?invite=abc#chat");
    expect(to("/desk/p1", "?tab=finance")).toBe("/studio/p1?tab=finance");
    expect(to("/accounting", "?tab=payments")).toBe("/krepay?tab=earnings");
    expect(to("/circle", "?tab=match&join=abc")).toBe("/stages?tab=match&join=abc");
  });

  it("does not touch current paths", () => {
    for (const p of ["/studio", "/studio/x", "/krepay", "/stages", "/stages/stage/1", "/events", "/events/manage", "/event/e1", "/crew/1", "/profile", "/match", "/passport", "/scout"]) {
      expect(to(p), p).toBeNull();
    }
  });

  it("mounts a redirector on every old root and the matching splat", () => {
    for (const p of ["/desk", "/desk/*", "/thrivepay/*", "/circle/*", "/meetup/*", "/meetups", "/soundstages", "/events/:id", "/events/backstage"]) {
      expect(LEGACY_ROUTE_PATTERNS, p).toContain(p);
    }
    expect(LEGACY_ROUTE_PATTERNS).not.toContain("/events");
    expect(LEGACY_ROUTE_PATTERNS).not.toContain("/events/*");
  });
});

describe("route table snapshot", () => {
  it("is deliberate: changing a path is a decision, not an accident", () => {
    expect(ROUTES).toMatchInlineSnapshot(`
      {
        "clients": "/clients",
        "crew": "/crew",
        "crews": "/crews",
        "event": "/event",
        "events": "/events",
        "krepay": "/krepay",
        "kreto": "/kreto",
        "match": "/match",
        "messages": "/messages",
        "profile": "/profile",
        "representation": "/representation",
        "scout": "/scout",
        "stages": "/stages",
        "studio": "/studio",
        "talentManager": "/talent-manager",
      }
    `);
    expect(LEGACY_REDIRECTS.length).toBeGreaterThan(20);
  });
  it("builds id paths", () => {
    expect(routePath.studioProject("p1", "finance")).toBe("/studio/p1?tab=finance");
    expect(routePath.stage("s")).toBe("/stages/stage/s");
    expect(routePath.event("e")).toBe("/event/e");
    expect(routePath.crewChat("c")).toBe("/crew/c/chat");
    expect(routePath.groupChat("g")).toBe("/messages?group=g");
  });
});

describe("canonicalPath", () => {
  it("rewrites stored legacy links for comparison and leaves everything else alone", async () => {
    const { canonicalPath } = await import("../routes");
    expect(canonicalPath("/desk/p1?tab=finance")).toBe("/studio/p1?tab=finance");
    expect(canonicalPath("/circle")).toBe("/stages");
    expect(canonicalPath("/thrivepay?tab=payments")).toBe("/krepay?tab=payments");
    expect(canonicalPath("/studio/p1")).toBe("/studio/p1");
    expect(canonicalPath("https://www.kretopia.com/desk")).toBe("https://www.kretopia.com/desk");
    expect(canonicalPath("//evil.example/desk")).toBe("//evil.example/desk");
    expect(canonicalPath(null)).toBe("");
  });
});
