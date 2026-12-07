-- book-meeting: two guests insert the same profile slot at the same moment; exactly one may win. Local scratch database only.
\set ON_ERROR_STOP on
create table public.meetings (id uuid primary key default gen_random_uuid(), host_id uuid not null, source text not null, scheduled_for timestamptz);
\i supabase/migrations/20261207100000_meetings_profile_slot_unique.sql
\i supabase/migrations/20261207100000_meetings_profile_slot_unique.sql
insert into public.meetings (host_id, source, scheduled_for) values ('00000000-0000-0000-0000-0000000000a1', 'studio', '2026-12-14 02:00+00');
do $$ begin
  -- a different kind of meeting at the same time does not block a profile booking, and a different host never does
  insert into public.meetings (host_id, source, scheduled_for) values ('00000000-0000-0000-0000-0000000000a1', 'profile', '2026-12-14 02:00+00');
  insert into public.meetings (host_id, source, scheduled_for) values ('00000000-0000-0000-0000-0000000000a2', 'profile', '2026-12-14 02:00+00');
  begin
    insert into public.meetings (host_id, source, scheduled_for) values ('00000000-0000-0000-0000-0000000000a1', 'profile', '2026-12-14 02:00+00');
    raise exception 'FAILED: a second profile booking of the same slot was accepted';
  exception when unique_violation then null;
  end;
end $$;
\echo 'BOOK-MEETING UNIQUE CHECK PASSED'
