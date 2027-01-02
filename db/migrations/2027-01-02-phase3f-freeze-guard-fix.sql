-- Phase 3F freeze-guard correction (STAGING ONLY xeipjbfdqdfwfnjoueur).
-- Live probe failure 2027-01-02 after 2027-01-02-phase3f-closure.sql
-- was applied: every submit_delivery returned HTTP 400, code 42703,
-- 'record "new" has no field "event_type"'. Root cause: the shared
-- ws_freeze_guard() trigger function read new.event_type, but
-- workspace_deliveries / workspace_reviews rows have no event_type
-- column (only workspace_events does), so the guard errored on every
-- delivery/review insert and broke Phase 3E submission entirely.
-- Fix: branch per table and read event_type via to_jsonb(new), which
-- yields null instead of raising for rows without that field.
-- Behaviour otherwise identical: deliveries/reviews frozen while
-- completed/cancelled/cancellation_requested/delivered; status notes
-- frozen while completed/cancelled/cancellation_requested.
-- The same correction is folded into 2027-01-02-phase3f-closure.sql
-- so a fresh apply of that file is correct; this file is the live
-- staging correction. Idempotent / safe to re-run. Production
-- untouched. No payments.
begin;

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

commit;
notify pgrst, 'reload schema';
-- Verify after running FULL file on staging:
--   STAGING_TEST_PASSWORD=<dummy> python3 qc/phase3f_closure_probe.py
--   STAGING_TEST_PASSWORD=<dummy> python3 qc/phase3e_workspace_probe.py
--   STAGING_TEST_PASSWORD=<dummy> python3 qc/phase3e_qc_corrections_probe.py
--   all expect RESULT PASS.
