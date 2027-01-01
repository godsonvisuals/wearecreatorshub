-- Phase 3A QC correction (staging only): the first applied saved_creators
-- policies (sc_*) checked ownership only, so a Creator could save and a
-- Client profile could be saved. Replace them with owner-Client-only
-- policies that also verify both roles server-side. PK (client_id,
-- creator_id) already enforces the unique pair; table/data untouched.
begin;
alter table public.saved_creators enable row level security;
revoke all on table public.saved_creators from public, anon;
grant select, insert, update, delete on table public.saved_creators to authenticated;
drop policy if exists sc_select on public.saved_creators;
drop policy if exists sc_insert on public.saved_creators;
drop policy if exists sc_update on public.saved_creators;
drop policy if exists sc_delete on public.saved_creators;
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
-- Verify: select policyname,cmd,roles from pg_policies
--   where schemaname='public' and tablename='saved_creators';
-- Rollback: re-apply 2027-01-01-phase3a-saved-creators.sql policies
--   (ownership-only sc_* set) — not recommended, it reopens the QC gap.
