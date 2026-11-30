// supabase/functions/join-sound-stage/index.ts  --  SELF-CONTAINED version for production (kretopia-app).
//
// Production's copy imports ../_shared/stageToken.ts and ../_shared/roomSessionLimits.ts, which do not exist there (404), so the function
// cannot start. This file needs only ../_shared/guard.ts (corsFor), which production already has. Replace the whole file with it.
//
// What it adds to production's current copy:
//   1. the two missing helpers, written inline (viewer token rule + session length);
//   2. a 10-hour session for the Stage titled as the SEE Awards (an 8-hour ceremony), 4 hours for every other Stage;
//   3. `title` in the select, so the rule can read the Stage's name.
// Nothing else changes: same auth (getClaims), same response, same participant bump.

import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.57.2";
import { corsFor } from "../_shared/guard.ts";

const DAILY_API = "https://api.daily.co/v1";

// ── Session length ───────────────────────────────────────────────────────────────────────────────────────────────────
const ROOM_SESSION_CEILING_SECONDS = 4 * 60 * 60; // 4 h: every Stage
const AWARDS_SESSION_SECONDS = 10 * 60 * 60; // 10 h: the SEE Awards Stage (17:00 to 01:00 Bali time)
const isAwardsStageTitle = (title: string | null | undefined): boolean => /\bsee\b.*\bawards?\b/i.test(title ?? "");
const stageSessionSeconds = (title: string | null | undefined): number =>
  isAwardsStageTitle(title) ? Math.max(ROOM_SESSION_CEILING_SECONDS, AWARDS_SESSION_SECONDS) : ROOM_SESSION_CEILING_SECONDS;

// ── Meeting-token properties ─────────────────────────────────────────────────────────────────────────────────────────
// A "viewer" is a large public audience member: they watch and listen and can send nothing. Daily enforces it on its side
// (`permissions.canSend: false`), and `hasPresence: false` keeps a big audience out of the participant list. The host is never a viewer.
interface StageTokenInput {
  roomName: string;
  userName: string;
  userId: string;
  exp: number;
  mode: string | null | undefined;
  isHost: boolean;
  viewer?: unknown;
}
function stageTokenProperties(i: StageTokenInput): Record<string, unknown> {
  const base = {
    room_name: i.roomName,
    user_name: i.userName || "Guest",
    user_id: i.userId,
    exp: i.exp,
    start_video_off: i.mode === "audio" || !i.isHost,
    start_audio_off: !i.isHost,
    is_owner: i.isHost,
  };
  if (i.viewer === true && !i.isHost) {
    return { ...base, start_video_off: true, start_audio_off: true, is_owner: false, permissions: { canSend: false, hasPresence: false } };
  }
  return base;
}

/**
 * Joiner-side: mint a meeting token for an in-progress Sound Stage.
 * Anyone authenticated can join a live, public Open Stage.
 */
serve(async (req) => {
  const corsHeaders = corsFor(req);
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  try {
    const DAILY_API_KEY = Deno.env.get("DAILY_API_KEY");
    if (!DAILY_API_KEY) throw new Error("DAILY_API_KEY not configured");

    const authHeader = req.headers.get("Authorization");
    if (!authHeader?.startsWith("Bearer ")) {
      return new Response(JSON.stringify({ error: "Unauthorized" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }
    const supabase = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, {
      global: { headers: { Authorization: authHeader } },
    });
    const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    const t = authHeader.replace("Bearer ", "");
    const { data: claims } = await supabase.auth.getClaims(t);
    if (!claims?.claims) {
      return new Response(JSON.stringify({ error: "Unauthorized" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }
    const userId = claims.claims.sub as string;

    const { stage_id, user_name, viewer } = await req.json();
    if (!stage_id) throw new Error("stage_id required");

    const { data: stage } = await admin
      .from("sound_stages")
      .select("id, host_user_id, room_name, room_url, is_live, format, participant_count, mode, title")
      .eq("id", stage_id)
      .maybeSingle();
    if (!stage || !stage.is_live) {
      return new Response(JSON.stringify({ error: "Stage not live" }), {
        status: 404,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // 4 h for any Stage, 10 h for the SEE Awards Stage.
    const exp = Math.floor(Date.now() / 1000) + stageSessionSeconds(stage.title);
    const isHost = stage.host_user_id === userId;
    const tokenRes = await fetch(`${DAILY_API}/meeting-tokens`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${DAILY_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        properties: stageTokenProperties({
          roomName: stage.room_name,
          userName: user_name,
          userId,
          exp,
          mode: stage.mode,
          isHost,
          viewer,
        }),
      }),
    });
    if (!tokenRes.ok) throw new Error(`Daily token failed: ${tokenRes.status}`);
    const { token: meetingToken } = await tokenRes.json();

    // Best-effort bump
    await admin
      .from("sound_stages")
      .update({ participant_count: (stage.participant_count ?? 0) + 1 })
      .eq("id", stage_id);

    return new Response(
      JSON.stringify({
        room_url: stage.room_url,
        room_name: stage.room_name,
        token: meetingToken,
      }),
      {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
        status: 200,
      },
    );
  } catch (e) {
    console.error("[join-sound-stage]", e);
    return new Response(
      JSON.stringify({
        error: e instanceof Error ? e.message : "Unknown error",
      }),
      {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      },
    );
  }
});
