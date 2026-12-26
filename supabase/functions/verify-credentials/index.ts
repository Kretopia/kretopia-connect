import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { GEMINI_FLASH } from "../_shared/aiModels.ts";
import { checkAiFeatureRateLimit } from "../_shared/aiRateLimit.ts";


import { corsFor, safeError } from '../_shared/guard.ts';
import { publicPerimeter } from '../_shared/publicPerimeter.ts';
interface VerifiedCredential {
  type: 'award' | 'credit' | 'certification' | 'social' | 'streams' | 'press';
  source: string;
  title: string;
  value?: string;
  verified: boolean;
  verifiedAt?: string;
  url?: string;
}

interface PressLink {
  id: string;
  title: string;
  url: string;
  publication?: string;
  published_date?: string;
}

interface AiFindings {
  credentials: VerifiedCredential[];
  totalScore: number;
  breakdown: {
    awards: number;
    credits: number;
    social: number;
    streams: number;
    press: number;
  };
}

const CREDENTIAL_TYPES = ['award', 'credit', 'certification', 'social', 'streams', 'press'];

// The model works from text the member wrote and opens no page, so its answer is a list of leads, never a proof.
// Every item comes back unconfirmed, and the tier and badges it proposes are ignored. null: the answer is unusable.
export function readFindings(content: string): AiFindings | null {
  let raw: Record<string, unknown> | null;
  try {
    raw = JSON.parse(content.match(/\{[\s\S]*\}/)?.[0] ?? content);
  } catch {
    return null;
  }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const points = (value: unknown, max: number) =>
    typeof value === 'number' && Number.isFinite(value) ? Math.min(max, Math.max(0, Math.round(value))) : 0;
  const text = (value: unknown) => (typeof value === 'string' ? value.slice(0, 200) : '');
  const breakdown = (raw.breakdown ?? {}) as Record<string, unknown>;
  const leads: VerifiedCredential[] = Array.isArray(raw.credentials) ? raw.credentials : [];
  const credentials = leads
    .filter((c) => c && CREDENTIAL_TYPES.includes(c.type) && text(c.title))
    .slice(0, 50)
    .map((c) => ({ type: c.type, source: text(c.source), title: text(c.title), value: text(c.value), verified: false }));
  return {
    credentials,
    totalScore: points(raw.totalScore, 100),
    breakdown: {
      awards: points(breakdown.awards, 25),
      credits: points(breakdown.credits, 25),
      social: points(breakdown.social, 20),
      streams: points(breakdown.streams, 15),
      press: points(breakdown.press, 15),
    },
  };
}

serve(async (req) => {
  const corsHeaders = corsFor(req);
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    try {
      await publicPerimeter(req, "verify-credentials", 10);
    } catch (perimeterError) {
      return safeError(perimeterError, req);
    }
    const supabaseClient = createClient(
      Deno.env.get("SUPABASE_URL") ?? "",
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? ""
    );

    const authHeader = req.headers.get("Authorization");
    if (!authHeader) {
      throw new Error("No authorization header");
    }

    const token = authHeader.replace("Bearer ", "");
    const { data: { user }, error: userError } = await supabaseClient.auth.getUser(token);
    
    if (userError || !user) {
      throw new Error("Unauthorized");
    }

    const rateLimit = await checkAiFeatureRateLimit(supabaseClient, user.id, "verify-credentials");
    if (!rateLimit.allowed) return rateLimit.response;

    // Always the saved profile: a name or a link sent in the request could describe someone else.
    const { data: profileData, error: profileError } = await supabaseClient
      .from('profiles')
      .select('full_name, role, bio, spotify_url, youtube_url, imdb_url, instagram_url, linkedin_url, verification_tier')
      .eq('user_id', user.id)
      .single();

    if (profileError || !profileData) {
      console.error('[VERIFY-CREDENTIALS] Profile fetch error:', profileError);
      return new Response(
        JSON.stringify({ error: "Profile not found" }),
        { status: 404, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const fullName = profileData.full_name || '';
    const role = profileData.role || '';
    const bio = profileData.bio || '';
    const socialLinks: Record<string, string> = {
      spotify: profileData.spotify_url || '',
      youtube: profileData.youtube_url || '',
      imdb: profileData.imdb_url || '',
      instagram: profileData.instagram_url || '',
      linkedin: profileData.linkedin_url || '',
    };

    // Fetch user's press links
    const { data: pressLinks } = await supabaseClient
      .from('press_links')
      .select('id, title, url, publication, published_date')
      .eq('user_id', user.id);

    const pressLinksData = (pressLinks || []) as PressLink[];
    console.log(`[VERIFY-CREDENTIALS] Found ${pressLinksData.length} press links for user`);

    console.log(`[VERIFY-CREDENTIALS] Starting enhanced verification for ${user.id}`);

    const LOVABLE_API_KEY = Deno.env.get("LOVABLE_API_KEY");
    if (!LOVABLE_API_KEY) {
      throw new Error("LOVABLE_API_KEY not configured");
    }

    // Build comprehensive verification prompt with web search capabilities
    const verificationPrompt = `You are an advanced credential verification AI for Kretopia, a professional platform for creatives. Perform comprehensive verification of this creator's credentials.

PROFILE TO VERIFY:
- Name: ${fullName}
- Role: ${role}
- Bio: ${bio || "Not provided"}

SOCIAL PROFILES TO VERIFY:
${Object.entries(socialLinks || {})
  .filter(([_, url]) => url)
  .map(([platform, url]) => `- ${platform}: ${url}`)
  .join('\n') || 'None provided'}

PRESS & MEDIA MENTIONS TO VERIFY:
${pressLinksData.length > 0 
  ? pressLinksData.map(p => `- "${p.title}" ${p.publication ? `in ${p.publication}` : ''} - ${p.url}`).join('\n')
  : 'None provided'}

VERIFICATION TASKS:

1. **AWARD VERIFICATION** (Check for major industry awards):
   - Grammy Awards (Recording Academy)
   - Emmy Awards
   - Oscar/Academy Awards
   - Billboard Music Awards
   - MTV Awards
   - BRIT Awards
   - Cannes Lions (advertising/creative)
   - Webby Awards
   - D&AD Awards
   - BAFTA
   Look for: nominations, wins, finalist positions

2. **CREDIT VERIFICATION** (Look for professional credits):
   - IMDB credits (film, TV, music videos)
   - AllMusic credits
   - Discogs credits
   - Spotify artist profile with releases
   - Major label releases
   - Film/TV production credits
   - Published work credits

3. **SOCIAL PROOF VERIFICATION**:
   - Verified accounts (blue checkmarks)
   - Follower thresholds:
     * Instagram: 10K+ (notable), 100K+ (significant), 1M+ (major)
     * YouTube: 10K+ subscribers (notable), 100K+ (significant)
     * Spotify: 10K+ monthly listeners (notable), 100K+ (significant)
     * TikTok: 50K+ (notable), 500K+ (significant)
   - Press mentions in major publications

4. **STREAMING/ROYALTY VERIFICATION**:
   - Spotify monthly listeners
   - YouTube channel statistics
   - Apple Music presence
   - SoundCloud plays for indie artists

5. **PRESS & MEDIA VERIFICATION**:
   - Verify press links are real articles (not 404s)
   - Check publication credibility (Forbes, Billboard, Rolling Stone = high value)
   - Verify the article actually mentions the creator
   - Cross-reference with web search for additional press mentions
   - Award points based on publication tier:
     * Tier 1 (Forbes, Billboard, Rolling Stone, NYT, etc.): +15 points each
     * Tier 2 (Industry blogs, regional press): +8 points each
     * Tier 3 (Personal blogs, small publications): +3 points each

TIER CLASSIFICATION:
- **VERIFIED**: Complete profile, social links verified, professional presence
- **INDUSTRY**: Has verifiable industry credits (IMDB, label releases, agency representation)
- **ELITE**: Major awards, significant streaming numbers, or industry recognition

ACHIEVEMENT BADGES TO AWARD (only if verifiable):
- "Grammy Winner" / "Grammy Nominated"
- "Emmy Winner" / "Emmy Nominated"
- "Oscar Winner" / "Oscar Nominated"
- "Billboard Charting"
- "IMDB Credited"
- "Verified Artist" (Spotify/Apple Music verified)
- "1M+ Streams"
- "10M+ Streams"
- "100K+ Followers"
- "1M+ Followers"
- "Major Label"
- "Award Winning"
- "Published Author"
- "Festival Official Selection"
- "Featured in Forbes" (or other major publication)
- "Press Featured"

Return ONLY valid JSON:
{
  "credentials": [
    {
      "type": "award|credit|certification|social|streams|press",
      "source": "Grammy/IMDB/Spotify/Forbes/Billboard/etc",
      "title": "Specific achievement",
      "value": "Winner/Nominated/10M streams/Featured Article/etc",
      "verified": true|false,
      "url": "verification URL if found"
    }
  ],
  "tier": "verified|industry|elite",
  "achievements": ["Grammy Nominated", "IMDB Credited", "Press Featured", etc],
  "totalScore": 0-100,
  "breakdown": {
    "awards": 0-25,
    "credits": 0-25,
    "social": 0-20,
    "streams": 0-15,
    "press": 0-15
  },
  "reasoning": "Brief explanation of verification findings"
}`;

    // Call AI with web search context
    const aiResponse = await fetch("https://ai.gateway.lovable.dev/v1/chat/completions", {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${LOVABLE_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: GEMINI_FLASH,
        messages: [
          { 
            role: "system", 
            content: `You are a credential verification specialist. Research the person's public credentials thoroughly. 
            Be conservative - only mark something as "verified": true if you can confirm it exists.
            For social links, extract follower counts and verification status if visible in the URL patterns.
            Return only valid JSON.` 
          },
          { role: "user", content: verificationPrompt }
        ],
      }),
    });

    if (!aiResponse.ok) {
      const errorText = await aiResponse.text();
      console.error("[VERIFY-CREDENTIALS] AI API error:", aiResponse.status, errorText);
      
      if (aiResponse.status === 429 || aiResponse.status === 402) {
        return new Response(
          JSON.stringify({ 
            error: "Verification service temporarily unavailable"
          }),
          { status: 503, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }
      throw new Error(`AI verification failed: ${errorText}`);
    }

    const aiData = await aiResponse.json();
    const content = aiData.choices[0]?.message?.content || "";
    
    const findings = readFindings(content);
    if (!findings) {
      console.error("[VERIFY-CREDENTIALS] Unusable AI answer");
      return new Response(
        JSON.stringify({ error: "Verification service temporarily unavailable" }),
        { status: 502, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // Only the private score is saved. The tier comes from confirmed credits and awards (recompute_verification_tier),
    // "verified" from an admin (admin_verify_profile_identity). Neither is ever written here.
    const { error: updateError } = await supabaseClient
      .from("profiles")
      .update({
        verification_score: findings.totalScore,
        verification_breakdown: findings.breakdown,
      })
      .eq("user_id", user.id);

    if (updateError) {
      console.error("[VERIFY-CREDENTIALS] Update error:", updateError);
      throw new Error("Verification could not be saved");
    }

    console.log(`[VERIFY-CREDENTIALS] Completed: ${user.id}, leads: ${findings.credentials.length}`);

    return new Response(
      JSON.stringify({
        success: true,
        ...findings,
        tier: profileData.verification_tier ?? null,
        achievements: [],
      }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );

  } catch (error) {
    console.error("[VERIFY-CREDENTIALS] Error:", error);
    return new Response(
      JSON.stringify({ 
        error: error instanceof Error ? error.message : "Unknown error"
      }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
