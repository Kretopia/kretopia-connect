import { describe, expect, it, beforeEach } from "vitest";
import { clearPendingKretoOpen, PENDING_MAX_AGE_MS, takePendingKretoOpen } from "../kretoOpenQueue";

const ask = (detail: object) => window.dispatchEvent(new CustomEvent("thrive-copilot:open", { detail }));

describe("Kreto open queue", () => {
  beforeEach(() => clearPendingKretoOpen());

  it("keeps a request made before the assistant mounted and hands it over exactly once", () => {
    ask({ prompt: "Pitch a senior full-stack software engineer." });
    expect(takePendingKretoOpen()).toEqual({ prompt: "Pitch a senior full-stack software engineer." });
    expect(takePendingKretoOpen()).toBeNull();
  });

  it("keeps only the latest request", () => {
    ask({ prompt: "first" });
    ask({ prompt: "Find a UX designer for my project." });
    expect(takePendingKretoOpen()?.prompt).toBe("Find a UX designer for my project.");
  });

  it("a bare open (the mascot) is a request too", () => {
    ask({});
    expect(takePendingKretoOpen()).toEqual({});
  });

  it("is cleared once the assistant handled it live", () => {
    ask({ prompt: "Help me find a creative collaborator." });
    clearPendingKretoOpen();
    expect(takePendingKretoOpen()).toBeNull();
  });

  it("drops a request the person has moved on from", () => {
    ask({ prompt: "old" });
    expect(takePendingKretoOpen(Date.now() + PENDING_MAX_AGE_MS + 1000)).toBeNull();
  });
});
