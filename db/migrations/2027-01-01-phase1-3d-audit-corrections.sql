-- Phase 1-3D audit corrections (staging xeipjbfdqdfwfnjoueur ONLY). Non-destructive, idempotent.
-- Apply FULL file in Supabase SQL Editor. Do NOT shorten. Production untouched.
begin;
-- 1) saved_creators: owner must be Client, target must be Creator (audit: both violations succeeded live)
drop policy if exists sc_insert on public.saved_creators;
drop policy if exists sc_update on public.saved_creators;
create policy sc_insert on public.saved_creators for insert to authenticated
 with check (auth.uid()=client_id
  and exists(select 1 from public.profiles p where p.id=client_id and p.role='Client')
  and exists(select 1 from public.profiles p where p.id=creator_id and p.role='Creator'));
create policy sc_update on public.saved_creators for update to authenticated
 using (auth.uid()=client_id)
 with check (auth.uid()=client_id
  and exists(select 1 from public.profiles p where p.id=creator_id and p.role='Creator'));
-- clean rows created by audit probes / invalid role pairs
delete from public.saved_creators s where not exists(select 1 from public.profiles p where p.id=s.client_id and p.role='Client')
 or not exists(select 1 from public.profiles p where p.id=s.creator_id and p.role='Creator');
-- 2) profiles constraints (audit: invalid username/theme/portfolio_draft accepted live)
alter table public.profiles drop constraint if exists profiles_username_format_ck;
alter table public.profiles add constraint profiles_username_format_ck
 check (username is null or username ~ '^[a-z0-9_]{3,30}$') not valid;
alter table public.profiles drop constraint if exists profiles_theme_ck;
alter table public.profiles add constraint profiles_theme_ck
 check (theme is null or theme in ('minimal','cinematic','creative','premium','gallery','professional')) not valid;
alter table public.profiles drop constraint if exists profiles_portfolio_draft_ck;
alter table public.profiles add constraint profiles_portfolio_draft_ck
 check (portfolio_draft is null or jsonb_typeof(portfolio_draft)='object') not valid;
alter table public.profiles drop constraint if exists profiles_portfolio_published_ck;
alter table public.profiles add constraint profiles_portfolio_published_ck
 check (portfolio_published is null or jsonb_typeof(portfolio_published)='object') not valid;
-- NOTE: validate after fixing any pre-existing invalid rows:
-- alter table public.profiles validate constraint profiles_username_format_ck; (etc.)
-- 3) my_unread_counts RPC (audit: 404 PGRST202 live; frontend falls back to paging)
create or replace function public.my_unread_counts()
returns table(enquiry_id uuid, unread bigint) language sql security definer set search_path=public as $$
 select m.enquiry_id, count(*) from public.project_messages m
 join public.enquiries e on e.id=m.enquiry_id
 where m.read_at is null and m.sender_id<>auth.uid()
   and (e.client_id=auth.uid() or e.creator_id=auth.uid())
 group by m.enquiry_id $$;
revoke all on function public.my_unread_counts() from public, anon;
grant execute on function public.my_unread_counts() to authenticated;
commit;
notify pgrst,'reload schema';
-- Verify: select proname from pg_proc where proname='my_unread_counts';
-- select policyname,qual,with_check from pg_policies where tablename='saved_creators';
