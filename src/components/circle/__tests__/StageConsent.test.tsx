import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const h = vi.hoisted(() => ({ rpc: vi.fn(), invoke: vi.fn(), update: vi.fn(), toast: vi.fn(), flag: true }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    rpc: (...a: unknown[]) => h.rpc(...a),
    functions: { invoke: (...a: unknown[]) => h.invoke(...a) },
    from: () => ({ update: (...a: unknown[]) => ({ eq: () => ({ select: () => ({ maybeSingle: () => h.update(...a) }) }) }) }),
  },
}));
vi.mock("@/lib/featureFlags", () => ({ isFeatureEnabled: () => h.flag }));
vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast: h.toast }) }));
vi.mock("@/hooks/useAuth", () => ({ useAuth: () => ({ user: { id: "u1" } }) }));

import { StageConsentCard } from "../StageConsentNotice";
import { StageResultLine } from "../StageResultLine";
import { StageReviewSwitch } from "../StageReviewSwitch";
import { ApplyToStageSheet } from "../ApplyToStageSheet";
import { ReleaseControl } from "../stageReview/ReleaseControl";
import { consentRequired, functionErrorMessage } from "@/lib/stageConsent";
import { AUDITION_CONSENT_VERSION } from "@/content/stageAuditionConsent";

const wrap = (ui: React.ReactElement) => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>{ui}</QueryClientProvider>);

beforeEach(() => { h.rpc.mockReset(); h.invoke.mockReset(); h.update.mockReset(); h.toast.mockReset(); h.flag = true; });

describe("consentRequired (client)", () => {
  it("needs the flag, a recorded stage and review switched on", () => {
    expect(consentRequired({ review_enabled: true, recording_enabled: true })).toBe(true);
    expect(consentRequired({ review_enabled: true, recording_enabled: false })).toBe(false);
    expect(consentRequired({ review_enabled: false, recording_enabled: true })).toBe(false);
    h.flag = false;
    expect(consentRequired({ review_enabled: true, recording_enabled: true })).toBe(false);
  });
});

describe("functionErrorMessage", () => {
  it("reads the sentence the function answered with", async () => {
    const e = { message: "Edge Function returned a non-2xx status code", context: new Response(JSON.stringify({ error: "Accept the notice first." }), { status: 409 }) };
    expect(await functionErrorMessage(e, "fallback")).toBe("Accept the notice first.");
  });
  it("never shows the generic transport message", async () => {
    expect(await functionErrorMessage({ message: "Edge Function returned a non-2xx status code" }, "Try again.")).toBe("Try again.");
  });
});

describe("StageConsentCard", () => {
  it("tells the candidate what happens, and keeps the button off until they tick", () => {
    wrap(<StageConsentCard stageId="s1" onAccepted={() => {}} />);
    expect(screen.getByText("This stage is recorded and reviewed")).toBeTruthy();
    expect(screen.getByText(/never see a score/)).toBeTruthy();
    expect((screen.getByRole("button", { name: "Accept and continue" }) as HTMLButtonElement).disabled).toBe(true);
  });
  it("records the acceptance with the wording version, then reports it", async () => {
    h.rpc.mockResolvedValue({ data: { stage_id: "s1", accepted_at: "2026-12-20T18:00:00Z" }, error: null });
    const onAccepted = vi.fn();
    wrap(<StageConsentCard stageId="s1" onAccepted={onAccepted} />);
    fireEvent.click(screen.getByRole("checkbox"));
    fireEvent.click(screen.getByRole("button", { name: "Accept and continue" }));
    await waitFor(() => expect(onAccepted).toHaveBeenCalledTimes(1));
    expect(h.rpc).toHaveBeenCalledWith("stage_audition_accept_consent", { p_stage: "s1", p_version: AUDITION_CONSENT_VERSION });
  });
  it("a failed save says so and does not report an acceptance", async () => {
    h.rpc.mockResolvedValue({ data: null, error: { code: "XX000", message: "boom" } });
    const onAccepted = vi.fn();
    wrap(<StageConsentCard stageId="s1" onAccepted={onAccepted} />);
    fireEvent.click(screen.getByRole("checkbox"));
    fireEvent.click(screen.getByRole("button", { name: "Accept and continue" }));
    expect((await screen.findByRole("alert")).textContent).toContain("Nothing changed");
    expect(onAccepted).not.toHaveBeenCalled();
  });
});

describe("ApplyToStageSheet with the recording notice", () => {
  const sheet = (consentNeeded: boolean) => wrap(<ApplyToStageSheet open onOpenChange={() => {}} stageId="s1" stageTitle="Scout night" consentNeeded={consentNeeded} onApplied={vi.fn()} />);
  const fill = () => fireEvent.change(screen.getByPlaceholderText(/I'm a vocalist/), { target: { value: "Hello" } });

  it("shows no notice on a stage that is not reviewed", () => {
    sheet(false);
    expect(screen.queryByTestId("stage-consent-notice")).toBeNull();
  });
  it("won't send the application until the notice is ticked", () => {
    sheet(true); fill();
    expect((screen.getByRole("button", { name: "Send application" }) as HTMLButtonElement).disabled).toBe(true);
  });
  it("saves the acceptance first, then applies", async () => {
    h.rpc.mockResolvedValue({ data: { stage_id: "s1", accepted_at: "x" }, error: null });
    h.invoke.mockResolvedValue({ data: {}, error: null });
    sheet(true); fill();
    fireEvent.click(screen.getByRole("checkbox"));
    fireEvent.click(screen.getByRole("button", { name: "Send application" }));
    await waitFor(() => expect(h.invoke).toHaveBeenCalledWith("apply-to-stage", expect.anything()));
    expect(h.rpc.mock.invocationCallOrder[0]).toBeLessThan(h.invoke.mock.invocationCallOrder[0]);
  });
  it("does NOT apply when the acceptance could not be saved, and says the application wasn't sent", async () => {
    h.rpc.mockResolvedValue({ data: null, error: { code: "XX000", message: "boom" } });
    sheet(true); fill();
    fireEvent.click(screen.getByRole("checkbox"));
    fireEvent.click(screen.getByRole("button", { name: "Send application" }));
    await waitFor(() => expect(h.toast).toHaveBeenCalled());
    expect(h.invoke).not.toHaveBeenCalled();
    expect(h.toast.mock.calls[0][0].description).toContain("wasn't sent");
  });
});

describe("StageResultLine", () => {
  it("shows only the label the host chose to share", async () => {
    h.rpc.mockResolvedValue({ data: { stage_id: "s1", result: "shortlisted", released_at: "2026-12-21T09:00:00Z" }, error: null });
    wrap(<StageResultLine stageId="s1" />);
    expect((await screen.findByTestId("stage-result-line")).textContent).toContain("Shortlisted");
  });
  it("shows nothing when nothing was shared", async () => {
    h.rpc.mockResolvedValue({ data: null, error: null });
    wrap(<StageResultLine stageId="s1" />);
    await waitFor(() => expect(h.rpc).toHaveBeenCalled());
    expect(screen.queryByTestId("stage-result-line")).toBeNull();
  });
  it("shows nothing when it can't be read: silence is not a verdict", async () => {
    h.rpc.mockResolvedValue({ data: null, error: { code: "PGRST202", message: "Could not find the function public.stage_audition_my_result" } });
    wrap(<StageResultLine stageId="s1" />);
    await waitFor(() => expect(h.rpc).toHaveBeenCalled());
    expect(screen.queryByTestId("stage-result-line")).toBeNull();
  });
});

describe("StageReviewSwitch", () => {
  it("only moves after the database confirmed", async () => {
    h.update.mockResolvedValue({ data: { id: "s1" }, error: null });
    const onChanged = vi.fn();
    wrap(<StageReviewSwitch stageId="s1" enabled={false} onChanged={onChanged} />);
    fireEvent.click(screen.getByRole("switch"));
    await waitFor(() => expect(onChanged).toHaveBeenCalledWith(true));
    expect(h.update).toHaveBeenCalledWith({ review_enabled: true });
  });
  it("a failed save leaves it where it was and says so", async () => {
    h.update.mockResolvedValue({ data: null, error: { code: "42703", message: "column review_enabled does not exist" } });
    const onChanged = vi.fn();
    wrap(<StageReviewSwitch stageId="s1" enabled={false} onChanged={onChanged} />);
    fireEvent.click(screen.getByRole("switch"));
    await waitFor(() => expect(h.toast).toHaveBeenCalled());
    expect(onChanged).not.toHaveBeenCalled();
    expect(h.toast.mock.calls[0][0].description).toContain("isn't switched on");
  });
  it("a row it may not change (not the host) is reported, not assumed saved", async () => {
    h.update.mockResolvedValue({ data: null, error: null });
    const onChanged = vi.fn();
    wrap(<StageReviewSwitch stageId="s1" enabled={false} onChanged={onChanged} />);
    fireEvent.click(screen.getByRole("switch"));
    await waitFor(() => expect(h.toast).toHaveBeenCalled());
    expect(onChanged).not.toHaveBeenCalled();
  });
});

describe("ReleaseControl", () => {
  const open = () => fireEvent.click(screen.getByRole("button", { name: /Share a result with this candidate/ }));
  it("offers nothing while the decision is undecided and nothing is shared", () => {
    wrap(<ReleaseControl row={{ turn_id: "t1", decision: "undecided", released_label: null, full_name: "Ann Lee", username: "ann" }} onRelease={async () => null} />);
    expect(screen.queryByTestId("release-control")).toBeNull();
  });
  it("shares the label that matches the decision, and says exactly what the candidate will see", async () => {
    const onRelease = vi.fn(async () => null);
    wrap(<ReleaseControl row={{ turn_id: "t1", decision: "pass", released_label: null, full_name: "Ann Lee", username: "ann" }} onRelease={onRelease} />);
    open();
    expect(screen.getByText(/sees only this one label/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Share “Not this time”/ }));
    await waitFor(() => expect(onRelease).toHaveBeenCalledWith("not_this_time"));
  });
  it("takes a shared result back", async () => {
    const onRelease = vi.fn(async () => null);
    wrap(<ReleaseControl row={{ turn_id: "t1", decision: "shortlist", released_label: "shortlisted", full_name: "Ann Lee", username: "ann" }} onRelease={onRelease} />);
    open();
    fireEvent.click(screen.getByRole("button", { name: /Take back “Shortlisted”/ }));
    await waitFor(() => expect(onRelease).toHaveBeenCalledWith(null));
  });
  it("shows a refusal and nothing else", async () => {
    wrap(<ReleaseControl row={{ turn_id: "t1", decision: "shortlist", released_label: null, full_name: "Ann Lee", username: "ann" }} onRelease={async () => "That result doesn't match your decision."} />);
    open();
    fireEvent.click(screen.getByRole("button", { name: /Share “Shortlisted”/ }));
    expect((await screen.findByRole("alert")).textContent).toContain("doesn't match");
  });
});
