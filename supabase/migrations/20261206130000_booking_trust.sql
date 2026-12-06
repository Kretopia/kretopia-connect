-- Service booking, part 4 of 4: reviews and credit drafts. Paste after part 3. REVIEW FILE: not applied anywhere. Additive only.
--
-- Trust is earned from real work, and it is the client's to give:
--   * a review can exist only for a project that really happened (a session was attended) and was delivered or closed; one per project;
--   * the professional may INVITE a review once; the client writes it; it is never published without the client's own consent flag;
--   * a credit draft ("tattoo by X") is a proposal the professional makes; it becomes publishable only after the client's explicit
--     permission is recorded, and the client's permission for a review is never reused as permission for a credit.
-- Nothing here writes to a public profile: publishing is a separate, later, explicit action of the owner.

create table if not exists public.booking_reviews (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id),
  project_id uuid not null unique references public.booking_projects(id),
  client_id uuid not null references public.booking_clients(id),
  rating smallint not null check (rating between 1 and 5),
  body text check (body is null or length(body) <= 2000),
  consent_to_publish boolean not null default false,                       -- the client's own permission, separate from the review itself
  status text not null default 'submitted' check (status in ('submitted','published','hidden')),
  created_at timestamptz not null default now(),
  published_at timestamptz,
  check ((status = 'published') = (published_at is not null)),
  check (status <> 'published' or consent_to_publish)
);
create or replace function public.booking_review_guard() returns trigger language plpgsql as $$
declare p public.booking_projects%rowtype;
begin
  if tg_op = 'DELETE' then raise exception 'booking: a review is never deleted (hide it instead)' using errcode = '42501'; end if;
  if tg_op = 'INSERT' then
    select * into p from public.booking_projects where id = new.project_id;
    if not found or p.owner_id <> new.owner_id or p.client_id <> new.client_id then raise exception 'booking: the project belongs to someone else' using errcode = '42501'; end if;
    if p.status not in ('DELIVERED','CLOSED') then raise exception 'booking: review_not_allowed_yet' using errcode = '23514'; end if;
    if not exists (select 1 from public.booking_sessions s where s.project_id = p.id and s.status = 'ATTENDED') then
      raise exception 'booking: only work that really happened can be reviewed' using errcode = '23514'; end if;
    if p.review_invited_at is null then raise exception 'booking: a review needs an invitation' using errcode = '23514'; end if;
    return new;
  end if;
  if new.owner_id <> old.owner_id or new.project_id <> old.project_id or new.client_id <> old.client_id or new.rating <> old.rating
     or new.body is distinct from old.body or new.consent_to_publish <> old.consent_to_publish then
    raise exception 'booking: a submitted review cannot be edited' using errcode = '42501'; end if;
  return new;
end $$;
drop trigger if exists booking_reviews_guard on public.booking_reviews;
create trigger booking_reviews_guard before insert or update or delete on public.booking_reviews for each row execute function public.booking_review_guard();

-- The professional invites a review: once per project, only after delivery.
create or replace function public.booking_invite_review(p_owner uuid, p_project uuid) returns void language plpgsql security definer set search_path = public as $$
declare p public.booking_projects%rowtype;
begin
  perform public.booking_assert_owner(p_owner);
  select * into p from public.booking_projects where id = p_project and owner_id = p_owner for update;
  if not found then raise exception 'booking: project not found' using errcode = 'P0002'; end if;
  if p.status not in ('DELIVERED','CLOSED') then raise exception 'booking: review_not_allowed_yet' using errcode = '23514'; end if;
  if p.review_invited_at is not null then return; end if;
  update public.booking_projects set review_invited_at = now() where id = p_project;
  perform public.booking_log(p_owner, p_project, null, 'owner', 'review_invited', '{}'::jsonb);
end $$;

create table if not exists public.booking_credit_drafts (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id),
  project_id uuid not null references public.booking_projects(id),
  client_id uuid not null references public.booking_clients(id),
  caption text not null check (length(btrim(caption)) between 1 and 300),
  permission_given_at timestamptz,                                          -- the client's explicit permission for THIS credit
  status text not null default 'draft' check (status in ('draft','published','withdrawn')),
  created_at timestamptz not null default now(),
  published_at timestamptz,
  check ((status = 'published') = (published_at is not null)),
  check (status <> 'published' or permission_given_at is not null)
);
create or replace function public.booking_credit_guard() returns trigger language plpgsql as $$
begin
  if tg_op = 'DELETE' then raise exception 'booking: a credit draft is never deleted (withdraw it instead)' using errcode = '42501'; end if;
  if tg_op = 'INSERT' then
    if not exists (select 1 from public.booking_projects p where p.id = new.project_id and p.owner_id = new.owner_id and p.client_id = new.client_id) then
      raise exception 'booking: the project belongs to someone else' using errcode = '42501'; end if;
    new.permission_given_at := null; new.status := 'draft'; new.published_at := null;
    return new;
  end if;
  if new.owner_id <> old.owner_id or new.project_id <> old.project_id or new.client_id <> old.client_id or new.caption <> old.caption then
    raise exception 'booking: a credit draft keeps its project and caption' using errcode = '42501'; end if;
  if old.status in ('published','withdrawn') and new.status <> old.status then raise exception 'booking: a % credit cannot change', old.status using errcode = '23514'; end if;
  if old.permission_given_at is not null and new.permission_given_at is distinct from old.permission_given_at then raise exception 'booking: the permission was already recorded' using errcode = '23514'; end if;
  return new;
end $$;
drop trigger if exists booking_credit_drafts_guard on public.booking_credit_drafts;
create trigger booking_credit_drafts_guard before insert or update or delete on public.booking_credit_drafts for each row execute function public.booking_credit_guard();

-- The client's permission for one credit (service role, after the guest portal proved their access).
create or replace function public.booking_record_credit_permission(p_owner uuid, p_draft uuid) returns void language plpgsql security definer set search_path = public as $$
declare d public.booking_credit_drafts%rowtype;
begin
  select * into d from public.booking_credit_drafts where id = p_draft and owner_id = p_owner for update;
  if not found then raise exception 'booking: credit draft not found' using errcode = 'P0002'; end if;
  if d.status <> 'draft' then raise exception 'booking: credit_not_open' using errcode = '23514'; end if;
  if d.permission_given_at is not null then return; end if;
  update public.booking_credit_drafts set permission_given_at = now() where id = p_draft;
  perform public.booking_log(p_owner, d.project_id, null, 'client', 'credit_permission_given', '{}'::jsonb);
end $$;

-- The professional publishes a credit the client allowed. Without permission this is refused.
create or replace function public.booking_publish_credit_draft(p_owner uuid, p_draft uuid) returns void language plpgsql security definer set search_path = public as $$
declare d public.booking_credit_drafts%rowtype;
begin
  perform public.booking_assert_owner(p_owner);
  select * into d from public.booking_credit_drafts where id = p_draft and owner_id = p_owner for update;
  if not found then raise exception 'booking: credit draft not found' using errcode = 'P0002'; end if;
  if d.permission_given_at is null then raise exception 'booking: credit_permission_missing' using errcode = '23514'; end if;
  if d.status = 'published' then return; end if;
  update public.booking_credit_drafts set status = 'published', published_at = now() where id = p_draft;
  perform public.booking_log(p_owner, d.project_id, null, 'owner', 'credit_published', '{}'::jsonb);
end $$;

alter table public.booking_reviews enable row level security;
alter table public.booking_credit_drafts enable row level security;
drop policy if exists booking_reviews_owner_select on public.booking_reviews;
create policy booking_reviews_owner_select on public.booking_reviews for select to authenticated using (owner_id = auth.uid());
drop policy if exists booking_credits_owner_select on public.booking_credit_drafts;
create policy booking_credits_owner_select on public.booking_credit_drafts for select to authenticated using (owner_id = auth.uid());
drop policy if exists booking_credits_owner_insert on public.booking_credit_drafts;
create policy booking_credits_owner_insert on public.booking_credit_drafts for insert to authenticated with check (owner_id = auth.uid());

revoke all on public.booking_reviews, public.booking_credit_drafts from public, anon, authenticated;
grant select on public.booking_reviews, public.booking_credit_drafts to authenticated;
grant insert (id, owner_id, project_id, client_id, caption) on public.booking_credit_drafts to authenticated;
grant all on public.booking_reviews, public.booking_credit_drafts to service_role;
revoke all on function public.booking_invite_review(uuid,uuid), public.booking_publish_credit_draft(uuid,uuid), public.booking_record_credit_permission(uuid,uuid) from public, anon;
grant execute on function public.booking_invite_review(uuid,uuid), public.booking_publish_credit_draft(uuid,uuid) to authenticated, service_role;
revoke all on function public.booking_record_credit_permission(uuid,uuid) from public, anon, authenticated;
grant execute on function public.booking_record_credit_permission(uuid,uuid) to service_role;
