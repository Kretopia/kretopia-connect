import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { MemoryRouter } from "react-router-dom";

import { FeaturePageHeader } from "../FeaturePageHeader";

vi.mock("@/hooks/useReducedMotion", () => ({ useReducedMotion: () => true }));
vi.mock("../FeatureAITutorial", () => ({ FeatureAITutorial: () => <button type="button">How it works</button> }));

describe("FeaturePageHeader: the tutorial button's line", () => {
  it("keeps 'How it works' alone on its line and puts a header action on the row below", () => {
    const { container } = render(
      <MemoryRouter>
        <FeaturePageHeader eyebrow="Pay" title="Pay" subtitle="s" tutorial={{ featureKey: "k", label: "How", steps: [] }} preTitleAction={<button type="button">Create invoice</button>} />
      </MemoryRouter>,
    );
    const tutorialRow = container.querySelector('[data-testid="feature-header-stickers"]');
    const actionRow = container.querySelector('[data-testid="feature-header-actions"]');
    expect(tutorialRow?.children).toHaveLength(1);
    expect(tutorialRow).toContainElement(screen.getByRole("button", { name: "How it works" }));
    expect(tutorialRow).not.toContainElement(screen.getByRole("button", { name: "Create invoice" }));
    expect(actionRow).toContainElement(screen.getByRole("button", { name: "Create invoice" }));
    expect(tutorialRow?.parentElement).toBe(actionRow?.parentElement);
  });
});
