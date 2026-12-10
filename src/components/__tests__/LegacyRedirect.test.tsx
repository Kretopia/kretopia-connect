import { render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { LegacyRedirect } from "../LegacyRedirect";
import { LEGACY_ROUTE_PATTERNS } from "@/lib/routes";

const Where = () => {
  const l = useLocation();
  return <p data-testid="where">{`${l.pathname}${l.search}${l.hash}`}</p>;
};

const at = (entry: string) =>
  render(
    <MemoryRouter initialEntries={[entry]}>
      <Routes>
        {LEGACY_ROUTE_PATTERNS.map((p) => <Route key={p} path={p} element={<LegacyRedirect />} />)}
        <Route path="/events" element={<Where />} />
        <Route path="/events/manage" element={<Where />} />
        <Route path="*" element={<Where />} />
      </Routes>
    </MemoryRouter>,
  );

describe("the mounted legacy redirector", () => {
  it.each([
    ["/desk/3f2b8c1e-aaaa-bbbb-cccc-1234567890ab?tab=finance#notes", "/studio/3f2b8c1e-aaaa-bbbb-cccc-1234567890ab?tab=finance#notes"],
    ["/thrivepay?topup=success&topup_id=t1", "/krepay?topup=success&topup_id=t1"],
    ["/circle/stage/s1?ticket=success&session_id=cs_test_1", "/stages/stage/s1?ticket=success&session_id=cs_test_1"],
    ["/circle/9b2e7c1a-1111-2222-3333-444455556666/chat", "/crew/9b2e7c1a-1111-2222-3333-444455556666/chat"],
    ["/meetup/manage", "/events/manage"],
    ["/events/backstage", "/stages/backstage"],
    ["/events/ev-1?ref=x", "/event/ev-1?ref=x"],
    ["/accounting", "/krepay?tab=earnings"],
  ])("%s lands on %s", (from, to) => {
    at(from);
    expect(screen.getByTestId("where")).toHaveTextContent(to);
  });

  it("leaves the live /events feature and /events/manage alone", () => {
    at("/events/manage");
    expect(screen.getByTestId("where")).toHaveTextContent("/events/manage");
  });
});
