import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.4";
import { Resend } from "https://esm.sh/resend@4.0.0";
import { requireAdminOrCron, adminGuardCorsHeaders } from "../_shared/admin-guard.ts";
import { BULK_GATE_FLAG, bulkGateEnabled } from "../_shared/bulkEmailPolicy.ts";
import { DIRECT_BULK_NOT_READY, directBulkReady, sendDirectBulk } from "../_shared/bulkDirectSend.ts";
import { reviewedBroadcast } from "../_shared/broadcastReview.tsx";

let resendClient: Resend | null = null;
function getResend(): Resend {
  const key = Deno.env.get("RESEND_API_KEY");
  if (!key) throw new Error("Email service is not configured");
  if (!resendClient) resendClient = new Resend(key);
  return resendClient;
}


const baseUrl = 'https://www.kretopia.com';

const handler = async (req: Request): Promise<Response> => {
  const corsHeaders = adminGuardCorsHeaders(req);
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const guard = await requireAdminOrCron(req);
    if (!guard.ok) return guard.response;

    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const supabaseServiceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;


    // Parse custom email content from request body
    const body = await req.json().catch(() => ({}));

    // Count, test, then send to a confirmed number (the screen behind src/config/adminBroadcast.ts). Without an action: the older behaviour, below.
    if (body?.action !== undefined) {
      const answer = await reviewedBroadcast(createClient(supabaseUrl, supabaseServiceKey), body, {
        adminId: guard.userId,
        env: (key) => Deno.env.get(key),
        send: (mail) => getResend().emails.send(mail),
      });
      return new Response(JSON.stringify(answer.json), { status: answer.status, headers: { ...corsHeaders, "Content-Type": "application/json" } });
    }

    const {
      subject = '📢 Update from Kretopia',
      body: emailBody = '',
      ctaText = 'Visit Kretopia →',
      ctaUrl = baseUrl,
    } = body;

    if (!emailBody) {
      return new Response(
        JSON.stringify({ error: "Email body is required" }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const supabaseAdmin = createClient(supabaseUrl, supabaseServiceKey);

    // Off unless BULK_EMAIL_GATE is "on": then nobody who opted out, or was emailed too recently, gets this, and everyone gets an unsubscribe link.
    const gateOn = bulkGateEnabled(Deno.env.get(BULK_GATE_FLAG));
    if (gateOn && !(await directBulkReady(supabaseAdmin, 'broadcast'))) {
      return new Response(
        JSON.stringify({ error: DIRECT_BULK_NOT_READY }),
        { status: 503, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const { data: profiles, error: profilesError } = await supabaseAdmin
      .from('profiles')
      .select('user_id, full_name')
      .order('created_at', { ascending: false });

    if (profilesError) {
      throw new Error(`Failed to fetch profiles: ${profilesError.message}`);
    }

    console.log(`[send-broadcast-email] Found ${profiles?.length || 0} users to email`);

    let successCount = 0;
    let errorCount = 0;
    let skippedCount = 0;
    let stoppedReason: string | null = null;
    const errors: string[] = [];

    // Convert line breaks to HTML paragraphs
    const formatBody = (text: string) => {
      return text.split('\n').filter(line => line.trim()).map(line => 
        `<p style="font-size: 16px; line-height: 1.8; color: #e0e0e0; margin: 0 0 16px 0;">${line}</p>`
      ).join('');
    };

    for (const profile of profiles || []) {
      try {
        const { data: userData } = await supabaseAdmin.auth.admin.getUserById(profile.user_id);
        
        if (!userData?.user?.email) continue;

        const userName = profile.full_name || 'Creative';
        const email = userData.user.email;

        const emailHtml = (unsubscribeUrl?: string) => `
          <div style="font-family: 'Inter', Arial, sans-serif; max-width: 600px; margin: 0 auto; background: linear-gradient(135deg, #1a1a2e 0%, #16213e 100%); color: #ffffff; padding: 40px; border-radius: 16px;">
            <div style="text-align: center; margin-bottom: 30px;">
              <h1 style="color: #4338CA; font-size: 28px; margin: 0;">Kretopia</h1>
              <p style="color: #a0a0a0; font-size: 12px; margin-top: 4px;">Verified Credits · Real Gigs · Get Paid</p>
            </div>
            
            <p style="font-size: 18px; line-height: 1.6; margin-bottom: 20px;">Hi ${userName},</p>
            
            ${formatBody(emailBody)}
            
            <div style="text-align: center; margin: 30px 0;">
              <a href="${ctaUrl}" style="display: inline-block; padding: 16px 40px; background: linear-gradient(135deg, #4338CA, #6366f1); color: white; text-decoration: none; border-radius: 12px; font-weight: bold; font-size: 16px;">
                ${ctaText}
              </a>
            </div>
            
            <p style="margin-top: 30px; color: #a0a0a0;">
              — Ethan Auguste<br>
              <strong style="color: #4338CA;">Founder, Kretopia</strong>
            </p>
            
            <div style="border-top: 1px solid #333; margin-top: 30px; padding-top: 20px; text-align: center;">
              <p style="color: #666; font-size: 12px; margin: 0;">
                <a href="${baseUrl}/notification-settings" style="color: #4338CA; text-decoration: none;">Manage email preferences</a>${unsubscribeUrl ? ` · <a href="${unsubscribeUrl}" style="color: #4338CA; text-decoration: none;">Unsubscribe</a>` : ''}
              </p>
            </div>
          </div>
        `;

        const deliver = (unsubscribeUrl?: string) => getResend().emails.send({
          from: "Kretopia <noreply@kretopia.com>",
          to: [email],
          subject: subject,
          html: emailHtml(unsubscribeUrl),
          ...(unsubscribeUrl ? { headers: { "List-Unsubscribe": `<${unsubscribeUrl}>` } } : {}),
        });

        if (gateOn) {
          const result = await sendDirectBulk(supabaseAdmin, { template: 'broadcast', email }, async (url) => (await deliver(url)).error);
          if (result.outcome === 'stopped') { stoppedReason = result.reason; break; }
          if (result.outcome === 'skipped') { skippedCount++; continue; }
          if (result.outcome === 'sent') successCount++;
          else { errorCount++; errors.push(`${email}: ${result.reason}`); }
          await new Promise(resolve => setTimeout(resolve, 100));
          continue;
        }

        const { error: emailError } = await deliver();

        if (emailError) {
          console.error(`[send-broadcast-email] Failed to send:`, emailError);
          errorCount++;
          errors.push(`${email}: ${emailError.message}`);
        } else {
          successCount++;
        }

        await new Promise(resolve => setTimeout(resolve, 100));
      } catch (err: any) {
        console.error(`[send-broadcast-email] Error processing user ${profile.user_id}:`, err);
        errorCount++;
      }
    }

    console.log(`[send-broadcast-email] Complete! Success: ${successCount}, Errors: ${errorCount}`);

    return new Response(
      JSON.stringify({ 
        success: true, 
        sent: successCount, 
        failed: errorCount,
        total: profiles?.length || 0,
        errors: errors.slice(0, 10),
        ...(gateOn ? { skipped: skippedCount, stopped: stoppedReason } : {}),
      }),
      { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );

  } catch (error: any) {
    console.error("[send-broadcast-email] Error:", error);
    return new Response(
      JSON.stringify({ error: error.message }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
};

serve(handler);
