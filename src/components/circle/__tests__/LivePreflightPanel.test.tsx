import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { LivePreflightPanel, RecordingStatusBanner } from "../LivePreflightPanel";
import { INITIAL_RECORDING, evaluatePreflight } from "@/lib/liveReadiness";

const input = { mode: "audio" as const, micHeard: false, micPermission: "unknown" as const, cameraReady: false, online: true, recording: INITIAL_RECORDING, isAwards: false };

describe("LivePreflightPanel", () => {
  it("labels unknown as 'Not yet' and never as ready", () => {
    render(<LivePreflightPanel items={evaluatePreflight(input).items} />);
    const mic = screen.getByText("Microphone").closest("li")!;
    expect(mic.getAttribute("data-status")).toBe("unknown");
    expect(mic.textContent).toMatch(/Not yet/);
  });
  it("says recording is not on before the provider confirms", () => {
    render(<LivePreflightPanel items={evaluatePreflight(input).items} />);
    expect(screen.getByText("Recording").closest("li")!.textContent).toMatch(/Not recording/);
  });
});

describe("RecordingStatusBanner", () => {
  it("is silent while recording is confirmed", () => {
    const { container } = render(<RecordingStatusBanner phase="recording" error={null} />);
    expect(container).toBeEmptyDOMElement();
  });
  it("alerts on failure with the provider message", () => {
    render(<RecordingStatusBanner phase="failed" error="plan limit" />);
    expect(screen.getByRole("alert").textContent).toMatch(/Recording failed.*plan limit.*Nothing is being saved/);
  });
  it("is a polite status when simply not recording", () => {
    render(<RecordingStatusBanner phase="off" error={null} />);
    expect(screen.getByRole("status").textContent).toMatch(/Not recording/);
  });
});
