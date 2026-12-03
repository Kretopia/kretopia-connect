import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.57.2";


import { corsFor } from '../_shared/guard.ts';
serve(async (req) => {
  const corsHeaders = corsFor(req);
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader?.startsWith("Bearer ")) {
      return new Response(JSON.stringify({ error: "Unauthorized" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const supabase = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_ANON_KEY")!,
      { global: { headers: { Authorization: authHeader } } },
    );
    const admin = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    );

    const token = authHeader.replace("Bearer ", "");
    const { data: claims } = await supabase.auth.getClaims(token);
    if (!claims?.claims) {
      return new Response(JSON.stringify({ error: "Unauthorized" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }
    const userId = claims.claims.sub as string;

    const { project_id, direct_call_id, room_name, room_url, guest_label } = await req.json();
    if (!room_name || !room_url) {
      return new Response(JSON.stringify({ error: "room_name and room_url required" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }
    if (!project_id && !direct_call_id) {
      return new Response(JSON.stringify({ error: "project_id or direct_call_id required" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // If project, verify caller is a member
    if (project_id) {
      const { data: hasAccess } = await admin.rpc("user_has_project_access", {
        project_id_param: project_id,
        user_id_param: userId,
      });
      if (!hasAccess) {
        return new Response(JSON.stringify({ error: "Forbidden" }), {
          status: 403,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
    } else if (direct_call_id) {
      const { data: callRow } = await admin
        .from("direct_calls")
        .select("id, caller_id, callee_id")
        .eq("id", direct_call_id)
        .maybeSingle();
      if (!callRow || (callRow.caller_id !== userId && callRow.callee_id !== userId)) {
        return new Response(JSON.stringify({ error: "Forbidden" }), {
          status: 403,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
    }

    const guestToken = crypto.randomUUID().replace(/-/g, "");
    const expires = new Date(Date.now() + 4 * 60 * 60 * 1000).toISOString(); // 4h

    const { error: insErr } = await admin.from("video_call_guest_tokens").insert({
      token: guestToken,
      room_name,
      room_url,
      project_id: project_id ?? null,
      direct_call_id: direct_call_id ?? null,
      created_by: userId,
      guest_label: guest_label ?? null,
      expires_at: expires,
    });
    if (insErr) throw insErr;

    return new Response(JSON.stringify({ token: guestToken, expires_at: expires }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
      status: 200,
    });
  } catch (e) {
    console.error("[create-video-guest-link]", e);
    return new Response(
      JSON.stringify({ error: e instanceof Error ? e.message : "Unknown error" }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } },
    );
  }
});
