-- Phase 3A: private saved creators (staging only, additive).
-- One row per client+creator (deduplicated); removed_at = safe remove/restore.
-- Owner-only at RLS level: a client can never read another client's shortlist,
-- creators cannot see who saved them, guests get nothing.
begin;

create table if not exists public.saved_creators (
  client_id uuid not null references public.profiles(id) on delete cascade,
  creator_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  removed_at timestamptz,
  primary key (client_id, creator_id),
  check (client_id <> creator_id)
);
create index if not exists saved_creators_creator_idx
  on public.saved_creators (creator_id);

alter table public.saved_creators enable row level security;
revoke all on table public.saved_creators from public, anon;
grant select, insert, update, delete on table public.saved_creators to authenticated;

drop policy if exists "saved_creators select own client" on public.saved_creators;
create policy "saved_creators select own client" on public.saved_creators
  for select to authenticated
  using (auth.uid() = client_id and public.profile_role(auth.uid()) = 'Client');

drop policy if exists "saved_creators insert own client" on public.saved_creators;
create policy "saved_creators insert own client" on public.saved_creators
  for insert to authenticated
  with check (auth.uid() = client_id
    and public.profile_role(auth.uid()) = 'Client'
    and public.profile_role(creator_id) = 'Creator');

drop policy if exists "saved_creators update own client" on public.saved_creators;
create policy "saved_creators update own client" on public.saved_creators
  for update to authenticated
  using (auth.uid() = client_id and public.profile_role(auth.uid()) = 'Client')
  with check (auth.uid() = client_id
    and public.profile_role(auth.uid()) = 'Client'
    and public.profile_role(creator_id) = 'Creator');

drop policy if exists "saved_creators delete own client" on public.saved_creators;
create policy "saved_creators delete own client" on public.saved_creators
  for delete to authenticated
  using (auth.uid() = client_id and public.profile_role(auth.uid()) = 'Client');

commit;
-- Rollback: drop table public.saved_creators; (dashboard then shows its
-- saved-creators error state; enquiries/settings/publishing unaffected)
