import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

// The QR renderer draws on a canvas jsdom does not have: a stand-in that exposes what it was asked to encode.
vi.mock("@/components/brand/KretopiaQRCode", () => ({ KretopiaQRCode: ({ data }: { data: string }) => <div data-testid="qr" data-payload={data} /> }));
vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast: vi.fn() }) }));

import { StageShareDialog } from "../StageShareDialog";
import { StageNoticeDialog } from "../StageNoticeDialog";
import { StageLayoutMenu } from "../StageLayoutMenu";
import { DEFAULT_STAGE_PREFS } from "@/lib/stageLayout";

describe("StageShareDialog (the Kretopia QR modal)", () => {
  it("shows a QR for the Stage's own link, in the branded modal", () => {
    render(<StageShareDialog open onOpenChange={() => {}} title="Night set" stageUrl="https://www.kretopia.com/circle?tab=stages&join=abc" awards={false} />);
    expect(screen.getByText("Share this Stage")).toBeInTheDocument();
    expect(screen.getByRole("img", { name: /Kretopia QR code for Night set/ })).toBeInTheDocument();
    expect(screen.getByTestId("qr")).toHaveAttribute("data-payload", "https://www.kretopia.com/circle?tab=stages&join=abc");
    expect(screen.getByRole("button", { name: /Download QR code/ })).toBeInTheDocument();
  });
  it("for the SEE Awards Stage it is the SEE Awards x Kretopia code and opens the awards page", () => {
    render(<StageShareDialog open onOpenChange={() => {}} title="Awards" stageUrl="https://www.kretopia.com/circle?join=abc" awards />);
    expect(screen.getByText("SEE Awards × Kretopia")).toBeInTheDocument();
    expect(screen.getByText(/Powered by Kretopia/)).toBeInTheDocument();
    expect(screen.getByRole("img", { name: /SEE Awards/ })).toBeInTheDocument();
    expect(screen.getByTestId("qr")).toHaveAttribute("data-payload", "https://www.kretopia.com/see-awards");
  });
  it("without a link there is nothing to scan and it says so", () => {
    render(<StageShareDialog open onOpenChange={() => {}} title="Night set" stageUrl={null} awards={false} />);
    expect(screen.queryByTestId("qr")).toBeNull();
    expect(screen.getByText(/no link to share yet/i)).toBeInTheDocument();
  });
});

describe("StageNoticeDialog", () => {
  const notices = [{ key: "a", title: "New host", description: "Ada is now hosting “Awards”." }, { key: "b", title: "Stage renamed", description: "x" }];
  it("shows the oldest notice, counts the rest, and dismisses by key", () => {
    const onDismiss = vi.fn();
    render(<StageNoticeDialog notices={notices} onDismiss={onDismiss} />);
    expect(screen.getByText("New host")).toBeInTheDocument();
    expect(screen.getByText("1 more to read")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Got it" }));
    expect(onDismiss).toHaveBeenCalledWith("a");
  });
  it("shows nothing when there is nothing to tell", () => {
    render(<StageNoticeDialog notices={[]} onDismiss={() => {}} />);
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});

describe("StageLayoutMenu", () => {
  it("offers layouts and tile sizes as radio choices and reports the choice", () => {
    const onChange = vi.fn();
    render(<StageLayoutMenu prefs={DEFAULT_STAGE_PREFS} onChange={onChange} />);
    fireEvent.click(screen.getByRole("button", { name: "View options" }));
    expect(screen.getByRole("radio", { name: /Auto/ })).toHaveAttribute("aria-checked", "true");
    fireEvent.click(screen.getByRole("radio", { name: /Spotlight/ }));
    expect(onChange).toHaveBeenCalledWith({ layout: "spotlight", density: "comfortable" });
    fireEvent.click(screen.getByRole("radio", { name: "Compact" }));
    expect(onChange).toHaveBeenLastCalledWith({ layout: "auto", density: "compact" });
  });
});
