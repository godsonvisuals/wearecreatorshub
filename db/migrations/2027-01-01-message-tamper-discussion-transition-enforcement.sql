-- BUG-01 message tampering + BUG-02 closed-discussion reopen (STAGING ONLY).
-- Independent QC 2027-01-01: 50 PASS / 2 FAIL. Live pre-fix probe
-- qc/message_tamper_discussion_transition_probe.py confirmed:
--  FAIL recipient PATCH project_messages body/attachment_*/created_at/
--       enquiry_id -> 200 changed; read_at could be cleared after set.
--  FAIL withdrawn/declined discussion_status -> 'discussing' by BOTH
--       participants -> 200; wrong-role transitions (client decline,
--       creator withdraw) -> 200; insert enquiry as 'withdrawn' -> 201.
-- Root cause: intended Phase 3C protect triggers/policies were in the
-- full migration file that was never run live (shortened SQL instead).
-- Frontend flows preserved (rebuild/app.js):
--  * read receipts: recipient-only UPDATE read_at, sender_id <> uid,
--    read_at IS NULL rows only (markLoadedRead).
--  * status: creator -> 'declined', client -> 'withdrawn', from
--    'discussing' only; no reopen UI, no 'cancelled' UI.
--  * legacy reply/quotation: creator-only UPDATE while discussing.
--  * enquiry insert: client only, no discussion_status sent (default).
--  * accept_quotation RPC does not update enquiries/project_messages.
-- Run FULL file in staging SQL Editor (xeipjbfdqdfwfnjoueur).
-- Production untouched. No data deleted. Idempotent / safe to re-run.
begin;

-- ============ BUG-01: project_messages immutability ============
-- Canonical policies: drop every existing policy on the table first
-- (permissive policies OR together; a leftover permissive UPDATE policy
-- is exactly how recipient tampering was possible).
do $$
declare r record;
begin
  for r in select policyname from pg_policies
           where schemaname = 'public' and tablename = 'project_messages'
  loop
    execute format('drop policy %I on public.project_messages', r.policyname);
  end loop;
end $$;

alter table public.project_messages enable row level security;
revoke all on table public.project_messages from public, anon;
revoke delete on table public.project_messages from authenticated;
grant select, insert, update on table public.project_messages to authenticated;

create policy project_messages_select_participants
  on public.project_messages for select to authenticated
  using (exists (select 1 from public.enquiries e
                 where e.id = enquiry_id
                   and auth.uid() in (e.client_id, e.creator_id)));

create policy project_messages_insert_participants
  on public.project_messages for insert to authenticated
  with check (sender_id = auth.uid()
    and exists (select 1 from public.enquiries e
                where e.id = enquiry_id
                  and auth.uid() in (e.client_id, e.creator_id)
                  and coalesce(e.discussion_status, 'discussing') = 'discussing'));

-- Only the recipient (the participant who did not send it) may UPDATE,
-- and the trigger below restricts that update to read_at only.
create policy project_messages_update_recipient_read
  on public.project_messages for update to authenticated
  using (sender_id <> auth.uid()
    and exists (select 1 from public.enquiries e
                where e.id = enquiry_id
                  and auth.uid() in (e.client_id, e.creator_id)))
  with check (sender_id <> auth.uid()
    and exists (select 1 from public.enquiries e
                where e.id = enquiry_id
                  and auth.uid() in (e.client_id, e.creator_id)));

-- New messages are always unread and server-timestamped.
create or replace function public.project_messages_insert_guard()
returns trigger language plpgsql set search_path = public as $$
begin
  if auth.uid() is null
     and current_user in ('postgres', 'service_role', 'supabase_admin') then
    return new;
  end if;
  new.read_at := null;
  new.created_at := now();
  return new;
end $$;
drop trigger if exists trg_project_messages_insert_guard on public.project_messages;
create trigger trg_project_messages_insert_guard
  before insert on public.project_messages
  for each row execute function public.project_messages_insert_guard();

-- UPDATE: only read_at may change, only by the recipient participant,
-- only NULL -> timestamp (server-stamped, no backdating, never cleared).
-- Body, sender, enquiry, attachment metadata, client_msg_id and the
-- original timestamp are frozen for everyone, sender included.
create or replace function public.project_messages_update_guard()
returns trigger language plpgsql set search_path = public as $$
begin
  if auth.uid() is null
     and current_user in ('postgres', 'service_role', 'supabase_admin') then
    return new;  -- SQL Editor / service role administration only
  end if;
  if (new.id, new.enquiry_id, new.sender_id, new.body,
      new.attachment_path, new.attachment_name, new.attachment_type,
      new.attachment_size, new.client_msg_id, new.created_at)
     is distinct from
     (old.id, old.enquiry_id, old.sender_id, old.body,
      old.attachment_path, old.attachment_name, old.attachment_type,
      old.attachment_size, old.client_msg_id, old.created_at) then
    raise exception 'message content cannot be changed' using errcode = '42501';
  end if;
  if auth.uid() is null or auth.uid() = old.sender_id
     or not exists (select 1 from public.enquiries e
                    where e.id = old.enquiry_id
                      and auth.uid() in (e.client_id, e.creator_id)) then
    raise exception 'only the message recipient can mark it read'
      using errcode = '42501';
  end if;
  if new.read_at is distinct from old.read_at then
    if old.read_at is not null or new.read_at is null then
      raise exception 'read status cannot be changed back' using errcode = '42501';
    end if;
    new.read_at := now();  -- server-stamped receipt
  end if;
  return new;
end $$;
drop trigger if exists trg_project_messages_update_guard on public.project_messages;
create trigger trg_project_messages_update_guard
  before update on public.project_messages
  for each row execute function public.project_messages_update_guard();

-- ============ BUG-02: discussion status transitions ============
-- Canonical INSERT/UPDATE policies on enquiries (SELECT left as-is).
do $$
declare r record;
begin
  for r in select policyname from pg_policies
           where schemaname = 'public' and tablename = 'enquiries'
             and cmd in ('INSERT', 'UPDATE')
  loop
    execute format('drop policy %I on public.enquiries', r.policyname);
  end loop;
end $$;

alter table public.enquiries enable row level security;
revoke all on table public.enquiries from public, anon;
grant select, insert, update on table public.enquiries to authenticated;

create policy enquiries_insert_client_only
  on public.enquiries for insert to authenticated
  with check (auth.uid() = client_id
    and client_id <> creator_id
    and reply is null and quotation is null
    and coalesce(discussion_status, 'discussing') = 'discussing'
    and public.profile_has_role(auth.uid(), 'Client')
    and public.profile_has_role(creator_id, 'Creator'));

create policy enquiries_update_participants
  on public.enquiries for update to authenticated
  using (auth.uid() in (client_id, creator_id))
  with check (auth.uid() in (client_id, creator_id));

-- Status vocabulary (NOT VALID: enforces new writes, never fails on
-- pre-existing rows). 'cancelled' kept in vocabulary as a closed state
-- although no UI produces it.
alter table public.enquiries
  drop constraint if exists enquiries_discussion_status_ck;
alter table public.enquiries
  add constraint enquiries_discussion_status_ck
  check (discussion_status in ('discussing', 'declined', 'withdrawn', 'cancelled'))
  not valid;

-- A new enquiry always starts discussing, with no reply/quotation.
create or replace function public.enquiries_insert_guard()
returns trigger language plpgsql set search_path = public as $$
begin
  if auth.uid() is null
     and current_user in ('postgres', 'service_role', 'supabase_admin') then
    return new;
  end if;
  if coalesce(new.discussion_status, 'discussing') <> 'discussing' then
    raise exception 'a new discussion must start as discussing'
      using errcode = '42501';
  end if;
  if new.reply is not null or new.quotation is not null then
    raise exception 'reply and quotation start empty' using errcode = '42501';
  end if;
  return new;
end $$;
drop trigger if exists trg_enquiries_insert_guard on public.enquiries;
create trigger trg_enquiries_insert_guard
  before insert on public.enquiries
  for each row execute function public.enquiries_insert_guard();

-- UPDATE rules:
--  * identity/brief fields frozen (participants cannot be swapped to
--    gain the other role's transition);
--  * reply/quotation: recipient creator only, and only while discussing
--    (closed discussions are read-only, matching the UI);
--  * discussion_status: discussing -> declined by creator only,
--    discussing -> withdrawn by client only. Closed states
--    (declined/withdrawn/cancelled) are terminal: no reopening, no
--    closed -> closed moves. Same-status updates of allowed fields
--    (creator reply/quotation while discussing) still work.
create or replace function public.enquiries_update_guard()
returns trigger language plpgsql set search_path = public as $$
begin
  if auth.uid() is null
     and current_user in ('postgres', 'service_role', 'supabase_admin') then
    new.updated_at := now();
    return new;  -- SQL Editor / service role administration only
  end if;
  if (new.id, new.client_id, new.creator_id, new.client_name, new.creator_name,
      new.need, new.budget, new.timeline, new.message, new.project_type,
      new.objective, new.deliverables, new.deadline, new.reference_url,
      new.created_at)
     is distinct from
     (old.id, old.client_id, old.creator_id, old.client_name, old.creator_name,
      old.need, old.budget, old.timeline, old.message, old.project_type,
      old.objective, old.deliverables, old.deadline, old.reference_url,
      old.created_at) then
    raise exception 'enquiry original fields cannot be changed'
      using errcode = '42501';
  end if;
  if auth.uid() is null
     or auth.uid() not in (old.client_id, old.creator_id) then
    raise exception 'only discussion participants can update this enquiry'
      using errcode = '42501';
  end if;
  if new.reply is distinct from old.reply
     or new.quotation is distinct from old.quotation then
    if auth.uid() is distinct from old.creator_id then
      raise exception 'only the recipient creator can reply or quote'
        using errcode = '42501';
    end if;
    if coalesce(old.discussion_status, 'discussing') <> 'discussing' then
      raise exception 'discussion is closed' using errcode = '42501';
    end if;
  end if;
  if new.discussion_status is distinct from old.discussion_status then
    if not (coalesce(old.discussion_status, 'discussing') = 'discussing'
            and ((new.discussion_status = 'declined'
                  and auth.uid() = old.creator_id)
              or (new.discussion_status = 'withdrawn'
                  and auth.uid() = old.client_id))) then
      raise exception 'invalid discussion status transition % -> %',
        old.discussion_status, new.discussion_status using errcode = '42501';
    end if;
  end if;
  new.updated_at := now();
  return new;
end $$;
drop trigger if exists trg_enquiries_update_guard on public.enquiries;
create trigger trg_enquiries_update_guard
  before update on public.enquiries
  for each row execute function public.enquiries_update_guard();

commit;
notify pgrst, 'reload schema';
-- Verify after running:
--   STAGING_TEST_PASSWORD=... python3 qc/message_tamper_discussion_transition_probe.py
--   expect RESULT PASS (recipient read_at, withdraw, decline, quotation
--   issue/accept, post-agreement messaging all preserved).
--   select tgname from pg_trigger where not tgisinternal
--     and tgrelid in ('public.enquiries'::regclass,
--                     'public.project_messages'::regclass) order by 1;
