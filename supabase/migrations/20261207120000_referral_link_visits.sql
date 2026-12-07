-- REVIEW FILE: not applied anywhere. Counts visits to a talent manager's /join/<CODE> link, per manager per day. A count only: no person, address,
-- device or page is stored. It is informational (it never moves money): the browser sends at most one visit per code per day, and anyone could
-- still inflate it, so do not pay on it. A code that is not an active manager's is ignored silently.
-- ROLLBACK: drop function public.record_referral_visit(text); drop table public.referral_link_visits;  (the page ignores a missing function)
create table if not exists public.referral_link_visits (
  manager_id uuid not null references public.talent_managers(id) on delete cascade,
  day date not null,
  visits integer not null default 0 check (visits >= 0),
  primary key (manager_id, day)
);
alter table public.referral_link_visits enable row level security;
drop policy if exists "Managers read own link visits" on public.referral_link_visits;
create policy "Managers read own link visits" on public.referral_link_visits for select to authenticated
  using (manager_id in (select id from public.talent_managers where manager_user_id = auth.uid()));
revoke all on public.referral_link_visits from public, anon;
grant select on public.referral_link_visits to authenticated;

create or replace function public.record_referral_visit(p_code text) returns void language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  if p_code is null or length(p_code) > 40 then return; end if;
  select id into v_id from public.talent_managers where referral_code = upper(btrim(p_code)) and is_active = true;
  if v_id is null then return; end if;
  insert into public.referral_link_visits (manager_id, day, visits) values (v_id, (now() at time zone 'UTC')::date, 1)
  on conflict (manager_id, day) do update set visits = public.referral_link_visits.visits + 1;
end $$;
revoke all on function public.record_referral_visit(text) from public;
grant execute on function public.record_referral_visit(text) to anon, authenticated;
