-- Phase 3E independent-QC corrections (STAGING ONLY xeipjbfdqdfwfnjoueur).
-- Independent QC: 34 tests, 33 PASS / 1 FAIL + related risks.
-- Pre-fix live probe qc/phase3e_qc_corrections_probe.py confirmed:
--  * new delivery after workspace delivered -> 200 (confirmed FAIL)
--  * approved milestone resubmission -> 200, milestone reopened in_review
--  * cross-milestone submit superseded pending delivery, both milestones
--    left in_review (inconsistent)
--  * fake attachment path / wrong size / wrong mime -> 200 accepted
--  * agreed milestones silently truncated at 20, titles at 300 chars
-- Corrections, all database-enforced (frontend hiding is not proof):
--  1. submit_delivery blocked when workspace delivered (idempotent retry
--     of an existing submission still returns that submission).
--  2. Approved milestones are terminal: resubmission blocked.
--  3. One pending review at a time: submitting for another milestone
--     while a delivery awaits review is blocked; same-milestone resubmit
--     supersedes only its own unreviewed version.
--  4. Attachment objects must exist in project-attachments, belong to
--     this enquiry/creator path, owner = creator, and metadata size /
--     mimetype must match the submitted metadata and permitted types.
--     Referenced delivery/message files cannot be deleted via storage.
--  5. No silent milestone truncation: up to 200 agreed lines preserved,
--     titles up to 1000 chars preserved; beyond that an explicit error
--     is raised instead of truncating accepted scope. Existing
--     non-delivered workspaces are backfilled from the agreement
--     snapshot when their milestones are a truncated prefix of it.
--     Delivered workspaces are left untouched (scope already approved;
--     changing them would rewrite history — Phase 3F territory).
--  6. Frontend hides unavailable delivery actions (separate app.js edit).
-- Preserved: idempotent retries, valid revision requests, approvals,
-- activity history, agreements, two-way messaging.
-- No payments, no redesign, no Phase 3F. Production untouched.
-- FULL file only, never shortened. Idempotent / safe to re-run.
begin;

-- ============ 5a. Widen milestone title (no silent truncation) ======
alter table public.workspace_milestones
  drop constraint if exists workspace_milestones_title_check;
alter table public.workspace_milestones
  drop constraint if exists workspace_milestones_title_len_ck;
alter table public.workspace_milestones
  add constraint workspace_milestones_title_len_ck
  check (char_length(title) between 1 and 1000);

-- ============ ensure_workspace: preserve full agreed scope ==========
create or replace function public.ensure_workspace(p_enquiry_id uuid)
returns public.project_workspaces
language plpgsql security definer set search_path = public as $$
declare
  a public.agreements; w public.project_workspaces;
  snap jsonb; plan text; line text; pos int := 0; total int := 0;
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
  plan := nullif(btrim(coalesce(snap->>'milestones','')), '');
  if plan is null then plan := nullif(btrim(coalesce(snap->>'deliverables','')), ''); end if;
  -- Validate the full agreed scope BEFORE creating anything: never
  -- silently drop or shorten accepted milestones.
  if plan is not null then
    for line in select btrim(x) from regexp_split_to_table(plan, E'[\n\r]+') x loop
      line := btrim(regexp_replace(line, '^\s*[-*0-9.)]+\s*', ''));
      if line <> '' then
        total := total + 1;
        if total > 200 then
          raise exception 'agreed milestone plan has more than 200 milestones; split the project or agree a revised plan'
            using errcode='42501'; end if;
        if char_length(line) > 1000 then
          raise exception 'an agreed milestone title exceeds 1000 characters; agree a revised plan instead of truncating it'
            using errcode='42501'; end if;
      end if;
    end loop;
  end if;
  insert into public.project_workspaces
    (agreement_id, enquiry_id, client_id, creator_id, revision_rounds_total)
  values (a.id, a.enquiry_id, a.client_id, a.creator_id,
    least(20, greatest(0, coalesce((snap->>'revision_rounds')::int, 0))))
  on conflict (enquiry_id) do nothing
  returning * into w;
  if w.id is null then
    select * into w from public.project_workspaces where enquiry_id = p_enquiry_id;
    return w;
  end if;
  if plan is not null then
    for line in select btrim(x) from regexp_split_to_table(plan, E'[\n\r]+') x loop
      line := btrim(regexp_replace(line, '^\s*[-*0-9.)]+\s*', ''));
      if line <> '' then
        pos := pos + 1;
        insert into public.workspace_milestones (workspace_id, position, title)
        values (w.id, pos, line);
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

-- ============ 5b. Backfill truncated milestones (non-delivered) =====
-- Only when existing milestones are exactly a (possibly title-truncated)
-- prefix of the snapshot plan: restore full titles and append the
-- missing agreed milestones as not_started. Delivered workspaces and
-- non-prefix workspaces are left untouched.
do $$
declare
  w record; snap jsonb; plan text; lines text[]; line text;
  existing int; i int; prefix_ok boolean; cur text;
begin
  for w in
    select pw.id, pw.status, a.snapshot
    from public.project_workspaces pw
    join public.agreements a on a.id = pw.agreement_id
    where pw.status <> 'delivered'
  loop
    snap := coalesce(w.snapshot, '{}'::jsonb);
    plan := nullif(btrim(coalesce(snap->>'milestones','')), '');
    if plan is null then plan := nullif(btrim(coalesce(snap->>'deliverables','')), ''); end if;
    if plan is null then continue; end if;
    lines := array[]::text[];
    for line in select btrim(x) from regexp_split_to_table(plan, E'[\n\r]+') x loop
      line := btrim(regexp_replace(line, '^\s*[-*0-9.)]+\s*', ''));
      if line <> '' then lines := lines || line; end if;
    end loop;
    if array_length(lines,1) is null or array_length(lines,1) > 200 then continue; end if;
    select count(*) into existing from public.workspace_milestones
     where workspace_id = w.id;
    if existing = 0 or existing > array_length(lines,1) then continue; end if;
    prefix_ok := true;
    for i in 1..existing loop
      select title into cur from public.workspace_milestones
       where workspace_id = w.id and position = i;
      if cur is null or (cur <> lines[i] and cur <> left(lines[i],300)) then
        prefix_ok := false; exit;
      end if;
    end loop;
    if not prefix_ok then continue; end if;
    -- Restore any title truncated at 300 chars.
    for i in 1..existing loop
      if char_length(lines[i]) <= 1000 then
        update public.workspace_milestones set title = lines[i], updated_at = now()
         where workspace_id = w.id and position = i and title <> lines[i];
      end if;
    end loop;
    -- Append agreed milestones dropped by the old 20 cap.
    if existing < array_length(lines,1) then
      for i in (existing+1)..array_length(lines,1) loop
        if char_length(lines[i]) <= 1000 then
          insert into public.workspace_milestones (workspace_id, position, title)
          values (w.id, i, lines[i])
          on conflict (workspace_id, position) do nothing;
        end if;
      end loop;
      insert into public.workspace_events (workspace_id, actor_id, event_type, detail)
      values (w.id, null, 'milestones_restored',
              jsonb_build_object('from', existing, 'to', array_length(lines,1)));
    end if;
  end loop;
end $$;

-- ============ submit_delivery: delivered/approved/pending/attach ====
create or replace function public.submit_delivery(
  p_enquiry_id uuid, p_milestone_id uuid, p_title text,
  p_delivery_url text, p_note text,
  p_attachment_path text, p_attachment_name text,
  p_attachment_type text, p_attachment_size bigint,
  p_client_submission_id uuid)
returns public.workspace_deliveries
language plpgsql security definer set search_path = public as $$
declare
  w public.project_workspaces; d public.workspace_deliveries; v int;
  m public.workspace_milestones; obj record;
  meta_size bigint; meta_mime text; ext text; want_mime text;
begin
  if p_client_submission_id is null then
    raise exception 'submission id required' using errcode='42501'; end if;
  w := public.ws_lock(p_enquiry_id);
  if auth.uid() <> w.creator_id then
    raise exception 'only the creator can submit a delivery' using errcode='42501'; end if;
  -- Idempotent retry first: returns the existing submission even after
  -- the workspace is delivered, never creates a duplicate version.
  select * into d from public.workspace_deliveries
   where submitted_by = auth.uid()
     and client_submission_id = p_client_submission_id;
  if found then return d; end if;
  -- 1. Delivered workspace accepts no new submissions.
  if w.status = 'delivered' then
    raise exception 'this project is delivered; no new delivery versions can be submitted'
      using errcode='42501'; end if;
  if p_title is null or btrim(p_title) = '' then
    raise exception 'delivery title required' using errcode='42501'; end if;
  if char_length(btrim(p_title)) > 300 then
    raise exception 'delivery title exceeds 300 characters' using errcode='42501'; end if;
  if p_note is not null and char_length(p_note) > 4000 then
    raise exception 'delivery notes exceed 4000 characters' using errcode='42501'; end if;
  if nullif(btrim(coalesce(p_delivery_url,'')),'') is null
     and nullif(btrim(coalesce(p_attachment_path,'')),'') is null then
    raise exception 'add a private review link or attach the delivery file'
      using errcode='42501'; end if;
  if nullif(btrim(coalesce(p_delivery_url,'')),'') is not null
     and btrim(p_delivery_url) !~ '^https://[^[:space:]]+$' then
    raise exception 'delivery link must be a valid https link' using errcode='42501'; end if;
  -- 2. Approved milestones are terminal.
  if p_milestone_id is not null then
    select * into m from public.workspace_milestones
     where id = p_milestone_id and workspace_id = w.id;
    if not found then
      raise exception 'milestone does not belong to this workspace'
        using errcode='42501'; end if;
    if m.status = 'approved' then
      raise exception 'this milestone is already approved and cannot be reopened or resubmitted'
        using errcode='42501'; end if;
  end if;
  -- 3. One pending review at a time. A pending delivery for another
  -- milestone (or a no-milestone delivery) blocks this submission
  -- instead of being silently superseded; same-milestone resubmission
  -- supersedes only its own unreviewed version below.
  if exists (select 1 from public.workspace_deliveries pend
             where pend.workspace_id = w.id and pend.status = 'in_review'
               and pend.milestone_id is distinct from p_milestone_id) then
    raise exception 'another delivery is awaiting client review; wait for that review before submitting for a different milestone'
      using errcode='42501'; end if;
  -- 4. Attachment object must really exist and match its metadata.
  if nullif(btrim(coalesce(p_attachment_path,'')),'') is not null then
    if p_attachment_path not like (p_enquiry_id::text || '/' || w.creator_id::text || '/%') then
      raise exception 'attachment must be uploaded inside this project'
        using errcode='42501'; end if;
    select o.owner, o.metadata into obj from storage.objects o
     where o.bucket_id = 'project-attachments' and o.name = p_attachment_path;
    if not found then
      raise exception 'attachment file was not found in this project; upload it again'
        using errcode='42501'; end if;
    if obj.owner is not null and obj.owner <> w.creator_id then
      raise exception 'attachment does not belong to the submitting creator'
        using errcode='42501'; end if;
    meta_size := nullif(obj.metadata->>'size','')::bigint;
    meta_mime := nullif(obj.metadata->>'mimetype','');
    if p_attachment_size is null or p_attachment_size < 1
       or p_attachment_size > 10485760 then
      raise exception 'attachment size is missing or over the 10 MB limit'
        using errcode='42501'; end if;
    if meta_size is not null and meta_size <> p_attachment_size then
      raise exception 'attachment size does not match the uploaded file'
        using errcode='42501'; end if;
    if meta_mime is null or meta_mime not in (
        'application/pdf','image/png','image/jpeg','image/webp','image/gif',
        'video/mp4','video/quicktime','audio/mpeg','audio/wav','audio/x-wav',
        'text/plain','text/markdown','application/msword',
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        'application/vnd.ms-excel',
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'application/vnd.ms-powerpoint',
        'application/vnd.openxmlformats-officedocument.presentationml.presentation',
        'application/zip') then
      raise exception 'attachment file type is not permitted' using errcode='42501'; end if;
    if nullif(btrim(coalesce(p_attachment_type,'')),'') is null
       or not (p_attachment_type = meta_mime
               or (p_attachment_type in ('audio/wav','audio/x-wav')
                   and meta_mime in ('audio/wav','audio/x-wav'))) then
      raise exception 'attachment type does not match the uploaded file'
        using errcode='42501'; end if;
    if nullif(btrim(coalesce(p_attachment_name,'')),'') is null then
      raise exception 'attachment file name required' using errcode='42501'; end if;
    ext := lower(substring(p_attachment_name from '\.([^.]+)$'));
    want_mime := case ext
      when 'pdf' then 'application/pdf' when 'png' then 'image/png'
      when 'jpg' then 'image/jpeg' when 'jpeg' then 'image/jpeg'
      when 'webp' then 'image/webp' when 'gif' then 'image/gif'
      when 'mp4' then 'video/mp4' when 'mov' then 'video/quicktime'
      when 'mp3' then 'audio/mpeg' when 'wav' then 'audio/wav'
      when 'txt' then 'text/plain' when 'md' then 'text/markdown'
      when 'doc' then 'application/msword'
      when 'docx' then 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
      when 'xls' then 'application/vnd.ms-excel'
      when 'xlsx' then 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
      when 'ppt' then 'application/vnd.ms-powerpoint'
      when 'pptx' then 'application/vnd.openxmlformats-officedocument.presentationml.presentation'
      when 'zip' then 'application/zip' else null end;
    if want_mime is null
       or not (want_mime = meta_mime
               or (want_mime in ('audio/wav','audio/x-wav')
                   and meta_mime in ('audio/wav','audio/x-wav')))
       or lower(substring(p_attachment_path from '\.([^.]+)$')) <> ext then
      raise exception 'attachment name, extension and file type do not match'
        using errcode='42501'; end if;
  end if;
  update public.workspace_deliveries set status='superseded'
   where workspace_id = w.id and status = 'in_review'
     and milestone_id is not distinct from p_milestone_id;
  select coalesce(max(version),0)+1 into v
    from public.workspace_deliveries where workspace_id = w.id;
  insert into public.workspace_deliveries
    (workspace_id, milestone_id, version, title, delivery_url, note,
     attachment_path, attachment_name, attachment_type, attachment_size,
     submitted_by, client_submission_id)
  values (w.id, p_milestone_id, v, btrim(p_title),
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

-- ============ review_delivery: approved milestone cannot reopen =====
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
  select * into w from public.project_workspaces
   where id = d.workspace_id for update;
  if auth.uid() <> w.client_id then
    raise exception 'only the client can review a delivery' using errcode='42501'; end if;
  if w.status = 'delivered' then
    raise exception 'this project is delivered; its versions can no longer be reviewed'
      using errcode='42501'; end if;
  select * into d from public.workspace_deliveries
   where id = p_delivery_id for update;
  if d.status <> 'in_review' then
    raise exception 'this version is no longer awaiting review (stale version)'
      using errcode='42501'; end if;
  if d.milestone_id is not null and exists (
      select 1 from public.workspace_milestones m
      where m.id = d.milestone_id and m.status = 'approved') then
    raise exception 'this milestone is already approved'
      using errcode='42501'; end if;
  if exists (select 1 from public.workspace_deliveries newer
             where newer.workspace_id = w.id and newer.version > d.version
               and newer.status = 'in_review') then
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

-- ============ 4b. Referenced project files cannot be deleted ========
-- Replace every DELETE policy that governs project-attachments with one
-- canonical policy: own-folder files only, and never a file referenced
-- by a workspace delivery or a project message. Unreferenced own files
-- (failed/abandoned uploads) remain deletable.
do $$
declare r record;
begin
  for r in select policyname from pg_policies
           where schemaname = 'storage' and tablename = 'objects'
             and cmd = 'DELETE'
             and coalesce(qual,'') like '%project-attachments%'
  loop
    execute format('drop policy %I on storage.objects', r.policyname);
  end loop;
end $$;
drop policy if exists pa_delete on storage.objects;
create policy pa_delete on storage.objects for delete to authenticated
  using (bucket_id = 'project-attachments'
    and (storage.foldername(name))[2] = auth.uid()::text
    and not exists (select 1 from public.workspace_deliveries d
                    where d.attachment_path = name)
    and not exists (select 1 from public.project_messages m
                    where m.attachment_path = name));

revoke all on function public.ensure_workspace(uuid) from public, anon;
revoke all on function public.submit_delivery(uuid,uuid,text,text,text,text,text,text,bigint,uuid) from public, anon;
revoke all on function public.review_delivery(uuid,text,text) from public, anon;
grant execute on function public.ensure_workspace(uuid) to authenticated;
grant execute on function public.submit_delivery(uuid,uuid,text,text,text,text,text,text,bigint,uuid) to authenticated;
grant execute on function public.review_delivery(uuid,text,text) to authenticated;

commit;
notify pgrst, 'reload schema';
-- Verify after running FULL file on staging:
--   STAGING_TEST_PASSWORD=<dummy> python3 qc/phase3e_qc_corrections_probe.py
--   expect RESULT PASS; also rerun qc/phase3e_workspace_probe.py.
