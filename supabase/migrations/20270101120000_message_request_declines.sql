-- A member can decline a message request. Nothing is deleted: the sender keeps the message they wrote and is not told.
--   One private row per sender says up to which message the member declined. A later message from that person is a new request;
--   blocking is the way to stop them for good.
--   Nobody but the member reads or writes the row, and it goes away with either account.
-- One transaction, safe to run twice. No existing table, rule or message is changed.
begin;

create table if not exists public.message_request_declines (
  user_id uuid not null references auth.users(id) on delete cascade,
  sender_id uuid not null references auth.users(id) on delete cascade,
  declined_up_to timestamptz not null,
  primary key (user_id, sender_id),
  constraint message_request_declines_not_self check (user_id <> sender_id)
);
comment on table public.message_request_declines is 'Message requests a member declined. Private to that member. Messages up to declined_up_to stay out of their requests.';
create index if not exists message_request_declines_sender on public.message_request_declines (sender_id);

alter table public.message_request_declines enable row level security;
revoke all on public.message_request_declines from public, anon, authenticated;
grant select, insert, update on public.message_request_declines to authenticated;
grant all on public.message_request_declines to service_role;

drop policy if exists "Members keep their own declined requests" on public.message_request_declines;
create policy "Members keep their own declined requests" on public.message_request_declines
  for all to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);

commit;
