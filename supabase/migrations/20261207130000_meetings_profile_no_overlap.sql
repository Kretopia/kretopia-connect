-- REVIEW FILE: not applied anywhere. Makes overlapping call bookings (not only identical starts) collision-safe.
-- meetings stores only a start time. book-meeting now also writes scheduled_end (the end of the booked call), and this constraint refuses two profile
-- bookings of one host whose times overlap, even when the starts differ and two guests book at the same moment. Back-to-back is allowed.
-- Rows without scheduled_end (everything booked before this) are ignored by the constraint. The function works before this is applied: it retries
-- the insert without scheduled_end when the column is missing, and turns the constraint's refusal into "Slot just got taken".
-- Needs the btree_gist extension (available on Supabase). Takes a brief lock on meetings while the constraint is built; apply off-peak.
-- ROLLBACK: alter table public.meetings drop constraint if exists meetings_profile_no_overlap; alter table public.meetings drop column if exists scheduled_end;
create extension if not exists btree_gist;
alter table public.meetings add column if not exists scheduled_end timestamptz;
alter table public.meetings drop constraint if exists meetings_scheduled_end_after_start;
alter table public.meetings add constraint meetings_scheduled_end_after_start check (scheduled_end is null or scheduled_for is null or scheduled_end > scheduled_for);
alter table public.meetings drop constraint if exists meetings_profile_no_overlap;
alter table public.meetings add constraint meetings_profile_no_overlap
  exclude using gist (host_id with =, tstzrange(scheduled_for, scheduled_end) with &&)
  where (source = 'profile' and scheduled_for is not null and scheduled_end is not null);
