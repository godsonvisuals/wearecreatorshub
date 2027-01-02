-- Phase 3F independent-QC bug fixes (STAGING ONLY xeipjbfdqdfwfnjoueur).
-- BUG-01 stale cancellation response: immutable cancellation_request_id
-- generated per request; respond_cancellation validates it atomically
-- under the workspace lock. Old 3-arg RPC is DROPPED so a stale/old
-- frontend call without the token cannot cancel a newer request.
-- Valid idempotent retries (same token + responder + decision) return.
-- BUG-02 terminal mutation: report_project_issue and resolve/withdraw
-- rejected at DB level on completed/cancelled projects (read-only
-- history). Private feedback after completion remains permitted.
-- Reporter protection unchanged: reporter withdraws, other resolves.
-- FULL file only. Idempotent. Production untouched. No Phase 4.
begin;
alter table public.project_workspaces
  add column if not exists cancellation_request_id uuid;
-- Backfill any currently-pending legacy request so it stays answerable
-- only with its (newly issued) identifier via refreshed frontend.
update public.project_workspaces
   set cancellation_request_id=gen_random_uuid()
 where status='cancellation_requested' and cancellation_request_id is null;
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
         cancellation_request_id=gen_random_uuid(),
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
                             'request_id', w.cancellation_request_id,
                             'from_status', w.pre_cancellation_status));
  return w;
end $$;

create or replace function public.respond_cancellation(
  p_enquiry_id uuid, p_accept boolean, p_note text, p_request_id uuid)
returns public.project_workspaces
language plpgsql security definer set search_path = public as $$
declare w public.project_workspaces;
begin
  w := public.ws_lock_ensure(p_enquiry_id);
  -- BUG-01: response must name the exact immutable request it answers.
  -- Validated under the workspace row lock, so a stale acceptance for a
  -- declined request A can never cancel a newer request B.
  if p_request_id is null or w.cancellation_request_id is null
     or p_request_id <> w.cancellation_request_id then
    raise exception 'this cancellation response is stale; refresh to see the current request'
      using errcode='42501'; end if;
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
                               'request_id', w.cancellation_request_id,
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
                               'request_id', w.cancellation_request_id,
                               'reason', w.cancellation_reason,
                               'restored_status', w.status));
  end if;
  return w;
end $$;

create or replace function public.report_project_issue(
  p_enquiry_id uuid, p_category text, p_reason text, p_evidence_url text)
returns public.project_issues
language plpgsql security definer set search_path = public as $$
declare w public.project_workspaces; i public.project_issues;
begin
  w := public.ws_lock_ensure(p_enquiry_id);
  -- BUG-02: terminal projects are read-only history.
  if w.status in ('completed','cancelled') then
    raise exception 'this project is %; issues can no longer be reported', w.status
      using errcode='42501'; end if;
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
  if w.status in ('completed','cancelled') then
    raise exception 'this project is %; its issue history is read-only', w.status
      using errcode='42501'; end if;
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

drop function if exists public.respond_cancellation(uuid,boolean,text);
revoke all on function public.request_cancellation(uuid,text) from public, anon;
revoke all on function public.respond_cancellation(uuid,boolean,text,uuid) from public, anon;
revoke all on function public.report_project_issue(uuid,text,text,text) from public, anon;
revoke all on function public.resolve_project_issue(uuid,text,text) from public, anon;
grant execute on function public.request_cancellation(uuid,text) to authenticated;
grant execute on function public.respond_cancellation(uuid,boolean,text,uuid) to authenticated;
grant execute on function public.report_project_issue(uuid,text,text,text) to authenticated;
grant execute on function public.resolve_project_issue(uuid,text,text) to authenticated;
commit;
notify pgrst, 'reload schema';
-- Verify: qc/phase3f_stale_terminal_probe.py expect RESULT PASS;
-- rerun phase3f_closure / phase3e_* / phase3_full_check probes.
