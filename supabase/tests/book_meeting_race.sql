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
-- overlap constraint (second migration): different starts that overlap are refused, back-to-back is not, rows without an end are ignored
\i supabase/migrations/20261207130000_meetings_profile_no_overlap.sql
\i supabase/migrations/20261207130000_meetings_profile_no_overlap.sql
insert into public.meetings (host_id, source, scheduled_for, scheduled_end) values ('00000000-0000-0000-0000-0000000000c1', 'profile', '2026-12-14 03:00+00', '2026-12-14 04:00+00');
insert into public.meetings (host_id, source, scheduled_for, scheduled_end) values ('00000000-0000-0000-0000-0000000000c1', 'profile', '2026-12-14 04:00+00', '2026-12-14 04:30+00');   -- back to back
insert into public.meetings (host_id, source, scheduled_for, scheduled_end) values ('00000000-0000-0000-0000-0000000000c2', 'profile', '2026-12-14 03:15+00', '2026-12-14 03:45+00');   -- another host
insert into public.meetings (host_id, source, scheduled_for) values ('00000000-0000-0000-0000-0000000000c1', 'profile', '2026-12-14 03:30+00');                                           -- old row, no end: ignored
do $$ begin
  begin insert into public.meetings (host_id, source, scheduled_for, scheduled_end) values ('00000000-0000-0000-0000-0000000000c1', 'profile', '2026-12-14 03:45+00', '2026-12-14 04:15+00');
    raise exception 'FAILED: an overlapping booking with a different start was accepted';
  exception when exclusion_violation then null; end;
  begin insert into public.meetings (host_id, source, scheduled_for, scheduled_end) values ('00000000-0000-0000-0000-0000000000c1', 'profile', '2026-12-14 05:00+00', '2026-12-14 05:00+00');
    raise exception 'FAILED: an empty time range was accepted';
  exception when check_violation then null; end;
end $$;
\echo 'BOOK-MEETING OVERLAP CHECK PASSED'
