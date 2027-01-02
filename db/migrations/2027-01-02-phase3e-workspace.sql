-- Phase 3E Project Workspace (STAGING ONLY xeipjbfdqdfwfnjoueur).
-- Plan: We_Are_Creators_Phase_3_Development_Plan.pdf 03E — one private
-- workspace per accepted agreement; milestones from agreed plan;
-- creator submits versioned review link/file + notes for a milestone;
-- client approves that exact version or requests revision with feedback;
-- revision rounds tracked; final delivery manifest; audit every
-- transition; staging label visible; NO auto-approval, payment release,
-- escrow or payout. Cancellation/closure is Phase 3F, not here.
-- Lessons applied: FULL file only (never shortened); all writes via
-- SECURITY DEFINER RPCs with row locks (stale/simultaneous review safe);
-- authenticated gets SELECT-only + participant RLS, so direct API
-- tampering (edit/delete delivery, wrong-role submit/approve, outsider
-- read) is blocked at database level, not by hiding buttons.
-- Delivery attachments reuse private project-attachments bucket with
-- path <enquiry_id>/<creator_id>/<file> (existing pa_* policies are
-- participant-only). Works publishing stays link-only; these are
-- private project files, a distinct thing.
-- Production untouched. No data deleted. Idempotent / safe to re-run.
begin;

-- ============ Tables ============
create table if not exists public.project_workspaces (
  id uuid primary key default gen_random_uuid(),
  agreement_id uuid not null unique references public.agreements(id),
  enquiry_id uuid not null unique references public.enquiries(id),
  client_id uuid not null,
  creator_id uuid not null,
  status text not null default 'in_progress'
    check (status in ('in_progress','in_review','revision_requested','delivered')),
  revision_rounds_total int not null default 0 check (revision_rounds_total between 0 and 20),
  revisions_used int not null default 0 check (revisions_used >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (client_id <> creator_id),
  check (revisions_used <= revision_rounds_total)
);
create table if not exists public.workspace_milestones (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.project_workspaces(id),
  position int not null check (position >= 1),
  title text not null check (char_length(title) between 1 and 300),
  status text not null default 'not_started'
    check (status in ('not_started','in_progress','in_review','revision_requested','approved')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workspace_id, position)
);
create table if not exists public.workspace_deliveries (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.project_workspaces(id),
  milestone_id uuid references public.workspace_milestones(id),
  version int not null check (version >= 1),
  title text not null check (char_length(title) between 1 and 300),
  delivery_url text check (delivery_url is null or delivery_url ~ '^https://[^[:space:]]+$'),
  note text check (note is null or char_length(note) <= 4000),
  attachment_path text, attachment_name text,
  attachment_type text, attachment_size bigint
    check (attachment_size is null or attachment_size between 1 and 10485760),
  submitted_by uuid not null,
  client_submission_id uuid not null,
  status text not null default 'in_review'
    check (status in ('in_review','approved','revision_requested','superseded')),
  created_at timestamptz not null default now(),
  unique (workspace_id, version),
  unique (submitted_by, client_submission_id),
  check (delivery_url is not null or attachment_path is not null)
);
create table if not exists public.workspace_reviews (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.project_workspaces(id),
  delivery_id uuid not null unique references public.workspace_deliveries(id),
  reviewer_id uuid not null,
  decision text not null check (decision in ('approved','revision_requested')),
  note text check (note is null or char_length(note) <= 4000),
  created_at timestamptz not null default now()
);
create table if not exists public.workspace_events (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.project_workspaces(id),
  actor_id uuid,
  event_type text not null check (char_length(event_type) between 1 and 60),
  detail jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists idx_ws_milestones_ws on public.workspace_milestones(workspace_id, position);
create index if not exists idx_ws_deliveries_ws on public.workspace_deliveries(workspace_id, version desc);
create index if not exists idx_ws_events_ws on public.workspace_events(workspace_id, created_at);

-- ============ RLS: participant SELECT only; writes via RPC ============
do $$
declare t text; r record;
begin
  foreach t in array array['project_workspaces','workspace_milestones',
    'workspace_deliveries','workspace_reviews','workspace_events'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on table public.%I from public, anon, authenticated', t);
    execute format('grant select on table public.%I to authenticated', t);
    for r in select policyname from pg_policies
             where schemaname='public' and tablename=t loop
      execute format('drop policy %I on public.%I', r.policyname, t);
    end loop;
  end loop;
end $$;
create policy ws_select_participants on public.project_workspaces
  for select to authenticated
  using (auth.uid() in (client_id, creator_id));
create policy ws_milestones_select on public.workspace_milestones
  for select to authenticated using (exists (
    select 1 from public.project_workspaces w where w.id=workspace_id
      and auth.uid() in (w.client_id, w.creator_id)));
create policy ws_deliveries_select on public.workspace_deliveries
  for select to authenticated using (exists (
    select 1 from public.project_workspaces w where w.id=workspace_id
      and auth.uid() in (w.client_id, w.creator_id)));
create policy ws_reviews_select on public.workspace_reviews
  for select to authenticated using (exists (
    select 1 from public.project_workspaces w where w.id=workspace_id
      and auth.uid() in (w.client_id, w.creator_id)));
create policy ws_events_select on public.workspace_events
  for select to authenticated using (exists (
    select 1 from public.project_workspaces w where w.id=workspace_id
      and auth.uid() in (w.client_id, w.creator_id)));

-- Helper: resolve + lock workspace for an enquiry, participant-checked.
create or replace function public.ws_lock(p_enquiry_id uuid)
returns public.project_workspaces
language plpgsql security definer set search_path = public as $$
declare w public.project_workspaces;
begin
  if auth.uid() is null then
    raise exception 'sign in required' using errcode='42501'; end if;
  select * into w from public.project_workspaces
   where enquiry_id = p_enquiry_id for update;
  if not found then
    raise exception 'workspace not found' using errcode='42501'; end if;
  if auth.uid() not in (w.client_id, w.creator_id) then
    raise exception 'only project participants can access this workspace'
      using errcode='42501'; end if;
  return w;
end $$;
revoke all on function public.ws_lock(uuid) from public, anon, authenticated;

-- ============ ensure_workspace: create once per agreement ============
create or replace function public.ensure_workspace(p_enquiry_id uuid)
returns public.project_workspaces
language plpgsql security definer set search_path = public as $$
declare
  a public.agreements; w public.project_workspaces;
  snap jsonb; plan text; line text; pos int := 0;
begin
  if auth.uid() is null then
    raise exception 'sign in required' using errcode='42501'; end if;
  select * into a from public.agreements where enquiry_id = p_enquiry_id;
  if not found then
    raise exception 'workspace opens only after agreement acceptance'
      using errcode='42501'; end if;
  if auth.uid() not in (a.client_id, a.creator_id) then
    raise exception 'only project participants can access this workspace'
      using errcode='42501'; end if;
  select * into w from public.project_workspaces where enquiry_id = p_enquiry_id;
  if found then return w; end if;
  snap := coalesce(a.snapshot, '{}'::jsonb);
  insert into public.project_workspaces
    (agreement_id, enquiry_id, client_id, creator_id, revision_rounds_total)
  values (a.id, a.enquiry_id, a.client_id, a.creator_id,
    least(20, greatest(0, coalesce((snap->>'revision_rounds')::int, 0))))
  on conflict (enquiry_id) do nothing
  returning * into w;
  if w.id is null then  -- concurrent creator won the race
    select * into w from public.project_workspaces where enquiry_id = p_enquiry_id;
    return w;
  end if;
  -- Milestones from agreed plan: one per line; fallback deliverables
  -- lines; fallback single Final delivery. Text is snapshot-frozen.
  plan := nullif(btrim(coalesce(snap->>'milestones','')), '');
  if plan is null then plan := nullif(btrim(coalesce(snap->>'deliverables','')), ''); end if;
  if plan is not null then
    for line in select btrim(x) from regexp_split_to_table(plan, E'[\n\r]+') x loop
      line := btrim(regexp_replace(line, '^\s*[-*0-9.)]+\s*', ''));
      if line <> '' and pos < 20 then
        pos := pos + 1;
        insert into public.workspace_milestones (workspace_id, position, title)
        values (w.id, pos, left(line, 300));
      end if;
    end loop;
  end if;
  if pos = 0 then
    insert into public.workspace_milestones (workspace_id, position, title)
    values (w.id, 1, 'Final delivery');
  end if;
  insert into public.workspace_events (workspace_id, actor_id, event_type, detail)
  values (w.id, auth.uid(), 'workspace_created',
          jsonb_build_object('milestones', greatest(pos,1)));
  return w;
end $$;

-- ============ submit_delivery: creator only, versioned, idempotent ============
create or replace function public.submit_delivery(
  p_enquiry_id uuid, p_milestone_id uuid, p_title text,
  p_delivery_url text, p_note text,
  p_attachment_path text, p_attachment_name text,
  p_attachment_type text, p_attachment_size bigint,
  p_client_submission_id uuid)
returns public.workspace_deliveries
language plpgsql security definer set search_path = public as $$
declare w public.project_workspaces; d public.workspace_deliveries; v int;
begin
  if p_client_submission_id is null then
    raise exception 'submission id required' using errcode='42501'; end if;
  w := public.ws_lock(p_enquiry_id);
  if auth.uid() <> w.creator_id then
    raise exception 'only the creator can submit a delivery' using errcode='42501'; end if;
  select * into d from public.workspace_deliveries
   where submitted_by = auth.uid()
     and client_submission_id = p_client_submission_id;
  if found then return d; end if;  -- idempotent retry, no duplicate version
  if p_title is null or btrim(p_title) = '' then
    raise exception 'delivery title required' using errcode='42501'; end if;
  if nullif(btrim(coalesce(p_delivery_url,'')),'') is null
     and nullif(btrim(coalesce(p_attachment_path,'')),'') is null then
    raise exception 'add a private review link or attach the delivery file'
      using errcode='42501'; end if;
  if nullif(btrim(coalesce(p_delivery_url,'')),'') is not null
     and btrim(p_delivery_url) !~ '^https://[^[:space:]]+$' then
    raise exception 'delivery link must be a valid https link' using errcode='42501'; end if;
  if nullif(btrim(coalesce(p_attachment_path,'')),'') is not null
     and p_attachment_path not like (p_enquiry_id::text || '/' || w.creator_id::text || '/%') then
    raise exception 'attachment must be uploaded inside this project'
      using errcode='42501'; end if;
  if p_milestone_id is not null and not exists (
      select 1 from public.workspace_milestones m
      where m.id = p_milestone_id and m.workspace_id = w.id) then
    raise exception 'milestone does not belong to this workspace' using errcode='42501'; end if;
  -- A newer version supersedes any still-unreviewed version, so a stale
  -- approval can never land on an old cut.
  update public.workspace_deliveries set status='superseded'
   where workspace_id = w.id and status = 'in_review';
  select coalesce(max(version),0)+1 into v
    from public.workspace_deliveries where workspace_id = w.id;
  insert into public.workspace_deliveries
    (workspace_id, milestone_id, version, title, delivery_url, note,
     attachment_path, attachment_name, attachment_type, attachment_size,
     submitted_by, client_submission_id)
  values (w.id, p_milestone_id, v, left(btrim(p_title),300),
    nullif(btrim(coalesce(p_delivery_url,'')),''),
    nullif(btrim(coalesce(p_note,'')),''),
    nullif(btrim(coalesce(p_attachment_path,'')),''),
    nullif(btrim(coalesce(p_attachment_name,'')),''),
    nullif(btrim(coalesce(p_attachment_type,'')),''),
    p_attachment_size, auth.uid(), p_client_submission_id)
  returning * into d;
  if p_milestone_id is not null then
    update public.workspace_milestones
       set status='in_review', updated_at=now() where id = p_milestone_id;
  end if;
  update public.project_workspaces
     set status='in_review', updated_at=now() where id = w.id;
  insert into public.workspace_events (workspace_id, actor_id, event_type, detail)
  values (w.id, auth.uid(), 'delivery_submitted',
          jsonb_build_object('version', v, 'title', d.title));
  return d;
end $$;

-- ============ review_delivery: client only, exact current version ============
create or replace function public.review_delivery(
  p_delivery_id uuid, p_decision text, p_note text)
returns public.workspace_deliveries
language plpgsql security definer set search_path = public as $$
declare d public.workspace_deliveries; w public.project_workspaces;
begin
  if auth.uid() is null then
    raise exception 'sign in required' using errcode='42501'; end if;
  if p_decision not in ('approved','revision_requested') then
    raise exception 'invalid review decision' using errcode='42501'; end if;
  select * into d from public.workspace_deliveries where id = p_delivery_id;
  if not found then
    raise exception 'delivery not found' using errcode='42501'; end if;
  -- Lock workspace first: simultaneous approve/revision serialize here,
  -- the loser then sees status <> in_review and is rejected.
  select * into w from public.project_workspaces
   where id = d.workspace_id for update;
  if auth.uid() <> w.client_id then
    raise exception 'only the client can review a delivery' using errcode='42501'; end if;
  select * into d from public.workspace_deliveries
   where id = p_delivery_id for update;
  if d.status <> 'in_review' then
    raise exception 'this version is no longer awaiting review (stale version)'
      using errcode='42501'; end if;
  if exists (select 1 from public.workspace_deliveries newer
             where newer.workspace_id = w.id and newer.version > d.version) then
    raise exception 'a newer version exists; review the current version'
      using errcode='42501'; end if;
  if p_decision = 'revision_requested' then
    if nullif(btrim(coalesce(p_note,'')),'') is null then
      raise exception 'written feedback is required to request a revision'
        using errcode='42501'; end if;
    if w.revisions_used >= w.revision_rounds_total then
      raise exception 'included revision rounds are used up; further changes need a separately accepted change order'
        using errcode='42501'; end if;
  end if;
  insert into public.workspace_reviews
    (workspace_id, delivery_id, reviewer_id, decision, note)
  values (w.id, d.id, auth.uid(), p_decision,
          nullif(btrim(coalesce(p_note,'')),''));
  update public.workspace_deliveries set status = p_decision
   where id = d.id returning * into d;
  if d.milestone_id is not null then
    update public.workspace_milestones
       set status = case when p_decision='approved' then 'approved'
                         else 'revision_requested' end,
           updated_at = now()
     where id = d.milestone_id;
  end if;
  if p_decision = 'revision_requested' then
    update public.project_workspaces
       set status='revision_requested',
           revisions_used = revisions_used + 1, updated_at = now()
     where id = w.id;
  elsif not exists (select 1 from public.workspace_milestones m
                    where m.workspace_id = w.id and m.status <> 'approved')
        and exists (select 1 from public.workspace_milestones m
                    where m.workspace_id = w.id) then
    -- All milestones approved: delivered. Project completion/closure
    -- itself stays Phase 3F; no payment action happens here.
    update public.project_workspaces
       set status='delivered', updated_at = now() where id = w.id;
  else
    update public.project_workspaces
       set status='in_progress', updated_at = now() where id = w.id;
  end if;
  insert into public.workspace_events (workspace_id, actor_id, event_type, detail)
  values (w.id, auth.uid(),
          case when p_decision='approved' then 'delivery_approved'
               else 'revision_requested' end,
          jsonb_build_object('version', d.version,
                             'note', nullif(btrim(coalesce(p_note,'')),'')));
  return d;
end $$;

-- ============ add_status_note: creator progress note (audit event) ====
create or replace function public.add_workspace_note(
  p_enquiry_id uuid, p_note text)
returns public.workspace_events
language plpgsql security definer set search_path = public as $$
declare w public.project_workspaces; ev public.workspace_events;
begin
  w := public.ws_lock(p_enquiry_id);
  if auth.uid() <> w.creator_id then
    raise exception 'only the creator can add a status note' using errcode='42501'; end if;
  if nullif(btrim(coalesce(p_note,'')),'') is null then
    raise exception 'note required' using errcode='42501'; end if;
  insert into public.workspace_events (workspace_id, actor_id, event_type, detail)
  values (w.id, auth.uid(), 'status_note',
          jsonb_build_object('note', left(btrim(p_note), 2000)))
  returning * into ev;
  update public.project_workspaces set updated_at = now() where id = w.id;
  return ev;
end $$;

revoke all on function public.ensure_workspace(uuid) from public, anon;
revoke all on function public.submit_delivery(uuid,uuid,text,text,text,text,text,text,bigint,uuid) from public, anon;
revoke all on function public.review_delivery(uuid,text,text) from public, anon;
revoke all on function public.add_workspace_note(uuid,text) from public, anon;
grant execute on function public.ensure_workspace(uuid) to authenticated;
grant execute on function public.submit_delivery(uuid,uuid,text,text,text,text,text,text,bigint,uuid) to authenticated;
grant execute on function public.review_delivery(uuid,text,text) to authenticated;
grant execute on function public.add_workspace_note(uuid,text) to authenticated;

commit;
notify pgrst, 'reload schema';
-- Verify after running FULL file on staging:
--   STAGING_TEST_PASSWORD=<dummy> python3 qc/phase3e_workspace_probe.py
--   expect RESULT PASS. Before applying, probe must FAIL/BLOCKED
--   (workspace tables/RPCs do not exist yet) — never claim pass early.
