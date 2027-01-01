-- Phase 3C QC correction (staging only, additive + idempotent).
-- SUPERSEDES 2027-01-01-phase3c-discussion.sql: live anon probe on
-- 2027-01-01 returned HTTP 404 for project_messages, i.e. the original
-- 3C migration was NOT applied (only frontend commit 999d169 shipped).
-- Run THIS file once in the staging SQL editor; safe to re-run.
-- Adds: enquiries participant RLS re-asserted, server-side attachment
-- size/type/extension validation, read_at pinning, referenced-attachment
-- delete protection, exact unread-count RPC. No payments, no creator DMs.
begin;

alter table public.enquiries
  add column if not exists project_type text,
  add column if not exists objective text,
  add column if not exists deliverables text,
  add column if not exists deadline date,
  add column if not exists reference_url text,
  add column if not exists discussion_status text not null default 'discussing',
  add column if not exists updated_at timestamptz not null default now();

alter table public.enquiries drop constraint if exists enquiries_discussion_status_ck;
alter table public.enquiries add constraint enquiries_discussion_status_ck
  check (discussion_status in ('discussing','declined','withdrawn'));
alter table public.enquiries drop constraint if exists enquiries_brief_ck;
alter table public.enquiries add constraint enquiries_brief_ck check (
  (project_type is null or char_length(project_type) <= 80) and
  (objective is null or char_length(objective) <= 1000) and
  (deliverables is null or char_length(deliverables) <= 1000) and
  (reference_url is null or (char_length(reference_url) <= 500
     and reference_url ~* '^https://[^[:space:]]+$')));

alter table public.enquiries enable row level security;
revoke all on table public.enquiries from public, anon;
grant select, insert, update on table public.enquiries to authenticated;
drop policy if exists "enquiries read party" on public.enquiries;
create policy "enquiries read party" on public.enquiries
  for select to authenticated
  using (auth.uid() = client_id or auth.uid() = creator_id);
drop policy if exists "enquiries insert client only" on public.enquiries;
create policy "enquiries insert client only" on public.enquiries
  for insert to authenticated
  with check (auth.uid() = client_id
              and client_id <> creator_id
              and reply is null and quotation is null
              and discussion_status = 'discussing'
              and public.profile_role(auth.uid()) = 'Client'
              and public.profile_role(creator_id) = 'Creator');

create table if not exists public.project_messages (
  id uuid primary key default gen_random_uuid(),
  enquiry_id uuid not null references public.enquiries(id) on delete cascade,
  sender_id uuid not null references public.profiles(id) on delete cascade,
  body text,
  attachment_path text,
  attachment_name text,
  attachment_type text,
  attachment_size bigint,
  client_msg_id text not null,
  read_at timestamptz,
  created_at timestamptz not null default now(),
  unique (sender_id, client_msg_id),
  check (body is not null or attachment_path is not null),
  check (body is null or char_length(body) <= 4000),
  check (attachment_size is null or (attachment_size > 0 and attachment_size <= 10485760)),
  check (attachment_path is null or attachment_path like enquiry_id::text || '/' || sender_id::text || '/%')
);
alter table public.project_messages
  drop constraint if exists project_messages_content_ck,
  drop constraint if exists project_messages_attachment_ck,
  drop constraint if exists project_messages_client_msg_ck;
alter table public.project_messages add constraint project_messages_content_ck check (
  (body is not null and char_length(btrim(body)) > 0 and char_length(body) <= 4000)
  or attachment_path is not null);
alter table public.project_messages add constraint project_messages_client_msg_ck check (
  char_length(client_msg_id) between 8 and 80);
-- Server-side attachment validation: completeness, size, MIME whitelist,
-- extension whitelist, and name/path extension agreement.
alter table public.project_messages add constraint project_messages_attachment_ck check (
  (attachment_path is null and attachment_name is null
   and attachment_type is null and attachment_size is null)
  or (attachment_path is not null and attachment_name is not null
   and attachment_type is not null and attachment_size is not null
   and attachment_size > 0 and attachment_size <= 10485760
   and attachment_path like enquiry_id::text || '/' || sender_id::text || '/%'
   and attachment_type in ('application/pdf','image/png','image/jpeg','image/webp',
     'image/gif','video/mp4','video/quicktime','audio/mpeg','audio/wav','audio/x-wav',
     'text/plain','text/markdown','application/msword',
     'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
     'application/vnd.ms-excel',
     'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
     'application/vnd.ms-powerpoint',
     'application/vnd.openxmlformats-officedocument.presentationml.presentation',
     'application/zip')
   and lower(attachment_name) ~ '\.(pdf|png|jpg|jpeg|webp|gif|mp4|mov|mp3|wav|txt|md|doc|docx|xls|xlsx|ppt|pptx|zip)$'
   and lower(attachment_path) ~ '\.(pdf|png|jpg|jpeg|webp|gif|mp4|mov|mp3|wav|txt|md|doc|docx|xls|xlsx|ppt|pptx|zip)$'
   and split_part(lower(attachment_name), '.', -1)
       = split_part(lower(attachment_path), '.', -1)));
create index if not exists project_messages_enquiry_idx
  on public.project_messages (enquiry_id, created_at desc, id desc);
create index if not exists project_messages_unread_idx
  on public.project_messages (enquiry_id) where read_at is null;

-- Participant check without exposing enquiries to non-participants.
create or replace function public.is_enquiry_participant(eid uuid, uid uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.enquiries e
                 where e.id = eid and uid in (e.client_id, e.creator_id)
                   and e.discussion_status = 'discussing');
$$;
revoke all on function public.is_enquiry_participant(uuid, uuid) from public;
grant execute on function public.is_enquiry_participant(uuid, uuid) to authenticated;

alter table public.project_messages enable row level security;
revoke all on table public.project_messages from public, anon;
grant select, insert, update on table public.project_messages to authenticated;

drop policy if exists "project_messages read participants" on public.project_messages;
create policy "project_messages read participants" on public.project_messages
  for select to authenticated using (
    exists (select 1 from public.enquiries e where e.id = enquiry_id
            and auth.uid() in (e.client_id, e.creator_id)));

drop policy if exists "project_messages insert participants" on public.project_messages;
create policy "project_messages insert participants" on public.project_messages
  for insert to authenticated with check (
    sender_id = auth.uid()
    and public.is_enquiry_participant(enquiry_id, auth.uid()));

-- Only the other participant may mark read; trigger below pins every
-- other column so read receipts cannot rewrite message content.
drop policy if exists "project_messages mark read" on public.project_messages;
create policy "project_messages mark read" on public.project_messages
  for update to authenticated
  using (sender_id <> auth.uid() and exists (
    select 1 from public.enquiries e where e.id = enquiry_id
      and auth.uid() in (e.client_id, e.creator_id)))
  with check (sender_id <> auth.uid());

create or replace function public.project_messages_before_insert()
returns trigger language plpgsql set search_path = public as $$
begin
  new.created_at := now();  -- server-stamped, client value ignored
  new.read_at := null;      -- a new message is always unread
  return new;
end $$;
drop trigger if exists project_messages_before_insert on public.project_messages;
create trigger project_messages_before_insert before insert on public.project_messages
  for each row execute function public.project_messages_before_insert();

create or replace function public.protect_project_message()
returns trigger language plpgsql set search_path = public as $$
begin
  if auth.uid() is null then return new; end if;
  if old.read_at is not null and new.read_at is distinct from old.read_at then
    raise exception 'read status cannot be changed back' using errcode = '42501';
  end if;
  if new.read_at is distinct from old.read_at and new.read_at is not null then
    new.read_at := now();  -- server-stamped receipt, no backdating
  end if;
  if new.id is distinct from old.id or new.enquiry_id is distinct from old.enquiry_id
     or new.sender_id is distinct from old.sender_id or new.body is distinct from old.body
     or new.attachment_path is distinct from old.attachment_path
     or new.attachment_name is distinct from old.attachment_name
     or new.attachment_type is distinct from old.attachment_type
     or new.attachment_size is distinct from old.attachment_size
     or new.client_msg_id is distinct from old.client_msg_id
     or new.created_at is distinct from old.created_at then
    raise exception 'message content cannot be changed' using errcode = '42501';
  end if;
  return new;
end $$;
drop trigger if exists protect_project_message on public.project_messages;
create trigger protect_project_message before update on public.project_messages
  for each row execute function public.protect_project_message();

-- Enquiry updates: participants only; brief/participants immutable;
-- reply/quotation creator-only (Phase 1 rule preserved); status may move
-- discussing -> declined (creator) / withdrawn (client), never back.
create or replace function public.protect_enquiry_fields()
returns trigger language plpgsql set search_path = public as $$
begin
  if auth.uid() is null then new.updated_at := now(); return new; end if;
  if new.id is distinct from old.id or new.client_id is distinct from old.client_id
     or new.creator_id is distinct from old.creator_id
     or new.client_name is distinct from old.client_name
     or new.creator_name is distinct from old.creator_name
     or new.need is distinct from old.need or new.budget is distinct from old.budget
     or new.timeline is distinct from old.timeline
     or new.message is distinct from old.message
     or new.project_type is distinct from old.project_type
     or new.objective is distinct from old.objective
     or new.deliverables is distinct from old.deliverables
     or new.deadline is distinct from old.deadline
     or new.reference_url is distinct from old.reference_url
     or new.created_at is distinct from old.created_at then
    raise exception 'enquiry original fields cannot be changed' using errcode = '42501';
  end if;
  if (new.reply is distinct from old.reply or new.quotation is distinct from old.quotation)
     and auth.uid() is distinct from old.creator_id then
    raise exception 'only the recipient creator can reply or quote' using errcode = '42501';
  end if;
  if new.discussion_status is distinct from old.discussion_status then
    if old.discussion_status <> 'discussing'
       or not ((new.discussion_status = 'declined' and auth.uid() = old.creator_id)
            or (new.discussion_status = 'withdrawn' and auth.uid() = old.client_id)) then
      raise exception 'invalid discussion status transition' using errcode = '42501';
    end if;
  end if;
  new.updated_at := now();
  return new;
end $$;
drop trigger if exists protect_enquiry_fields on public.enquiries;
create trigger protect_enquiry_fields before update on public.enquiries
  for each row execute function public.protect_enquiry_fields();

drop policy if exists "enquiries update creator" on public.enquiries;
drop policy if exists "enquiries update participants" on public.enquiries;
create policy "enquiries update participants" on public.enquiries
  for update to authenticated
  using (auth.uid() in (client_id, creator_id))
  with check (auth.uid() in (client_id, creator_id));

-- Private attachment bucket (free tier): path = enquiry_id/sender_id/file.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('project-attachments','project-attachments',false,10485760,
  array['application/pdf','image/png','image/jpeg','image/webp','image/gif',
    'video/mp4','video/quicktime','audio/mpeg','audio/wav','audio/x-wav',
    'text/plain','text/markdown','application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.ms-excel',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'application/vnd.ms-powerpoint',
    'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    'application/zip'])
on conflict (id) do update set public = false, file_size_limit = 10485760,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "project attachments read participants" on storage.objects;
create policy "project attachments read participants" on storage.objects
  for select to authenticated using (
    bucket_id = 'project-attachments' and exists (
      select 1 from public.enquiries e
      where e.id::text = (storage.foldername(name))[1]
        and auth.uid() in (e.client_id, e.creator_id)));

drop policy if exists "project attachments upload participants" on storage.objects;
create policy "project attachments upload participants" on storage.objects
  for insert to authenticated with check (
    bucket_id = 'project-attachments'
    and (storage.foldername(name))[2] = auth.uid()::text
    and exists (select 1 from public.enquiries e
      where e.id::text = (storage.foldername(name))[1]
        and auth.uid() in (e.client_id, e.creator_id)
        and e.discussion_status = 'discussing'));

drop policy if exists "project attachments delete own" on storage.objects;
create policy "project attachments delete own" on storage.objects
  for delete to authenticated using (
    bucket_id = 'project-attachments' and owner = auth.uid()
    and (storage.foldername(name))[2] = auth.uid()::text
    and not exists (select 1 from public.project_messages m
                    where m.attachment_path = name));

-- Exact unread counts for the caller (RLS still applies: participants only).
create or replace function public.my_unread_counts()
returns table (enquiry_id uuid, unread bigint)
language sql stable set search_path = public as $$
  select m.enquiry_id, count(*)::bigint
  from public.project_messages m
  where m.read_at is null and m.sender_id <> auth.uid()
  group by m.enquiry_id;
$$;
revoke all on function public.my_unread_counts() from public, anon;
grant execute on function public.my_unread_counts() to authenticated;

commit;
-- Verify (paste after running; evidence for QC):
--   select tablename,policyname,cmd,roles from pg_policies
--    where tablename in ('enquiries','project_messages') order by 1,2;
--   select policyname,cmd,roles from pg_policies
--    where schemaname='storage' and tablename='objects'
--      and policyname like 'project attachments%';
--   select id,public,file_size_limit,allowed_mime_types from storage.buckets
--    where id='project-attachments';
--   select conname from pg_constraint
--    where conrelid='public.project_messages'::regclass order by 1;
-- Rollback: drop table public.project_messages; delete bucket policies/bucket;
-- brief columns + discussion_status are additive and may stay.
