-- REVIEW FILE: not applied anywhere. Makes a booked call slot collision-safe.
-- book-meeting checks for a clash and then inserts, so two guests picking the same slot at the same moment could both pass the check and both be booked.
-- This index makes the database refuse the second one (the function turns that refusal into "Slot just got taken").
-- BEFORE APPLYING, look for existing duplicates; the index cannot be created while any exist:
--   select host_id, scheduled_for, count(*) from public.meetings where source = 'profile' group by 1, 2 having count(*) > 1;
-- ROLLBACK: drop index if exists public.meetings_profile_slot_unique;   (the function keeps working: it only reacts to the refusal when it happens)
create unique index if not exists meetings_profile_slot_unique on public.meetings (host_id, scheduled_for) where source = 'profile';
