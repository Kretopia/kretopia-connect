// Erases the files of members who deleted their account.
//
// `public.delete_my_account()` writes the member's files to `public.deleted_account_files` in the same transaction as the deletion; only that
// function can write there. This one removes each listed file from storage, then its line. It takes no input, so a caller can only make it do
// its job sooner. A file that cannot be removed keeps its line and is tried again at the next run.
import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.57.2";
import { corsFor, safeError } from "../_shared/guard.ts";
import { publicPerimeter } from "../_shared/publicPerimeter.ts";

const PER_RUN = 500;
const PER_CALL = 40; // the names travel in the address of the request that clears the list
const MAX_ATTEMPTS = 20;

serve(async (req) => {
  const headers = { ...corsFor(req), "Content-Type": "application/json" };
  if (req.method === "OPTIONS") return new Response(null, { headers });
  if (req.method !== "POST") return new Response(JSON.stringify({ error: "Method not allowed" }), { status: 405, headers });

  try {
    await publicPerimeter(req, "purge-deleted-account-files", 10);
    const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

    const { data, error } = await admin
      .from("deleted_account_files")
      .select("bucket, name, attempts")
      .lt("attempts", MAX_ATTEMPTS)
      .order("queued_at", { ascending: true })
      .limit(PER_RUN);
    if (error) throw error;

    const byBucket = new Map<string, { name: string; attempts: number }[]>();
    for (const row of (data ?? []) as { bucket: string; name: string; attempts: number }[]) {
      byBucket.set(row.bucket, [...(byBucket.get(row.bucket) ?? []), row]);
    }

    let erased = 0;
    let kept = 0;
    for (const [bucket, rows] of byBucket) {
      for (let i = 0; i < rows.length; i += PER_CALL) {
        const batch = rows.slice(i, i + PER_CALL);
        const names = batch.map((r) => r.name);
        // A file that is already gone is not an error: storage simply does not list it back.
        const { error: removeError } = await admin.storage.from(bucket).remove(names);
        if (!removeError) {
          const { error: clearError } = await admin.from("deleted_account_files").delete().eq("bucket", bucket).in("name", names);
          if (clearError) throw clearError;
          erased += batch.length;
          continue;
        }
        kept += batch.length;
        for (const row of batch) {
          await admin
            .from("deleted_account_files")
            .update({ attempts: row.attempts + 1, last_error: String(removeError.message ?? "unknown").slice(0, 200) })
            .eq("bucket", bucket)
            .eq("name", row.name);
        }
      }
    }

    // Counts only: a path holds the id of someone who asked to be forgotten.
    if (erased || kept) console.log(`purge-deleted-account-files: ${erased} erased, ${kept} to retry`);
    return new Response(JSON.stringify({ ok: true }), { headers });
  } catch (error) {
    return safeError(error, req);
  }
});
