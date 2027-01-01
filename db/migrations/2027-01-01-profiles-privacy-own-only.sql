-- Profiles privacy: base table owner-only SELECT (STAGING xeipjbfdqdfwfnjoueur ONLY).
-- Run FULL file in SQL Editor. Do NOT shorten. Production untouched. No data deleted.
-- Dependency audit (2027-01-01):
--  * Frontend profiles access is ALWAYS own row: select/insert/update eq id=auth user
--    (app.js 294/303/309/364/366/2085/2091/2218). Other creators come from
--    public_profiles (518/809/882), own Client profile from state.profile.
--  * public_profiles/public_works are security_invoker=false (definer) views:
--    anon reads them 200 while anon profiles=401, so own-only RLS cannot break
--    discovery, portfolio ?u= sharing, or search.
--  * username_available() is SECURITY DEFINER; unaffected.
--  * RISK FOUND: RLS policies on OTHER tables subquery public.profiles for role
--    checks (enquiries insert: creator role; saved_creators sc_insert/sc_update:
--    client+creator role; works insert: own role). Policy subqueries run as the
--    querying user, so own-only profiles SELECT would make the OTHER party's
--    role check return false and break enquiry creation + saving creators.
--    Fix: SECURITY DEFINER boolean helper profile_has_role() (returns only
--    true/false, no private columns) + replacement policies using it.
--    Old policies are left in place where names are unknown live; permissive
--    policies OR together, so the helper-based policy passing is sufficient
--    and conditions are identical (no weakening).
begin;
create or replace function public.profile_has_role(p_id uuid, p_role text)
returns boolean language sql stable security definer set search_path=public as $$
  select exists(select 1 from public.profiles where id=p_id and role=p_role) $$;
revoke all on function public.profile_has_role(uuid,text) from public, anon;
grant execute on function public.profile_has_role(uuid,text) to authenticated;

-- Dependent policies rewritten via helper (identical conditions).
drop policy if exists sc_insert on public.saved_creators;
create policy sc_insert on public.saved_creators for insert to authenticated
 with check (auth.uid()=client_id
  and public.profile_has_role(client_id,'Client')
  and public.profile_has_role(creator_id,'Creator'));
drop policy if exists sc_update on public.saved_creators;
create policy sc_update on public.saved_creators for update to authenticated
 using (auth.uid()=client_id)
 with check (auth.uid()=client_id
  and public.profile_has_role(creator_id,'Creator'));
drop policy if exists enquiries_insert_client_helper on public.enquiries;
create policy enquiries_insert_client_helper on public.enquiries for insert to authenticated
 with check (auth.uid()=client_id and reply is null and quotation is null
  and public.profile_has_role(auth.uid(),'Client')
  and public.profile_has_role(creator_id,'Creator'));
drop policy if exists works_insert_creator_helper on public.works;
create policy works_insert_creator_helper on public.works for insert to authenticated
 with check (auth.uid()=creator_id
  and public.profile_has_role(auth.uid(),'Creator'));

-- Owner-only SELECT on base profiles: drop every existing SELECT policy
-- (incl. legacy "profiles public read" using(true)), then add own-only.
do $$
declare r record;
begin
  for r in select policyname from pg_policies
           where schemaname='public' and tablename='profiles' and cmd='SELECT'
  loop
    execute format('drop policy %I on public.profiles', r.policyname);
  end loop;
end $$;
create policy profiles_select_own on public.profiles
  for select to authenticated using (auth.uid()=id);
-- Insert/update own policies: re-assert (idempotent by name).
drop policy if exists "profiles insert own" on public.profiles;
create policy "profiles insert own" on public.profiles
  for insert to authenticated with check (auth.uid()=id);
drop policy if exists "profiles update own" on public.profiles;
create policy "profiles update own" on public.profiles
  for update to authenticated using (auth.uid()=id) with check (auth.uid()=id);
revoke select on public.profiles from anon;
grant select, insert, update on public.profiles to authenticated;

-- Attachment storage (baseline 2027-01-01: upload 403 RLS — bucket exists,
-- object policies missing from shortened 3C SQL). Path convention from app:
-- <enquiry_id>/<sender_id>/<client_msg_id>.<ext>. Participant-only.
insert into storage.buckets(id,name,public) values('project-attachments','project-attachments',false)
 on conflict(id) do update set public=false;
drop policy if exists pa_insert on storage.objects;
create policy pa_insert on storage.objects for insert to authenticated
 with check (bucket_id='project-attachments'
  and (storage.foldername(name))[2]=auth.uid()::text
  and (storage.foldername(name))[1] ~ '^[0-9a-f-]{36}$'
  and exists(select 1 from public.enquiries e
    where e.id=((storage.foldername(name))[1])::uuid
      and (e.client_id=auth.uid() or e.creator_id=auth.uid())));
drop policy if exists pa_select on storage.objects;
create policy pa_select on storage.objects for select to authenticated
 using (bucket_id='project-attachments'
  and (storage.foldername(name))[1] ~ '^[0-9a-f-]{36}$'
  and exists(select 1 from public.enquiries e
    where e.id=((storage.foldername(name))[1])::uuid
      and (e.client_id=auth.uid() or e.creator_id=auth.uid())));
drop policy if exists pa_delete on storage.objects;
create policy pa_delete on storage.objects for delete to authenticated
 using (bucket_id='project-attachments'
  and (storage.foldername(name))[2]=auth.uid()::text);
commit;
notify pgrst,'reload schema';
-- Verify:
-- select policyname,cmd,qual,with_check from pg_policies where tablename='profiles';
-- select proname,prosecdef from pg_proc where proname='profile_has_role';
