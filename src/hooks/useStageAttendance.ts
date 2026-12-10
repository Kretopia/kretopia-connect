import { useEffect } from "react";
import { supabase } from "@/integrations/supabase/client";

const HEARTBEAT_MS = 30_000;

/**
 * Records that this signed-in user is in a live Sound Stage: one "join", a heartbeat every 30 s and a "leave".
 * It is our own record of who was there (the provider's presence does not list a large watch-only audience).
 *
 * Fail-safe by design: the functions may not exist on a backend yet, and a failure here must never touch the live room,
 * so every error is swallowed and tracking simply stays off. Nothing here is shown to the user.
 */
export function useStageAttendance(opts: { stageId: string | null; active: boolean; role: "host" | "speaker" | "audience" | "viewer" }) {
  const { stageId, active, role } = opts;
  useEffect(() => {
    if (!stageId || !active) return;
    let attendanceId: string | null = null;
    let stopped = false;
    let timer: ReturnType<typeof setInterval> | null = null;
    // The generated types do not know these functions on every backend, hence the loose client.
    const client = supabase as unknown as { rpc?: (fn: string, args: Record<string, unknown>) => Promise<{ data: unknown; error: unknown }> };
    if (typeof client.rpc !== "function") return;
    const rpc = (fn: string, args: Record<string, unknown>) => client.rpc!(fn, args);

    const ping = (left: boolean) => {
      if (!attendanceId) return;
      try { void Promise.resolve(rpc("stage_attendance_ping", { p_id: attendanceId, p_left: left })).catch(() => undefined); } catch { /* ignore */ }
    };
    const onHide = () => ping(true);

    void (async () => {
      try {
        const { data, error } = await rpc("stage_attendance_join", { p_stage_id: stageId, p_role: role });
        if (error || typeof data !== "string" || stopped) return;
        attendanceId = data;
        timer = setInterval(() => ping(false), HEARTBEAT_MS);
        window.addEventListener("pagehide", onHide);
      } catch {
        /* tracking stays off */
      }
    })();

    return () => {
      stopped = true;
      if (timer) clearInterval(timer);
      window.removeEventListener("pagehide", onHide);
      ping(true);
    };
  }, [stageId, active, role]);
}
