-- Phase 3F Closure / cancellation / issue flag (STAGING ONLY
-- xeipjbfdqdfwfnjoueur). Plan: Phase 3 PDF 03F — completion is a
-- deliberate auditable action; client approves final submission and
-- server marks Completed only when required milestones/deliverables are
-- approved; read-only summary with accepted terms, final version and
-- timestamps. Before agreement: client withdraw / creator decline
-- (existing, unchanged). After agreement: cancellation requires a
-- reason and mutual acknowledgment; audit preserved; no deletion of
-- agreed history. Dispute/support flag records reason, evidence link,
-- participants and state and blocks conflicting terminal transitions.
-- Optional private feedback after completion; no public reviews,
-- ratings, ranking or fabricated metrics. NO payments, refunds,
-- payouts, escrow or settlement of any kind; SafeStart stays a demo.
-- Lessons applied: FULL file only; all writes via SECURITY DEFINER
-- RPCs with workspace row locks; participant SELECT-only RLS on new
-- tables; terminal states enforced in DB (message insert already
-- requires discussion_status='discussing', so completed/cancelled
-- threads become read-only while history + read receipts remain).
-- Production untouched. No data deleted. Idempotent / safe to re-run.
begin;

-- ============ Workspace lifecycle extension ============
alter table public.project_workspaces
  add column if not exists completed_at timestamptz,
  add column if not exists completed_by uuid,
  add column if not exists completion_note text
    check (completion_note is null or char_length(completion_note) <= 2000),
  add column if not exists cancellation_requested_by uuid,
  add column if not exists cancellation_requested_at timestamptz,
  add column if not exists cancellation_reason text
    check (cancellation_reason is null or char_length(cancellation_reason) <= 2000),
  add column if not exists pre_cancellation_status text,
  add column if not exists cancellation_responded_by uuid,
  add column if not exists cancellation_responded_at timestamptz,
  add column if not exists cancellation_response text
    check (cancellation_response is null
           or cancellation_response in ('accepted','declined')),
  add column if not exists cancellation_response_note text
    check (cancellation_response_note is null
           or char_length(cancellation_response_note) <= 2000),
  add column if not exists cancelled_at timestamptz;

-- Status vocabulary: add cancellation_requested / completed / cancelled.
-- Drop whatever status CHECK exists (name may differ live), re-add.
do $$
declare r record;
begin
  for r in select conname from pg_constraint
           where conrelid = 'public.project_workspaces'::regclass
             and contype = 'c'
             and pg_get_constraintdef(oid) like '%in_progress%'
  loop
    execute format('alter table public.project_workspaces drop constraint %I',
                   r.conname);
  end loop;
end $$;
alter table public.project_workspaces
  drop constraint if exists project_workspaces_status_ck;
alter table public.project_workspaces
  add constraint project_workspaces_status_ck check (status in
    ('in_progress','in_review','revision_requested','delivered',
     'cancellation_requested','completed','cancelled'));

-- ============ Issue / support flag + private feedback ============
create table if not exists public.project_issues (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.project_workspaces(id),
  enquiry_id uuid not null references public.enquiries(id),
  reported_by uuid not null,
  category text not null check (category in
    ('delivery','quality','communication','scope','other')),
  reason text not null check (char_length(btrim(reason)) between 1 and 2000),
  evidence_url text check (evidence_url is null
    or evidence_url ~ '^https://[^[:space:]]+$'),
  status text not null default 'open'
    check (status in ('open','resolved','withdrawn')),
  resolved_by uuid,
  resolved_at timestamptz,
  resolution_note text check (resolution_note is null
    or char_length(resolution_note) <= 2000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists idx_project_issues_ws
  on public.project_issues(workspace_id, status, created_at);

create table if not exists public.project_feedback (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.project_workspaces(id),
  enquiry_id uuid not null references public.enquiries(id),
  author_id uuid not null,
  feedback text not null
    check (char_length(btrim(feedback)) between 1 and 2000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workspace_id, author_id)
);

-- Participant SELECT only; all writes via RPC below.
do $$
declare t text; r record;
begin
  foreach t in array array['project_issues','project_feedback'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on table public.%I from public, anon, authenticated', t);
    execute format('grant select on table public.%I to authenticated', t);
    for r in select policyname from pg_policies
             where schemaname='public' and tablename=t loop
      execute format('drop policy %I on public.%I', r.policyname, t);
    end loop;
  end loop;
end $$;
create policy project_issues_select_participants on public.project_issues
  for select to authenticated using (exists (
    select 1 from public.project_workspaces w where w.id = workspace_id
      and auth.uid() in (w.client_id, w.creator_id)));
create policy project_feedback_select_participants on public.project_feedback
  for select to authenticated using (exists (
    select 1 from public.project_workspaces w where w.id = workspace_id
      and auth.uid() in (w.client_id, w.creator_id)));

-- ============ Freeze guard: no delivery/review/note while closing ====
-- Triggers (not RPC rewrites) so the verified 3E/QC submit+review code
-- is untouched. Idempotent submit retry returns before any insert, so
-- retries after closure still return the existing version.
create or replace function public.ws_freeze_guard()
returns trigger language plpgsql set search_path = public as $$
declare st text;
begin
  if auth.uid() is null
     and current_user in ('postgres','service_role','supabase_admin') then
    return new;
  end if;
  select status into st from public.project_workspaces
   where id = new.workspace_id;
  -- Branch per table and read event_type via to_jsonb: deliveries and
  -- reviews rows have no event_type field, and direct new.event_type
  -- access raises 42703 for them (live probe failure 2027-01-02).
  if tg_table_name = 'workspace_deliveries' then
    if st in ('completed','cancelled','cancellation_requested','delivered') then
      raise exception 'this project is %; no new delivery versions can be submitted', st
        using errcode='42501';
    end if;
  elsif tg_table_name = 'workspace_reviews' then
    if st in ('completed','cancelled','cancellation_requested','delivered') then
      raise exception 'this project is %; its versions can no longer be reviewed', st
        using errcode='42501';
    end if;
  elsif tg_table_name = 'workspace_events' then
    if to_jsonb(new)->>'event_type' = 'status_note'
       and st in ('completed','cancelled','cancellation_requested') then
      raise exception 'this project is %; status notes are closed', st
        using errcode='42501';
    end if;
  end if;
  return new;
end $$;
drop trigger if exists trg_ws_deliveries_freeze on public.workspace_deliveries;
create trigger trg_ws_deliveries_freeze before insert
  on public.workspace_deliveries
  for each row execute function public.ws_freeze_guard();
drop trigger if exists trg_ws_reviews_freeze on public.workspace_reviews;
create trigger trg_ws_reviews_freeze before insert
  on public.workspace_reviews
  for each row execute function public.ws_freeze_guard();
drop trigger if exists trg_ws_events_freeze on public.workspace_events;
create trigger trg_ws_events_freeze before insert
  on public.workspace_events
  for each row execute function public.ws_freeze_guard();

-- ============ Discussion terminal states completed/cancelled ==========
-- Message insert already requires 'discussing' (read-only after close);
-- quotation/reply guards already require 'discussing'. Extend the
-- status vocabulary and the transition guard: discussing -> completed
-- only by the client AND only when the workspace is already completed
-- (set atomically by complete_project); discussing -> cancelled only
-- by a participant AND only when the workspace is already cancelled
-- (set atomically by respond_cancellation). Direct API cannot fake a
-- terminal discussion state. Withdrawn/declined rules unchanged, and
-- the no-close-after-agreement trigger still blocks those two.
alter table public.enquiries
  drop constraint if exists enquiries_discussion_status_ck;
alter table public.enquiries
  add constraint enquiries_discussion_status_ck
  check (discussion_status in ('discussing','declined','withdrawn',
         'cancelled','completed')) not valid;

create or replace function public.enquiries_update_guard()
returns trigger language plpgsql set search_path = public as $$
begin
  if auth.uid() is null
     and current_user in ('postgres', 'service_role', 'supabase_admin') then
    new.updated_at := now();
    return new;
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
    if coalesce(old.discussion_status, 'discussing') = 'discussing'
       and ((new.discussion_status = 'declined'
             and auth.uid() = old.creator_id)
         or (new.discussion_status = 'withdrawn'
             and auth.uid() = old.client_id)
         or (new.discussion_status = 'completed'
             and auth.uid() = old.client_id
             and exists (select 1 from public.project_workspaces w
                         where w.enquiry_id = old.id
                           and w.status = 'completed'))
         or (new.discussion_status = 'cancelled'
             and exists (select 1 from public.project_workspaces w
                         where w.enquiry_id = old.id
                           and w.status = 'cancelled'))) then
      null; -- allowed transition
    else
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

-- Closed projects accept no new attachment uploads either; existing
-- files stay downloadable by participants (history retained).
drop policy if exists pa_insert on storage.objects;
create policy pa_insert on storage.objects for insert to authenticated
 with check (bucket_id='project-attachments'
  and (storage.foldername(name))[2]=auth.uid()::text
  and (storage.foldername(name))[1] ~ '^[0-9a-f-]{36}$'
  and exists(select 1 from public.enquiries e
    where e.id=((storage.foldername(name))[1])::uuid
      and (e.client_id=auth.uid() or e.creator_id=auth.uid())
      and coalesce(e.discussion_status,'discussing')='discussing'));

-- Helper: ensure + lock workspace for closure RPCs.
create or replace function public.ws_lock_ensure(p_enquiry_id uuid)
returns public.project_workspaces
language plpgsql security definer set search_path = public as $$
declare w public.project_workspaces;
begin
  perform public.ensure_workspace(p_enquiry_id);
  w := public.ws_lock(p_enquiry_id);
  return w;
end $$;
revoke all on function public.ws_lock_ensure(uuid)
  from public, anon, authenticated;

-- ============ complete_project: client, delivered only, idempotent ====
create or replace function public.complete_project(
  p_enquiry_id uuid, p_note text)
returns public.project_workspaces
language plpgsql security definer set search_path = public as $$
declare w public.project_workspaces;
begin
  w := public.ws_lock_ensure(p_enquiry_id);
  if auth.uid() <> w.client_id then
    raise exception 'only the client can confirm project completion'
      using errcode='42501'; end if;
  if w.status = 'completed' then return w; end if; -- idempotent repeat
  if w.status <> 'delivered' then
    raise exception 'project cannot be completed before all milestones are approved and delivered (current status: %)', w.status
      using errcode='42501'; end if;
  if exists (select 1 from public.workspace_milestones m
             where m.workspace_id = w.id and m.status <> 'approved')
     or not exists (select 1 from public.workspace_milestones m
                    where m.workspace_id = w.id) then
    raise exception 'all agreed milestones must be approved before completion'
      using errcode='42501'; end if;
  if exists (select 1 from public.project_issues i
             where i.workspace_id = w.id and i.status = 'open') then
    raise exception 'an open project issue must be resolved or withdrawn before completion'
      using errcode='42501'; end if;
  if p_note is not null and char_length(btrim(p_note)) > 2000 then
    raise exception 'completion note exceeds 2000 characters'
      using errcode='42501'; end if;
  update public.project_workspaces
     set status='completed', completed_at=now(), completed_by=auth.uid(),
         completion_note=nullif(btrim(coalesce(p_note,'')),''),
         updated_at=now()
   where id=w.id returning * into w;
  update public.enquiries set discussion_status='completed'
   where id=p_enquiry_id;
  insert into public.workspace_events (workspace_id, actor_id, event_type, detail)
  values (w.id, auth.uid(), 'project_completed',
          jsonb_build_object('note', w.completion_note));
  return w;
end $$;

-- ============ Cancellation: request + mutual acknowledgment ===========
create or replace function public.request_cancellation(
  p_enquiry_id uuid, p_reason text)
returns public.project_workspaces
language plpgsql security definer set search_path = public as $$
declare w public.project_workspaces;
begin
  w := public.ws_lock_ensure(p_enquiry_id);
  if w.status = 'cancellation_requested' then
    if w.cancellation_requested_by = auth.uid() then
      return w; -- idempotent repeat by requester; reason unchanged
    end if;
    raise exception 'a cancellation request is already awaiting your response'
      using errcode='42501';
  end if;
  if w.status in ('completed','cancelled') then
    raise exception 'this project is already % and cannot be cancelled', w.status
      using errcode='42501'; end if;
  if w.status = 'delivered' then
    raise exception 'all milestones are approved; confirm completion instead of cancelling, or report a project issue'
      using errcode='42501'; end if;
  if nullif(btrim(coalesce(p_reason,'')),'') is null then
    raise exception 'a written cancellation reason is required'
      using errcode='42501'; end if;
  if char_length(btrim(p_reason)) > 2000 then
    raise exception 'cancellation reason exceeds 2000 characters'
      using errcode='42501'; end if;
  update public.project_workspaces
     set pre_cancellation_status=status, status='cancellation_requested',
         cancellation_requested_by=auth.uid(),
         cancellation_requested_at=now(),
         cancellation_reason=btrim(p_reason),
         cancellation_responded_by=null, cancellation_responded_at=null,
         cancellation_response=null, cancellation_response_note=null,
         cancelled_at=null, updated_at=now()
   where id=w.id returning * into w;
  insert into public.workspace_events (workspace_id, actor_id, event_type, detail)
  values (w.id, auth.uid(), 'cancellation_requested',
          jsonb_build_object('reason', w.cancellation_reason,
                             'from_status', w.pre_cancellation_status));
  return w;
end $$;

create or replace function public.respond_cancellation(
  p_enquiry_id uuid, p_accept boolean, p_note text)
returns public.project_workspaces
language plpgsql security definer set search_path = public as $$
declare w public.project_workspaces;
begin
  w := public.ws_lock_ensure(p_enquiry_id);
  -- Idempotent repeats of the same response by the same responder.
  if w.status = 'cancelled' and p_accept
     and w.cancellation_response = 'accepted'
     and w.cancellation_responded_by = auth.uid() then
    return w; end if;
  if w.status <> 'cancellation_requested'
     and not p_accept
     and w.cancellation_response = 'declined'
     and w.cancellation_responded_by = auth.uid()
     and w.status = coalesce(w.pre_cancellation_status, w.status) then
    return w; end if;
  if w.status <> 'cancellation_requested' then
    raise exception 'there is no pending cancellation request to respond to'
      using errcode='42501'; end if;
  if auth.uid() = w.cancellation_requested_by then
    raise exception 'the other participant must acknowledge or decline this cancellation request'
      using errcode='42501'; end if;
  if p_note is not null and char_length(btrim(p_note)) > 2000 then
    raise exception 'response note exceeds 2000 characters'
      using errcode='42501'; end if;
  if p_accept then
    if exists (select 1 from public.project_issues i
               where i.workspace_id = w.id and i.status = 'open') then
      raise exception 'an open project issue must be resolved or withdrawn before cancellation is acknowledged'
        using errcode='42501'; end if;
    update public.project_workspaces
       set status='cancelled', cancelled_at=now(),
           cancellation_responded_by=auth.uid(),
           cancellation_responded_at=now(),
           cancellation_response='accepted',
           cancellation_response_note=nullif(btrim(coalesce(p_note,'')),''),
           updated_at=now()
     where id=w.id returning * into w;
    update public.enquiries set discussion_status='cancelled'
     where id=p_enquiry_id;
    insert into public.workspace_events (workspace_id, actor_id, event_type, detail)
    values (w.id, auth.uid(), 'cancellation_accepted',
            jsonb_build_object('note', w.cancellation_response_note,
                               'reason', w.cancellation_reason));
  else
    update public.project_workspaces
       set status=coalesce(pre_cancellation_status,'in_progress'),
           cancellation_responded_by=auth.uid(),
           cancellation_responded_at=now(),
           cancellation_response='declined',
           cancellation_response_note=nullif(btrim(coalesce(p_note,'')),''),
           updated_at=now()
     where id=w.id returning * into w;
    insert into public.workspace_events (workspace_id, actor_id, event_type, detail)
    values (w.id, auth.uid(), 'cancellation_declined',
            jsonb_build_object('note', w.cancellation_response_note,
                               'reason', w.cancellation_reason,
                               'restored_status', w.status));
  end if;
  return w;
end $$;

-- ============ Issue flag: report / resolve / withdraw =================
create or replace function public.report_project_issue(
  p_enquiry_id uuid, p_category text, p_reason text, p_evidence_url text)
returns public.project_issues
language plpgsql security definer set search_path = public as $$
declare w public.project_workspaces; i public.project_issues;
begin
  w := public.ws_lock_ensure(p_enquiry_id);
  if p_category not in ('delivery','quality','communication','scope','other') then
    raise exception 'invalid issue category' using errcode='42501'; end if;
  if nullif(btrim(coalesce(p_reason,'')),'') is null then
    raise exception 'a written issue reason is required' using errcode='42501'; end if;
  if char_length(btrim(p_reason)) > 2000 then
    raise exception 'issue reason exceeds 2000 characters' using errcode='42501'; end if;
  if nullif(btrim(coalesce(p_evidence_url,'')),'') is not null
     and btrim(p_evidence_url) !~ '^https://[^[:space:]]+$' then
    raise exception 'evidence link must be a valid https link' using errcode='42501'; end if;
  insert into public.project_issues
    (workspace_id, enquiry_id, reported_by, category, reason, evidence_url)
  values (w.id, p_enquiry_id, auth.uid(), p_category, btrim(p_reason),
          nullif(btrim(coalesce(p_evidence_url,'')),''))
  returning * into i;
  insert into public.workspace_events (workspace_id, actor_id, event_type, detail)
  values (w.id, auth.uid(), 'issue_reported',
          jsonb_build_object('issue_id', i.id, 'category', i.category,
                             'reason', i.reason));
  update public.project_workspaces set updated_at=now() where id=w.id;
  return i;
end $$;

create or replace function public.resolve_project_issue(
  p_issue_id uuid, p_action text, p_note text)
returns public.project_issues
language plpgsql security definer set search_path = public as $$
declare i public.project_issues; w public.project_workspaces;
begin
  if auth.uid() is null then
    raise exception 'sign in required' using errcode='42501'; end if;
  if p_action not in ('resolved','withdrawn') then
    raise exception 'invalid issue action' using errcode='42501'; end if;
  select * into i from public.project_issues where id = p_issue_id;
  if not found then
    raise exception 'issue not found' using errcode='42501'; end if;
  select * into w from public.project_workspaces
   where id = i.workspace_id for update;
  if auth.uid() not in (w.client_id, w.creator_id) then
    raise exception 'only project participants can access this issue'
      using errcode='42501'; end if;
  select * into i from public.project_issues where id = p_issue_id for update;
  if i.status <> 'open' then
    if i.status = p_action and i.resolved_by = auth.uid() then
      return i; -- idempotent repeat
    end if;
    raise exception 'this issue is already %', i.status using errcode='42501';
  end if;
  if p_action = 'withdrawn' and auth.uid() <> i.reported_by then
    raise exception 'only the participant who reported this issue can withdraw it'
      using errcode='42501'; end if;
  if p_action = 'resolved' and auth.uid() = i.reported_by then
    raise exception 'the other participant marks this issue resolved; you can withdraw your own report'
      using errcode='42501'; end if;
  if p_note is not null and char_length(btrim(p_note)) > 2000 then
    raise exception 'resolution note exceeds 2000 characters' using errcode='42501'; end if;
  update public.project_issues
     set status=p_action, resolved_by=auth.uid(), resolved_at=now(),
         resolution_note=nullif(btrim(coalesce(p_note,'')),''),
         updated_at=now()
   where id=i.id returning * into i;
  insert into public.workspace_events (workspace_id, actor_id, event_type, detail)
  values (w.id, auth.uid(),
          case when p_action='resolved' then 'issue_resolved'
               else 'issue_withdrawn' end,
          jsonb_build_object('issue_id', i.id, 'note', i.resolution_note));
  return i;
end $$;

-- ============ Private feedback after completion =======================
create or replace function public.submit_project_feedback(
  p_enquiry_id uuid, p_feedback text)
returns public.project_feedback
language plpgsql security definer set search_path = public as $$
declare w public.project_workspaces; f public.project_feedback;
begin
  w := public.ws_lock_ensure(p_enquiry_id);
  if w.status <> 'completed' then
    raise exception 'private feedback opens after project completion'
      using errcode='42501'; end if;
  if nullif(btrim(coalesce(p_feedback,'')),'') is null then
    raise exception 'feedback text required' using errcode='42501'; end if;
  if char_length(btrim(p_feedback)) > 2000 then
    raise exception 'feedback exceeds 2000 characters' using errcode='42501'; end if;
  select * into f from public.project_feedback
   where workspace_id=w.id and author_id=auth.uid();
  if found and f.feedback = btrim(p_feedback) then
    return f; -- idempotent repeat, no duplicate activity event
  end if;
  insert into public.project_feedback
    (workspace_id, enquiry_id, author_id, feedback)
  values (w.id, p_enquiry_id, auth.uid(), btrim(p_feedback))
  on conflict (workspace_id, author_id)
  do update set feedback=excluded.feedback, updated_at=now()
  returning * into f;
  insert into public.workspace_events (workspace_id, actor_id, event_type, detail)
  values (w.id, auth.uid(), 'feedback_submitted', '{}'::jsonb);
  return f;
end $$;

revoke all on function public.complete_project(uuid,text) from public, anon;
revoke all on function public.request_cancellation(uuid,text) from public, anon;
revoke all on function public.respond_cancellation(uuid,boolean,text) from public, anon;
revoke all on function public.report_project_issue(uuid,text,text,text) from public, anon;
revoke all on function public.resolve_project_issue(uuid,text,text) from public, anon;
revoke all on function public.submit_project_feedback(uuid,text) from public, anon;
grant execute on function public.complete_project(uuid,text) to authenticated;
grant execute on function public.request_cancellation(uuid,text) to authenticated;
grant execute on function public.respond_cancellation(uuid,boolean,text) to authenticated;
grant execute on function public.report_project_issue(uuid,text,text,text) to authenticated;
grant execute on function public.resolve_project_issue(uuid,text,text) to authenticated;
grant execute on function public.submit_project_feedback(uuid,text) to authenticated;

commit;
notify pgrst, 'reload schema';
-- Verify after running FULL file on staging:
--   STAGING_TEST_PASSWORD=<dummy> python3 qc/phase3f_closure_probe.py
--   expect RESULT PASS; also rerun qc/phase3e_workspace_probe.py and
--   qc/phase3e_qc_corrections_probe.py (messaging-after-agreement checks
--   there run on non-closed projects and must still pass).
-- Before applying, phase3f probe must FAIL (RPCs 404) — never claim
-- pass early. No payment/refund/payout action exists in this phase.
