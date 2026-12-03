import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import Stripe from "https://esm.sh/stripe@18.5.0";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.57.2";
import { resolveStripeSecretKey } from "../_shared/stripeEnv.ts";
import { topupCurrencyMatches } from "../_shared/walletTopup.ts";
import { shadowRecordWalletTopup } from "../_shared/krepay/recordWallet.ts";


import { corsFor } from '../_shared/guard.ts';
const logStep = (step: string, details?: any) => {
  const detailsStr = details ? ` - ${JSON.stringify(details)}` : '';
  console.log(`[WALLET-TOPUP-CONFIRM] ${step}${detailsStr}`);
};

serve(async (req) => {
  const corsHeaders = corsFor(req);
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    logStep("Function started");

    const supabaseClient = createClient(
      Deno.env.get("SUPABASE_URL") ?? "",
      Deno.env.get("SUPABASE_ANON_KEY") ?? ""
    );

    const supabaseAdmin = createClient(
      Deno.env.get("SUPABASE_URL") ?? "",
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? ""
    );

    const authHeader = req.headers.get("Authorization");
    if (!authHeader) throw new Error("User not authenticated");
    const token = authHeader.replace("Bearer ", "");
    const { data: { user }, error: userError } = await supabaseClient.auth.getUser(token);

    if (userError || !user) {
      throw new Error("User not authenticated");
    }

    const { topupId } = await req.json();

    if (!topupId) throw new Error("Missing topup ID");

    // Get topup record
    const { data: topup, error: topupError } = await supabaseAdmin
      .from("wallet_topups")
      .select("*")
      .eq("id", topupId)
      .eq("user_id", user.id)
      .single();

    if (topupError || !topup) throw new Error("Top-up not found");
    if (topup.status === "completed") {
      return new Response(JSON.stringify({ success: true, message: "Already confirmed" }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // Verify payment with Stripe -- REQUIRED unconditionally before crediting.
    // Previously this block only ran when payment_gateway === "stripe" AND a
    // gateway_session_id was present, so any topup row with a different
    // gateway (e.g. "wipay", which wallet-topup/index.ts inserts as a
    // pending row before returning its "coming soon" error -- there is no
    // real non-Stripe payment path today) skipped verification entirely and
    // went straight to crediting wallet_credit with the row's own amount: a
    // zero-cost, unlimited (up to the $10,000 per-topup cap in
    // wallet-topup/index.ts) wallet-balance mint, reachable with no RLS
    // bypass at all. Also cross-checks the session's own metadata/amount
    // instead of trusting topup.amount, closing a second hole: reusing any
    // other unrelated *paid* Stripe session (same Stripe account, any
    // product) would otherwise have passed the payment_status check too.
    if (topup.payment_gateway !== "stripe" || !topup.gateway_session_id) {
      throw new Error("Payment could not be verified");
    }

    const stripe = new Stripe(resolveStripeSecretKey(), {
      apiVersion: "2025-08-27.basil",
    });

    const session = await stripe.checkout.sessions.retrieve(topup.gateway_session_id);

    if (session.payment_status !== "paid") {
      throw new Error("Payment not completed");
    }
    if (session.metadata?.type !== "wallet_topup" ||
        session.metadata?.topup_id !== topupId ||
        session.metadata?.user_id !== user.id) {
      throw new Error("Payment session does not match this top-up");
    }
    const expectedCents = Math.round(Number(topup.amount) * 100);
    if (session.amount_total !== expectedCents) {
      throw new Error("Payment amount does not match this top-up");
    }
    // The balance is in USD: a session or a top-up row in another currency would credit the same
    // number at face value (an exchange-rate arbitrage). Refuse and leave it for a person to settle.
    if (!topupCurrencyMatches(topup.currency, session.currency)) {
      logStep("REFUSED non-USD top-up", { topupId, topupCurrency: topup.currency, sessionCurrency: session.currency });
      throw new Error("This top-up was paid in a currency the wallet does not hold; contact support with this top-up id");
    }

    logStep("Payment verified", { sessionId: session.id, status: session.payment_status });

    // Update topup status — conditional so only ONE concurrent request wins
    const { data: claimed, error: claimError } = await supabaseAdmin
      .from("wallet_topups")
      .update({
        status: "completed",
        completed_at: new Date().toISOString(),
        gateway_payment_id: topup.gateway_session_id,
      })
      .eq("id", topupId)
      .neq("status", "completed")
      .select("id")
      .maybeSingle();

    if (claimError) throw claimError;
    if (!claimed) {
      return new Response(JSON.stringify({ success: true, message: "Already confirmed" }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // Atomic credit — no read-then-write race
    const { data: newBalance, error: creditError } = await supabaseAdmin
      .rpc("wallet_credit", { p_user_id: user.id, p_amount: topup.amount });

    if (creditError) {
      // The claim above made this top-up 'completed' before the credit: give it back so a retry can
      // still credit it, instead of leaving a paid top-up that is never credited and answers
      // "Already confirmed". If even that fails, say so in the logs.
      const { error: revertError } = await supabaseAdmin
        .from("wallet_topups")
        .update({ status: topup.status, completed_at: null, gateway_payment_id: null })
        .eq("id", topupId)
        .eq("status", "completed");
      if (revertError) {
        logStep("TOP-UP CLAIMED BUT NOT CREDITED", { topupId, userId: user.id, amount: topup.amount, message: revertError.message });
      }
      throw creditError;
    }

    // Record transaction
    await supabaseAdmin
      .from("transactions")
      .insert({
        user_id: user.id,
        type: "received",
        amount: topup.amount,
        description: `Wallet top-up via ${topup.payment_gateway}`,
      });

    // KrePay ledger, shadow mode (off unless KREPAY_LEDGER_MODE=shadow): mirrors a top-up that is already verified and credited.
    // It never throws and never changes the response (see _shared/krepay/recordWallet.ts).
    try {
      const shadow = await shadowRecordWalletTopup(supabaseAdmin, {
        topupId, userId: user.id, amountMinor: session.amount_total as number,
        providerRef: typeof session.payment_intent === "string" ? session.payment_intent : session.id,
      }, Deno.env.get("KREPAY_LEDGER_MODE"));
      if (shadow.status !== "off") logStep("KrePay ledger (shadow)", shadow);
    } catch (shadowErr) {
      logStep("WARNING: KrePay ledger (shadow) threw", { error: String(shadowErr) });
    }

    logStep("Top-up confirmed", { topupId, amount: topup.amount, newBalance });

    return new Response(JSON.stringify({
      success: true,
      newBalance,
      amount: topup.amount,
    }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
      status: 200,
    });
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error);
    logStep("ERROR", { message: errorMessage });
    return new Response(JSON.stringify({ error: errorMessage }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
      status: 500,
    });
  }
});
