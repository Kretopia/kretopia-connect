import { describe, expect, it } from "vitest";
import { stageTokenProperties } from "../../../supabase/functions/_shared/stageToken";

const base = { roomName: "room-1", userName: "Ada", userId: "u1", exp: 1_900_000_000, mode: "video" as const };

describe("stageTokenProperties", () => {
  it("a viewer can send nothing (enforced by the token, not by the page) and is not in the participant list", () => {
    const t = stageTokenProperties({ ...base, isHost: false, viewer: true });
    expect(t).toMatchObject({ permissions: { canSend: false, hasPresence: false }, start_audio_off: true, start_video_off: true, is_owner: false });
  });
  it("the host is never made a viewer, even if the request says so", () => {
    const t = stageTokenProperties({ ...base, isHost: true, viewer: true });
    expect(t).not.toHaveProperty("permissions");
    expect(t).toMatchObject({ is_owner: true, start_audio_off: false });
  });
  it("only an explicit true asks for viewer mode: an ordinary audience member keeps today's token (muted, promotable)", () => {
    for (const viewer of [undefined, false, "true", 1, null]) {
      const t = stageTokenProperties({ ...base, isHost: false, viewer });
      expect(t).not.toHaveProperty("permissions");
      expect(t).toMatchObject({ start_audio_off: true, start_video_off: true, is_owner: false });
    }
  });
  it("audio stages start the host's camera off; the rest of the token is unchanged", () => {
    expect(stageTokenProperties({ ...base, mode: "audio", isHost: true })).toMatchObject({ start_video_off: true, start_audio_off: false });
    expect(stageTokenProperties({ ...base, isHost: true })).toMatchObject({ room_name: "room-1", user_name: "Ada", user_id: "u1", exp: 1_900_000_000, start_video_off: false });
    expect(stageTokenProperties({ ...base, userName: "", isHost: false }).user_name).toBe("Guest");
  });
});
