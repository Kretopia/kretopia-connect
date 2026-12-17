-- SCOUT WEEKLY REFRESH: one scheduled job (DRAFT, NOT APPLIED).
-- Paste into the production backend's SQL editor only after Noé's explicit go, and only after the functions
-- `scout-gigs` (updated) and `scout-weekly-refresh` (new) are deployed there. Nothing in this file was run from the Lovable editor.
--
-- What it does: schedules ONE call a week to the `scout-weekly-refresh` function. That function walks everyone who uses Scout and asks
-- `scout-gigs` for a "weekly" run each: find newly published opportunities, look again at the ones already listed, take closed and
-- outdated ones off the list, keep saved ones. It creates no table, no column, no policy and no function, and deletes no row.
--
-- NOT VERIFIED FROM THE REPOSITORY (check on the real backend before pasting):
--   1. Which Scout jobs already exist. The repository holds no cron.schedule for Scout; older notes mention a daily 07:00 UTC job.
--   2. How the existing jobs send the scheduler secret (the `x-cron-secret` header). Step 2 below copies their way; do not invent one.
--
-- STEP 1. PRECHECK: what is scheduled for Scout today. Expect zero rows named 'scout-weekly-refresh'.
--   select jobid, jobname, schedule, active, left(command, 300) as command
--     from cron.job
--    where command ilike '%scout%' or jobname ilike '%scout%'
--    order by jobname;
--   If a daily Scout job is listed, keep it: the weekly run is in addition to it and scout-gigs de-duplicates by posting, so a
--   posting found by both is stored once. Do not create a second job with the same name (step 3 removes one first).
--
-- STEP 2. Copy, from one existing job's `command` (step 1's output), the expression it uses for the `x-cron-secret` header and for
--   the project URL, and put them in place of the two <...> markers below. The secret itself must never be typed into this file,
--   a chat or a ticket.
--
-- STEP 3. Schedule (Mondays 05:00 UTC). Idempotent: an existing job of this name is removed first, so there is never a duplicate.
do $$
begin
  perform cron.unschedule(jobid) from cron.job where jobname = 'scout-weekly-refresh';
end $$;

select cron.schedule(
  'scout-weekly-refresh',
  '0 5 * * 1',
  $job$
  select net.http_post(
    url     := <PROJECT_FUNCTIONS_URL_AS_IN_THE_EXISTING_JOBS> || '/scout-weekly-refresh',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-secret', <CRON_SECRET_EXPRESSION_AS_IN_THE_EXISTING_JOBS>),
    body    := jsonb_build_object('limit', 10),
    timeout_milliseconds := 150000
  );
  $job$
);

-- POSTCHECK (expect exactly one row, active = true):
--   select jobname, schedule, active from cron.job where jobname = 'scout-weekly-refresh';
-- After the first Monday (expect rows with trigger = 'weekly' and recent started_at):
--   select trigger, count(*), max(started_at) from public.scout_runs where started_at > now() - interval '8 days' group by 1;
--
-- ROLLBACK (stops the weekly run; nothing else changes):
--   select cron.unschedule(jobid) from cron.job where jobname = 'scout-weekly-refresh';
