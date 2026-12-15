import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";

const onboarding = vi.hoisted(() => ({ value: { isComplete: false, loading: false, onboardingPath: "/onboarding" } }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: { id: "u1" } }) }));
vi.mock("@/hooks/useOnboarding", () => ({ useOnboarding: () => onboarding.value }));
vi.mock("@/pages/Welcome", () => ({ default: () => <div>welcome</div> }));
vi.mock("../UnifiedHome", () => ({ default: () => <div>home</div> }));

import HomeEntry from "../HomeEntry";

const renderAt = () =>
  render(
    <MemoryRouter initialEntries={["/"]}>
      <Routes>
        <Route path="/" element={<HomeEntry />} />
        <Route path="/onboarding" element={<div>creator onboarding</div>} />
        <Route path="/company-onboarding" element={<div>company onboarding</div>} />
      </Routes>
    </MemoryRouter>,
  );

describe("HomeEntry sends unfinished onboarding to the right page", () => {
  it("a creator continues in creator onboarding", async () => {
    onboarding.value = { isComplete: false, loading: false, onboardingPath: "/onboarding" };
    renderAt();
    expect(await screen.findByText("creator onboarding")).toBeTruthy();
  });
  it("a company returning to home continues in company onboarding, not the creator flow", async () => {
    onboarding.value = { isComplete: false, loading: false, onboardingPath: "/company-onboarding" };
    renderAt();
    expect(await screen.findByText("company onboarding")).toBeTruthy();
    expect(screen.queryByText("creator onboarding")).toBeNull();
  });
  it("a finished account sees home", async () => {
    onboarding.value = { isComplete: true, loading: false, onboardingPath: "/company-onboarding" };
    renderAt();
    expect(await screen.findByText("home")).toBeTruthy();
  });
});
