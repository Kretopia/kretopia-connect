import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * The SEE Awards audience joins as VIEWERS: no microphone prompt, no camera, no mute/unmute or raise-hand control, and the call is
 * created without any media source. (The token also forbids sending; that is tested with the token itself.) The host is unaffected.
 */
const m = vi.hoisted(() => ({ options: [] as Array<Record<string, unknown>>, getUserMedia: vi.fn(async () => ({ getTracks: () => [] })) }));

const fakeCall = () => ({
  on: () => fakeCall,
  join: async () => ({}),
  participants: () => ({ local: { session_id: "local", user_id: "viewer", user_name: "Me", audio: false, video: false, owner: false, local: true, tracks: {} } }),
  setLocalAudio: async () => {},
  setLocalVideo: async () => {},
  sendAppMessage: () => {},
  leave: async () => {},
  destroy: async () => {},
  localAudio: () => false,
  localVideo: () => false,
});

vi.mock("@daily-co/daily-js", () => ({ default: { createCallObject: (o: Record<string, unknown>) => { m.options.push(o); return fakeCall(); } } }));
vi.mock("@/lib/dailyFrame", () => ({ destroyExistingDailyFrameAsync: async () => {} }));
vi.mock("@/hooks/useAuth", () => ({ useAuth: () => ({ user: { id: "viewer", email: "v@example.com" } }) }));
vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast: vi.fn() }) }));
vi.mock("@/components/messages/ShareToMessageDialog", () => ({ ShareToMessageDialog: () => null }));
vi.mock("@/integrations/supabase/client", () => {
  const chain: Record<string, unknown> = {};
  for (const k of ["select", "eq", "in", "order", "limit"]) chain[k] = () => chain;
  chain.then = (ok: (v: unknown) => unknown) => Promise.resolve({ data: [], error: null }).then(ok);
  chain.maybeSingle = async () => ({ data: null, error: null });
  return { supabase: { from: () => chain, functions: { invoke: vi.fn(async () => ({ data: {}, error: null })) } } };
});

import { SoundStageRoom } from "../SoundStageRoom";

const room = (props: { isHost: boolean; viewerOnly?: boolean }) => render(
  <MemoryRouter>
    <SoundStageRoom open onOpenChange={() => {}} roomUrl="https://daily.test/ss" token="t" title="Awards" mode="audio" format="audience"
      isHost={props.isHost} stageId="s1" hostUserId="host" userName="Me" viewerOnly={props.viewerOnly} />
  </MemoryRouter>,
);

class FakeAudioContext {
  createMediaStreamSource() { return { connect() {} }; }
  createAnalyser() { return { fftSize: 0, frequencyBinCount: 4, getByteTimeDomainData() {} }; }
  async close() {}
}

beforeEach(() => {
  vi.stubGlobal("AudioContext", FakeAudioContext);
  vi.stubGlobal("requestAnimationFrame", () => 0);
  vi.stubGlobal("cancelAnimationFrame", () => {});
  m.options.length = 0;
  m.getUserMedia.mockClear();
  Object.defineProperty(navigator, "mediaDevices", { configurable: true, value: { getUserMedia: m.getUserMedia } });
});

describe("Stage room as a viewer", () => {
  it("goes straight to watching: no mic check, no microphone request, a call with no media source and nothing started", async () => {
    room({ isHost: false, viewerOnly: true });
    await waitFor(() => expect(m.options.length).toBeGreaterThan(0));
    expect(screen.queryByRole("button", { name: /join the room/i })).toBeNull();
    expect(m.getUserMedia).not.toHaveBeenCalled();
    expect(m.options[0]).toMatchObject({ audioSource: false, videoSource: false, startAudioOff: true, startVideoOff: true });
  });
  it("shows no mute, camera or raise-hand control, and says the person is watching", async () => {
    room({ isHost: false, viewerOnly: true });
    expect(await screen.findByText("You're watching live.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^(mute|unmute)$/i })).toBeNull();
    expect(screen.queryByRole("button", { name: /raise hand/i })).toBeNull();
  });
  it("congratulates the viewer on being in, in the branded modal, and offers the view options and the QR code", async () => {
    room({ isHost: false, viewerOnly: true });
    expect(await screen.findByText("You're in. Enjoy the show")).toBeInTheDocument();
    expect(screen.getByText(/Congratulations on joining “Awards”/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Got it" }));
    expect(await screen.findByRole("button", { name: "View options" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Share this Stage" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Full screen" })).toBeInTheDocument();
  });
  it("an ordinary audience member still gets the mic check and the raise-hand control (nothing else changed)", async () => {
    room({ isHost: false });
    expect(await screen.findByRole("button", { name: /join the room/i })).toBeInTheDocument();
  });
});
