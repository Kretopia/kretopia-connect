// Public endpoint — a guest books a slot on a creator's /@handle/book page.
// Validates the slot is inside an active booking window AND not colliding
// with an existing scheduled meeting, then creates a scheduled Daily room.
import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.57.2";
import { hasExplicitRecordingConsent } from "../_shared/recordingConsent.ts";
import { corsFor, safeError } from '../_shared/guard.ts';
import { publicPerimeter } from '../_shared/publicPerimeter.ts';
import { fitsAnyWindow } from '../_shared/windowTime.ts';
import { LOOKBACK_MS, overlapsExisting } from '../_shared/meetingOverlap.ts';


const DAILY_API = "https://api.daily.co/v1";

interface Body {
  handle?: string;
  owner_id?: string;
  start_iso: string; // ISO start time
  duration_minutes?: number;
  guest_name: string;
  guest_email: string;
  brief?: string;
  record_consent?: boolean; // guest agrees to recording + Kreto transcription
}

serve(async (req) => {
  const corsHeaders = corsFor(req);
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  try {
    try {
      await publicPerimeter(req, "book-meeting", 10);
    } catch (perimeterError) {
      return safeError(perimeterError, req);
    }
    const admin = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    );

    const body = (await req.json()) as Body;
    const name = (body.guest_name || "").trim().slice(0, 80);
    const email = (body.guest_email || "").trim().slice(0, 200);
    if (!name || !email || !body.start_iso) {
      return json(corsHeaders, { error: "Name, email, and slot are required" }, 400);
    }
    const start = new Date(body.start_iso);
    if (isNaN(start.getTime()) || start.getTime() < Date.now() - 60_000) {
      return json(corsHeaders, { error: "Pick a future slot" }, 400);
    }
    const dur = Math.min(Math.max(body.duration_minutes ?? 30, 10), 240);
    const end = new Date(start.getTime() + dur * 60_000);

    // Resolve owner
    let ownerId = body.owner_id ?? null;
    if (!ownerId && body.handle) {
      const clean = body.handle.replace(/^@/, "").toLowerCase();
      const { data } = await admin
        .from("public_profiles_safe")
        .select("user_id")
        .ilike("username", clean)
        .maybeSingle();
      ownerId = data?.user_id ?? null;
    }
    if (!ownerId) return json(corsHeaders, { error: "Creator not found" }, 404);

    // Owner must have bookings enabled
    const { data: prof } = await admin
      .from("profiles")
      .select("bookings_enabled, full_name")
      .eq("user_id", ownerId)
      .maybeSingle();
    if (!prof?.bookings_enabled) {
      return json(corsHeaders, { error: "Bookings are closed for this creator" }, 403);
    }

    // Validate the slot lies in an active window. Windows hold weekday and minutes on THEIR OWN time zone's clock (Bali is UTC+8), so the slot
    // is read on that clock, not on UTC.
    const { data: windows } = await admin
      .from("creator_booking_windows")
      .select("weekday, start_minute, end_minute, slot_minutes, timezone")
      .eq("user_id", ownerId)
      .eq("is_active", true);
    if (!fitsAnyWindow(start.getTime(), dur, windows || [])) return json(corsHeaders, { error: "Slot is outside availability" }, 409);

    // Overlap check vs the host's existing calls. A call's length is not stored, so it is read from its title or assumed (see meetingOverlap.ts);
    // a call that began up to 4 hours before can still be running when this one starts.
    const lo = new Date(start.getTime() - LOOKBACK_MS).toISOString();
    const { data: nearby } = await admin
      .from("meetings")
      .select("scheduled_for, title")
      .eq("host_id", ownerId)
      .gte("scheduled_for", lo)
      .lt("scheduled_for", end.toISOString());
    if (overlapsExisting(start.getTime(), dur, nearby || [])) {
      return json(corsHeaders, { error: "Slot just got taken — please pick another" }, 409);
    }

    // Create Daily room
    const DAILY_API_KEY = Deno.env.get("DAILY_API_KEY");
    if (!DAILY_API_KEY) throw new Error("DAILY_API_KEY not configured");
    const exp = Math.floor(end.getTime() / 1000) + 30 * 60;
    const roomName = `book-${crypto.randomUUID().replace(/-/g, "").slice(0, 24)}`;
    // Consent is explicit: only a boolean `true` records and transcribes (audit GA UX-04; a missing,
    // null or mistyped field used to count as agreement).
    const recordConsent = hasExplicitRecordingConsent(body.record_consent);
    const roomRes = await fetch(`${DAILY_API}/rooms`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${DAILY_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        name: roomName,
        privacy: "private",
        properties: {
          exp,
          max_participants: 6,
          enable_chat: true,
          enable_screenshare: true,
          enable_knocking: true,
          enable_prejoin_ui: false,
          ...(recordConsent
            ? { enable_recording: "cloud", enable_transcription_storage: true }
            : {}),
        },
      }),
    });
    if (!roomRes.ok) throw new Error(`Daily room: ${roomRes.status}`);
    const room = await roomRes.json();

    const title = `${name} ↔ ${prof?.full_name ?? "Creator"} — ${dur}m`;
    const meetingRow = {
        host_id: ownerId,
        // meetings_source_check only allows: studio | dm | profile | event | adhoc | circle
        source: "profile",

        title,
        room_name: roomName,
        room_url: room.url,
        scheduled_for: start.toISOString(),
        max_participants: 6,
        recording_enabled: recordConsent,
        transcript_enabled: recordConsent,
        knocking_enabled: true,
    };
    // scheduled_end feeds the database's no-overlap constraint. Before that migration is applied the column does not exist: insert without it.
    const insertMeeting = (row: Record<string, unknown>) => admin.from("meetings").insert(row).select("id, share_token").single();
    let { data: meeting, error: mErr } = await insertMeeting({ ...meetingRow, scheduled_end: end.toISOString() });
    if (mErr && ((mErr as { code?: string }).code === "42703" || (mErr as { code?: string }).code === "PGRST204")) ({ data: meeting, error: mErr } = await insertMeeting(meetingRow));
    if (mErr) {
      // Two guests can pass the check above at the same moment; the unique index (same start) or the no-overlap constraint refuses the second. Free its room and say so.
      if ((mErr as { code?: string }).code === "23505" || (mErr as { code?: string }).code === "23P01") {
        await fetch(`${DAILY_API}/rooms/${roomName}`, { method: "DELETE", headers: { Authorization: `Bearer ${DAILY_API_KEY}` } }).catch(() => undefined);
        return json(corsHeaders, { error: "Slot just got taken — please pick another" }, 409);
      }
      throw mErr;
    }

    const appUrl = Deno.env.get("APP_URL") || "https://www.kretopia.com";
    const shareUrl = `${appUrl}/meet/${meeting.id}?t=${meeting.share_token}`;

    // Notification to host
    try {
      const { error: notifyError } = await admin.from("notifications").insert({
        user_id: ownerId,
        type: "new_booking",
        title: `New booking: ${name}`,
        // notifications.message is NOT NULL and there is no `body` column: the
        // old `body:` key made this insert fail every time (swallowed below),
        // so hosts never saw a booking notification.
        message: `${start.toUTCString().slice(0, 22)} · ${dur}m${body.brief ? ` — ${body.brief.slice(0, 100)}` : ""}`,
        link: `/meet/${meeting.id}`,
        action_url: `/meet/${meeting.id}`,
        action_text: "Open booking",
        category: "general",
      });
      // supabase-js returns errors instead of throwing, so the catch below
      // alone could never see a failed insert.
      if (notifyError) console.warn("[book-meeting] host notification failed:", notifyError.message);
    } catch { /* ignore */ }

    return json(corsHeaders, {
      meeting_id: meeting.id,
      share_url: shareUrl,
      start_iso: start.toISOString(),
      duration_minutes: dur,
      host_name: prof?.full_name ?? null,
      // What was actually enabled, so a client never has to assume it (additive field).
      recording_enabled: recordConsent,
    });
  } catch (e) {
    console.error("[book-meeting]", e);
    return json(corsHeaders, { error: "Something went wrong" }, 500);
  }
});

function json(corsHeaders: Record<string, string>, body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}
