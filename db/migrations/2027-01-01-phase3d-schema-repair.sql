-- Phase 3D SCHEMA REPAIR (staging only). Run this FULL file once in the
-- staging SQL Editor (project xeipjbfdqdfwfnjoueur). Do NOT shorten it:
-- triggers/RPC are the immutability + atomic-accept protection.
--
-- Why: on 2027-01-01 an ad-hoc quotations/agreements schema was created in
-- the SQL Editor (amount/title/scope, status draft/sent/accepted/rejected,
-- agreements without snapshot). The frontend expects the Phase 3D schema
-- (version, line_items, total_minor, expires_at, status issued/superseded/
-- declined/changes_requested, agreements.snapshot/accepted_by), so every
-- quotation query failed with 42703 (column does not exist) and the panel
-- showed "Quotations are being set up".
--
-- Safety: if the wrong-schema tables contain ANY rows this script aborts
-- and changes nothing (manual data migration would be needed). They were
-- verified empty (0 rows) when created. If the correct schema is already
-- present, the script is idempotent and simply re-asserts it.
begin;

do $repair$
declare n bigint;
begin
  if to_regclass('public.quotations') is not null
     and not exists (select 1 from information_schema.columns
       where table_schema='public' and table_name='quotations'
         and column_name='version') then
    execute 'select count(*) from public.quotations' into n;
    if n > 0 then
      raise exception 'quotations has % rows in the wrong schema; aborting repair, no changes made', n;
    end if;
    drop function if exists public.accept_quotation(uuid);
    drop table public.agreements cascade;
    drop table public.quotations cascade;
  elsif to_regclass('public.agreements') is not null
     and not exists (select 1 from information_schema.columns
       where table_schema='public' and table_name='agreements'
         and column_name='snapshot') then
    execute 'select count(*) from public.agreements' into n;
    if n > 0 then
      raise exception 'agreements has % rows in the wrong schema; aborting repair, no changes made', n;
    end if;
    drop function if exists public.accept_quotation(uuid);
    drop table public.agreements cascade;
  end if;
end $repair$;

-- ===== Correct Phase 3D schema (same as phase3d-qc-corrections) =====

create table if not exists public.quotations (
  id uuid primary key default gen_random_uuid(),
  enquiry_id uuid not null references public.enquiries(id) on delete cascade,
  creator_id uuid not null references public.profiles(id) on delete cascade,
  version integer not null,
  status text not null default 'issued'
    check (status in ('issued','superseded','accepted','declined','changes_requested')),
  currency text not null default 'INR' check (currency in ('INR','USD','AED','EUR','GBP')),
  line_items jsonb not null,
  total_minor bigint not null check (total_minor > 0),
  deliverables text,
  milestones text,
  revision_rounds integer not null default 2 check (revision_rounds between 0 and 20),
  deadline date,
  expires_at timestamptz not null,
  inclusions text,
  exclusions text,
  rights_terms text,
  source_file_terms text,
  note text,
  client_note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (enquiry_id, version)
);
create unique index if not exists quotations_one_issued_idx
  on public.quotations (enquiry_id) where status = 'issued';
create unique index if not exists quotations_one_accepted_idx
  on public.quotations (enquiry_id) where status = 'accepted';
create index if not exists quotations_enquiry_idx
  on public.quotations (enquiry_id, version desc);

create table if not exists public.agreements (
  id uuid primary key default gen_random_uuid(),
  enquiry_id uuid not null unique references public.enquiries(id) on delete cascade,
  quotation_id uuid not null unique references public.quotations(id) on delete restrict,
  client_id uuid not null references public.profiles(id) on delete cascade,
  creator_id uuid not null references public.profiles(id) on delete cascade,
  snapshot jsonb not null,
  accepted_by uuid not null references public.profiles(id),
  accepted_at timestamptz not null default now()
);

-- Issue: server assigns version, supersedes prior unaccepted quote, validates
-- line items sum exactly to total_minor (integer minor units, no float money).
create or replace function public.quotations_before_insert()
returns trigger language plpgsql set search_path = public as $$
declare e record; item jsonb; sum_minor bigint := 0; n integer := 0;
begin
  select * into e from public.enquiries where id = new.enquiry_id;
  if not found then raise exception 'enquiry not found' using errcode = '42501'; end if;
  if auth.uid() is null or auth.uid() <> e.creator_id or new.creator_id <> e.creator_id then
    raise exception 'only the assigned creator can issue a quotation' using errcode = '42501';
  end if;
  if coalesce(e.discussion_status,'discussing') <> 'discussing' then
    raise exception 'discussion is closed' using errcode = '42501';
  end if;
  if exists (select 1 from public.agreements a where a.enquiry_id = new.enquiry_id) then
    raise exception 'an agreement already exists for this project' using errcode = '42501';
  end if;
  if new.expires_at <= now() then
    raise exception 'quotation expiry must be in the future' using errcode = '22023';
  end if;
  if new.deadline is not null
     and new.deadline < (now() at time zone 'Asia/Kolkata')::date then
    raise exception 'delivery deadline cannot be in the past' using errcode = '22023';
  end if;
  if jsonb_typeof(new.line_items) <> 'array'
     or jsonb_array_length(new.line_items) < 1
     or jsonb_array_length(new.line_items) > 30 then
    raise exception 'quotation needs 1-30 line items' using errcode = '22023';
  end if;
  for item in select * from jsonb_array_elements(new.line_items) loop
    if coalesce(btrim(item->>'description'),'') = ''
       or char_length(item->>'description') > 200
       or (item->>'amount_minor') !~ '^[0-9]+$'
       or (item->>'amount_minor')::bigint <= 0 then
      raise exception 'invalid quotation line item' using errcode = '22023';
    end if;
    sum_minor := sum_minor + (item->>'amount_minor')::bigint; n := n + 1;
  end loop;
  if sum_minor <> new.total_minor then
    raise exception 'line items do not add up to the total' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtext('quotation:' || new.enquiry_id::text));
  update public.quotations set status = 'superseded', updated_at = now()
   where enquiry_id = new.enquiry_id and status = 'issued';
  select coalesce(max(version),0) + 1 into new.version
    from public.quotations where enquiry_id = new.enquiry_id;
  new.status := 'issued'; new.client_note := null;
  new.created_at := now(); new.updated_at := now();
  return new;
end $$;
drop trigger if exists quotations_before_insert on public.quotations;
create trigger quotations_before_insert before insert on public.quotations
  for each row execute function public.quotations_before_insert();

-- Immutability + allowed transitions only. Accepted is reachable ONLY from
-- accept_quotation() (sets app.accepting_quotation for the transaction).
create or replace function public.protect_quotation()
returns trigger language plpgsql set search_path = public as $$
declare e record;
begin
  if new.id is distinct from old.id or new.enquiry_id is distinct from old.enquiry_id
     or new.creator_id is distinct from old.creator_id
     or new.version is distinct from old.version
     or new.currency is distinct from old.currency
     or new.line_items is distinct from old.line_items
     or new.total_minor is distinct from old.total_minor
     or new.deliverables is distinct from old.deliverables
     or new.milestones is distinct from old.milestones
     or new.revision_rounds is distinct from old.revision_rounds
     or new.deadline is distinct from old.deadline
     or new.expires_at is distinct from old.expires_at
     or new.inclusions is distinct from old.inclusions
     or new.exclusions is distinct from old.exclusions
     or new.rights_terms is distinct from old.rights_terms
     or new.source_file_terms is distinct from old.source_file_terms
     or new.note is distinct from old.note
     or new.created_at is distinct from old.created_at then
    raise exception 'quotation terms are immutable; issue a new version' using errcode = '42501';
  end if;
  if new.status is distinct from old.status then
    select * into e from public.enquiries where id = old.enquiry_id;
    if coalesce(e.discussion_status,'discussing') <> 'discussing' then
      raise exception 'discussion is closed; quotation actions are not allowed'
        using errcode = '42501';
    end if;
    if old.status <> 'issued' then
      raise exception 'only a current issued quotation can change status' using errcode = '42501';
    end if;
    if new.status = 'superseded' then
      if auth.uid() is distinct from old.creator_id then
        raise exception 'only the creator supersedes a quotation' using errcode = '42501';
      end if;
    elsif new.status in ('declined','changes_requested') then
      if auth.uid() is distinct from e.client_id then
        raise exception 'only the assigned client can respond to a quotation' using errcode = '42501';
      end if;
    elsif new.status = 'accepted' then
      if coalesce(current_setting('app.accepting_quotation', true),'') <> '1' then
        raise exception 'accept via accept_quotation()' using errcode = '42501';
      end if;
    else
      raise exception 'invalid quotation transition' using errcode = '42501';
    end if;
  elsif new.client_note is distinct from old.client_note then
    select * into e from public.enquiries where id = old.enquiry_id;
    if coalesce(e.discussion_status,'discussing') <> 'discussing' then
      raise exception 'discussion is closed; quotation actions are not allowed'
        using errcode = '42501';
    end if;
    if auth.uid() is distinct from e.client_id then
      raise exception 'only the assigned client can add a response note' using errcode = '42501';
    end if;
  end if;
  new.updated_at := now();
  return new;
end $$;
drop trigger if exists protect_quotation on public.quotations;
create trigger protect_quotation before update on public.quotations
  for each row execute function public.protect_quotation();

alter table public.quotations enable row level security;
revoke all on table public.quotations from public, anon;
grant select, insert, update on table public.quotations to authenticated;
drop policy if exists "quotations read participants" on public.quotations;
create policy "quotations read participants" on public.quotations
  for select to authenticated using (exists (
    select 1 from public.enquiries e where e.id = enquiry_id
      and auth.uid() in (e.client_id, e.creator_id)));
drop policy if exists "quotations insert creator" on public.quotations;
create policy "quotations insert creator" on public.quotations
  for insert to authenticated with check (
    creator_id = auth.uid() and exists (
      select 1 from public.enquiries e where e.id = enquiry_id
        and e.creator_id = auth.uid()));
drop policy if exists "quotations update participants" on public.quotations;
create policy "quotations update participants" on public.quotations
  for update to authenticated
  using (exists (select 1 from public.enquiries e where e.id = enquiry_id
           and auth.uid() in (e.client_id, e.creator_id)))
  with check (exists (select 1 from public.enquiries e where e.id = enquiry_id
           and auth.uid() in (e.client_id, e.creator_id)));

alter table public.agreements enable row level security;
revoke all on table public.agreements from public, anon;
grant select on table public.agreements to authenticated;
drop policy if exists "agreements read participants" on public.agreements;
create policy "agreements read participants" on public.agreements
  for select to authenticated
  using (auth.uid() in (client_id, creator_id));
-- No direct insert/update/delete grants: agreements are created only by
-- accept_quotation() below.

-- Atomic, idempotent acceptance: exactly one agreement per enquiry, even
-- under concurrent accepts. Expired/superseded/nonparticipant rejected.
create or replace function public.accept_quotation(p_quotation_id uuid)
returns public.agreements
language plpgsql security definer set search_path = public as $$
declare q record; e record; a public.agreements;
begin
  if auth.uid() is null then raise exception 'sign in required' using errcode = '42501'; end if;
  select * into q from public.quotations where id = p_quotation_id for update;
  if not found then raise exception 'quotation not found' using errcode = '42501'; end if;
  select * into e from public.enquiries where id = q.enquiry_id for update;
  if auth.uid() <> e.client_id then
    raise exception 'only the assigned client can accept this quotation' using errcode = '42501';
  end if;
  select * into a from public.agreements where enquiry_id = q.enquiry_id;
  if found then
    if a.quotation_id = q.id then return a; end if; -- idempotent retry
    raise exception 'another quotation was already accepted for this project'
      using errcode = '42501';
  end if;
  if q.status <> 'issued' then
    raise exception 'this quotation is no longer current' using errcode = '42501';
  end if;
  if q.expires_at <= now() then
    raise exception 'this quotation has expired' using errcode = '42501';
  end if;
  if coalesce(e.discussion_status,'discussing') <> 'discussing' then
    raise exception 'discussion is closed' using errcode = '42501';
  end if;
  perform set_config('app.accepting_quotation','1',true);
  update public.quotations set status = 'accepted' where id = q.id;
  insert into public.agreements
    (enquiry_id, quotation_id, client_id, creator_id, snapshot, accepted_by)
  values (q.enquiry_id, q.id, e.client_id, e.creator_id,
    jsonb_build_object(
      'project_title', e.need, 'project_type', e.project_type,
      'client_name', e.client_name, 'creator_name', e.creator_name,
      'brief_budget', e.budget, 'brief_timeline', e.timeline,
      'quotation_version', q.version, 'currency', q.currency,
      'line_items', q.line_items, 'total_minor', q.total_minor,
      'deliverables', q.deliverables, 'milestones', q.milestones,
      'revision_rounds', q.revision_rounds, 'deadline', q.deadline,
      'expires_at', q.expires_at, 'inclusions', q.inclusions,
      'exclusions', q.exclusions, 'rights_terms', q.rights_terms,
      'source_file_terms', q.source_file_terms, 'note', q.note),
    auth.uid())
  returning * into a;
  return a;
end $$;
revoke all on function public.accept_quotation(uuid) from public, anon;
grant execute on function public.accept_quotation(uuid) to authenticated;

commit;
-- Verify after running (evidence for QC; all must return rows):
--   select column_name from information_schema.columns
--    where table_schema='public' and table_name='quotations'
--      and column_name in ('version','line_items','total_minor','expires_at','client_note');
--   select column_name from information_schema.columns
--    where table_schema='public' and table_name='agreements'
--      and column_name in ('snapshot','accepted_by','accepted_at');
--   select tablename,policyname,cmd,roles from pg_policies
--    where tablename in ('quotations','agreements') order by 1,2;
--   select proname,prosecdef from pg_proc where proname='accept_quotation';
-- Then in the app (Ctrl+Shift+R): Creator opens discussion -> Quotation &
-- Agreement shows the Create quotation form (not "being set up"); issue a
-- quote -> Client sees Quotation v1 card with Accept/Request Changes/Decline.
-- Rollback: drop function public.accept_quotation(uuid);
--   drop table public.agreements; drop table public.quotations;
